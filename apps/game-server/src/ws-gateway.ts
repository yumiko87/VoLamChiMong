import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  C2S,
  KickReason,
  PacketReader,
  S2C,
  decodeFrames,
  encodeFrame,
  isProtocolError,
  validateInboundPacket,
  type PacketWriter,
} from '@vlcm/protocol';
import {
  AuditLogger,
  EconomyLedger,
  MemoryLockManager,
  TokenBucket,
  type CurrencyKind,
  type LockManager,
} from '@vlcm/security';
import { AoiWorld, FixedTickScheduler, WalkGuard, type AoiEntity } from '@vlcm/world-engine';
import { createDefaultRoleStats, type PortalStore, type SessionStore } from '@vlcm/portal-api';
import { ITEM_CATALOG, expRequiredForLevel, loadWorldScenes, type SceneData } from './data/world-data.js';
import type { DropRuntime, GameContext, GameSocketState, MonsterRuntime } from './subsystems/types.js';
import { SubsystemRegistry } from './subsystems/registry.js';
import { createSceneSubsystem } from './subsystems/scene.js';
import { createMovementSubsystem } from './subsystems/movement.js';
import { createChatSubsystem } from './subsystems/chat.js';
import { createCombatSubsystem, performCast } from './subsystems/combat.js';
import { COMBO_WINDOW_MS, createMonstersSubsystem, spawnSceneMonsters } from './subsystems/monsters.js';
import { createInventoryEconomySubsystem } from './subsystems/inventory-economy.js';
import { createAutoSubsystem } from './subsystems/auto.js';

export interface GameGatewayOptions {
  channelId: number;
  dataVersion: string;
  store: PortalStore;
  sessions: SessionStore;
  audit?: AuditLogger;
  lockManager?: LockManager;
  worldDataDir?: string;
  maxConnections?: number;
  packetRate?: number;
  packetBurst?: number;
  maxBufferedBytes?: number;
  saveIntervalMs?: number;
  walkGuardGraceMs?: number;
}

export class GameGateway {
  readonly wss: WebSocketServer;
  readonly ctx: GameContext;
  readonly registry = new SubsystemRegistry();
  private readonly scheduler: FixedTickScheduler;
  private readonly pingTimer: NodeJS.Timeout;
  private readonly saveTimer: NodeJS.Timeout;
  private readonly maxConnections: number;
  private readonly packetRate: number;
  private readonly packetBurst: number;
  private readonly maxBufferedBytes: number;
  private readonly saveIntervalMs: number;
  private dropSeq = 1;
  private draining = false;

  constructor(private readonly opts: GameGatewayOptions) {
    this.maxConnections = opts.maxConnections ?? 1000;
    this.packetRate = opts.packetRate ?? 200;
    this.packetBurst = opts.packetBurst ?? 400;
    this.maxBufferedBytes = opts.maxBufferedBytes ?? 1_048_576;
    this.saveIntervalMs = opts.saveIntervalMs ?? 1000;

    const scenes: Map<number, SceneData> = loadWorldScenes(opts.worldDataDir);
    const clients = new Map<number, GameSocketState>();
    const monsters = new Map<number, MonsterRuntime>();
    const drops = new Map<number, DropRuntime>();
    const lockManager = opts.lockManager ?? new MemoryLockManager();
    const audit = opts.audit ?? new AuditLogger();
    const walkGuard = new WalkGuard({ graceMs: opts.walkGuardGraceMs ?? 350 });

    const ledger = new EconomyLedger(
      lockManager,
      {
        getBalance: (roleId, currency: CurrencyKind) => {
          const r = opts.store.getRoleById(roleId);
          return r ? r[currency] : 0;
        },
        setBalance: (roleId, currency: CurrencyKind, next: number) => {
          const r = opts.store.getRoleById(roleId);
          if (!r) return;
          r[currency] = next;
          opts.store.markRoleDirty(roleId);
        },
      },
      opts.channelId,
      (entries) => {
        opts.store.appendLedger(entries);
      },
    );

    const writeEntityEnter = (target: AoiEntity, w: PacketWriter) => {
      const m = (target.meta ?? {}) as Record<string, unknown>;
      w.u32(target.id)
        .u8(target.kind === 'player' ? 1 : target.kind === 'monster' ? 2 : target.kind === 'npc' ? 3 : 4)
        .i16(target.x)
        .i16(target.y)
        .str(String(m.name ?? ''))
        .u16(Number(m.level ?? 1))
        .i32(Number(m.hp ?? 1))
        .i32(Number(m.maxHp ?? 1))
        .u8(Number(m.sect ?? 0))
        .u8(m.isBoss ? 1 : 0);
    };

    const world = new AoiWorld<AoiEntity>(32, 2, {
      onEnter: (observer, target) => {
        if (observer.kind !== 'player') return;
        const state = clients.get(observer.id);
        if (!state) return;
        this.sendToSocket(state.ws, S2C.EntityEnter, (w) => writeEntityEnter(target, w));
      },
      onLeave: (observer, target) => {
        if (observer.kind !== 'player') return;
        const state = clients.get(observer.id);
        if (!state) return;
        this.sendToSocket(state.ws, S2C.EntityLeave, (w) => w.u32(target.id));
      },
    });

    const self = this;
    this.ctx = {
      channelId: opts.channelId,
      store: opts.store,
      scenes,
      world,
      walkGuard,
      lockManager,
      ledger,
      audit,
      clients,
      monsters,
      drops,
      nextDropId: () => self.dropSeq++,
      send: (st, op, builder) => self.sendToSocket(st.ws, op, builder),
      broadcastObservers: (entity, op, builder, includeSelf) => {
        const obs = world.observers(entity);
        for (const o of obs) {
          if (o.kind !== 'player') continue;
          const st = clients.get(o.id);
          if (st) self.sendToSocket(st.ws, op, builder);
        }
        if (includeSelf && !obs.some((o) => o.id === includeSelf.role.id)) {
          self.sendToSocket(includeSelf.ws, op, builder);
        }
      },
      broadcastAll: (op, builder) => {
        for (const st of clients.values()) self.sendToSocket(st.ws, op, builder);
      },
      saveRole: (roleId) => opts.store.markRoleDirty(roleId),
      notice: (st, text) => self.sendToSocket(st.ws, S2C.Notice, (w) => w.str(text)),
      enterScene: (st, sceneId, x, y) => {
        const scene = scenes.get(sceneId);
        if (!scene) return;
        world.remove(st.role.id);
        const pos = scene.vmap.findNearestWalkable(x, y) ?? { x: 32, y: 32 };
        st.role.scene = scene.id;
        st.role.x = pos.x;
        st.role.y = pos.y;
        const stats = createDefaultRoleStats(st.role);
        st.walkState = walkGuard.createState(pos.x, pos.y, stats.speed);
        st.sitting = false;
        st.pveCombo = 0;
        opts.store.markRoleDirty(st.role.id);
        spawnSceneMonsters(self.ctx, scene.id);
        self.sendToSocket(st.ws, S2C.EnterScene, (w) => {
          w.u32(scene.id)
            .str(scene.name)
            .u16(scene.width)
            .u16(scene.height)
            .i16(pos.x)
            .i16(pos.y)
            .u8(scene.safeZone ? 1 : 0)
            .u8(scene.portals.length);
          for (const p of scene.portals) {
            w.u32(p.id).i16(p.x).i16(p.y).u32(p.targetScene).str(p.label);
          }
          w.u8(scene.npcs.length);
          for (const n of scene.npcs) {
            w.u32(n.id).i16(n.x).i16(n.y).str(n.name).str(n.role);
          }
        });
      },
      applyPlayerDamage: (st, killerId, killerName, skillId, rawDamage) => {
        if (st.role.hp <= 0) return;
        const stats = createDefaultRoleStats(st.role);
        const dmg = Math.max(1, Math.round(rawDamage - stats.def * 0.2));
        st.role.hp = Math.max(0, st.role.hp - dmg);
        self.sendToSocket(st.ws, S2C.EntityHp, (w) => w.u32(st.role.id).i32(st.role.hp).i32(stats.maxHp));
        if (st.role.hp <= 0) {
          st.lastDeathRecap = {
            killerId,
            killerName,
            skillId,
            damage: dmg,
            sceneId: st.role.scene,
            x: st.role.x,
            y: st.role.y,
            timestamp: Date.now(),
          };
          self.sendToSocket(st.ws, S2C.EntityDead, (w) => w.u32(st.role.id));
          self.sendToSocket(st.ws, S2C.DeathRecap, (w) => {
            w.u32(killerId).str(killerName).i32(dmg).u32(st.role.scene);
          });
          // Auto-respawn in Tương Dương safe zone after 2.5s
          setTimeout(() => {
            if (clients.get(st.role.id) !== st) return;
            const s = createDefaultRoleStats(st.role);
            st.role.hp = s.maxHp;
            st.role.mp = s.maxMp;
            self.ctx.enterScene(st, 20002, 32, 32);
            self.ctx.notice(st, 'Bạn đã hồi sinh tại Tương Dương.');
          }, 2500).unref?.();
        }
        opts.store.markRoleDirty(st.role.id);
      },
      onMonsterKilled: (monster, killer) => {
        killer.role.exp += monster.expReward;
        killer.pveCombo += 1;
        killer.pveComboExpiresAt = Date.now() + COMBO_WINDOW_MS;
        if (killer.pveCombo > killer.role.pveBestCombo) {
          killer.role.pveBestCombo = killer.pveCombo;
        }
        self.sendToSocket(killer.ws, S2C.PveCombo, (w) => w.u32(killer.pveCombo).u32(killer.role.pveBestCombo));

        // Level up check
        while (killer.role.level < 200 && killer.role.exp >= expRequiredForLevel(killer.role.level)) {
          killer.role.exp -= expRequiredForLevel(killer.role.level);
          killer.role.level += 1;
          killer.role.freePoints += 5;
          const stats = createDefaultRoleStats(killer.role);
          killer.role.hp = stats.maxHp;
          killer.role.mp = stats.maxMp;
          self.ctx.notice(killer, `Chúc mừng thăng lên cấp ${killer.role.level}!`);
        }

        // Atomic copper reward via EconomyLedger
        void ledger.mutate({
          idempotencyKey: `kill:${monster.id}:${Date.now()}:${killer.role.id}`,
          roleId: killer.role.id,
          currency: 'copper',
          delta: monster.copperReward,
          reason: `monster_kill:${monster.cfgId}`,
        }).then(() => {
          self.ctx.refreshRoleState(killer);
        });

        // Spawn ground drop
        const dropId = self.ctx.nextDropId();
        const dropItem = monster.isBoss ? 201 : 101;
        const drop: DropRuntime = {
          id: dropId,
          scene: monster.scene,
          x: monster.x,
          y: monster.y,
          itemId: dropItem,
          count: 1,
          ownerRoleId: killer.role.id,
          protectedUntilMs: Date.now() + 30_000,
          expiresAtMs: Date.now() + 120_000,
        };
        drops.set(dropId, drop);
        self.ctx.broadcastObservers(
          { id: monster.id, kind: 'monster', scene: monster.scene, x: monster.x, y: monster.y },
          S2C.DropSpawn,
          (w) => w.u32(drop.id).u32(drop.itemId).i16(drop.x).i16(drop.y).u16(drop.count),
          killer,
        );
        opts.store.markRoleDirty(killer.role.id);
      },
      refreshRoleState: (st) => {
        const stats = createDefaultRoleStats(st.role);
        self.sendToSocket(st.ws, S2C.SelfAttr, (w) => {
          w.u32(st.role.id)
            .u16(st.role.level)
            .u32(st.role.exp)
            .u32(expRequiredForLevel(st.role.level))
            .i32(st.role.hp)
            .i32(stats.maxHp)
            .i32(st.role.mp)
            .i32(stats.maxMp)
            .u16(st.role.pp)
            .u16(stats.maxPp)
            .u32(st.role.chanKhi)
            .u16(st.role.freePoints)
            .i32(stats.atk)
            .i32(stats.def)
            .u16(stats.crit)
            .u16(stats.dodge);
        });
        self.sendToSocket(st.ws, S2C.Wallet, (w) => {
          w.u32(st.role.copper).u32(st.role.gold).u32(st.role.boundGold);
        });
        self.sendToSocket(st.ws, S2C.BagSnapshot, (w) => {
          w.u16(st.role.bagCapacity).u16(st.role.items.length);
          for (const it of st.role.items) {
            w.u16(it.slot).u32(it.itemId).u16(it.count).u8(it.bound ? 1 : 0);
          }
          w.u32(st.role.equipped.weapon ?? 0).u32(st.role.equipped.armor ?? 0);
        });
      },
      kickRole: (roleId, reason, code = 1008) => {
        const st = clients.get(roleId);
        if (!st) return;
        clients.delete(roleId);
        world.remove(roleId);
        self.sendToSocket(st.ws, S2C.Kick, (w) => w.str(reason));
        try {
          st.ws.close(code, reason);
        } catch {
          st.ws.terminate();
        }
      },
      castSkill: (st, skillId, targetId) => performCast(self.ctx, st, skillId, targetId),
      useItemSlot: (st, slot, itemId) => {
        const idx = st.role.items.findIndex((it) => it.slot === slot && it.itemId === itemId);
        if (idx < 0) return false;
        const item = st.role.items[idx]!;
        const def = ITEM_CATALOG[itemId];
        if (!def) return false;
        const stats = createDefaultRoleStats(st.role);
        if (def.kind === 'potion_hp') {
          st.role.hp = Math.min(stats.maxHp, st.role.hp + def.value);
        } else if (def.kind === 'potion_mp') {
          st.role.mp = Math.min(stats.maxMp, st.role.mp + def.value);
        } else {
          return false;
        }
        item.count -= 1;
        if (item.count <= 0) st.role.items.splice(idx, 1);
        opts.store.markRoleDirty(st.role.id);
        self.ctx.refreshRoleState(st);
        return true;
      },
      pickupDrop: (st, dropId) => {
        const drop = drops.get(dropId);
        if (!drop || drop.scene !== st.role.scene) return false;
        if (Math.hypot(drop.x - st.role.x, drop.y - st.role.y) > 8) return false;
        if (Date.now() < drop.protectedUntilMs && drop.ownerRoleId !== st.role.id) return false;
        drops.delete(dropId);
        const def = ITEM_CATALOG[drop.itemId];
        const stack = def && def.maxStack > 1
          ? st.role.items.find((it) => it.itemId === drop.itemId && it.count + drop.count <= def.maxStack)
          : undefined;
        if (stack) {
          stack.count += drop.count;
        } else {
          const used = new Set(st.role.items.map((it) => it.slot));
          let freeSlot = 0;
          while (used.has(freeSlot) && freeSlot < st.role.bagCapacity) freeSlot++;
          if (freeSlot < st.role.bagCapacity) {
            st.role.items.push({ slot: freeSlot, itemId: drop.itemId, count: drop.count, bound: false });
          }
        }
        self.ctx.broadcastAll(S2C.DropRemove, (w) => w.u32(drop.id));
        opts.store.markRoleDirty(st.role.id);
        self.ctx.refreshRoleState(st);
        return true;
      },
    };

    // Register Phase 1 subsystems in dispatch order
    this.registry.register(createSceneSubsystem());
    this.registry.register(createMovementSubsystem());
    this.registry.register(createChatSubsystem());
    this.registry.register(createCombatSubsystem());
    this.registry.register(createMonstersSubsystem());
    this.registry.register(createInventoryEconomySubsystem());
    this.registry.register(createAutoSubsystem());

    // Pre-spawn starter scenes
    for (const s of scenes.values()) spawnSceneMonsters(this.ctx, s.id);

    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 65_536,
    });
    this.wss.on('connection', (ws) => this.handleConnection(ws));

    // Fixed 50ms game tick loop
    this.scheduler = new FixedTickScheduler(50, (nowMs) => {
      this.registry.tick(this.ctx, nowMs);
      for (const [id, d] of drops) {
        if (nowMs >= d.expiresAtMs) {
          drops.delete(id);
          this.ctx.broadcastAll(S2C.DropRemove, (w) => w.u32(id));
        }
      }
    });
    this.scheduler.start();

    this.pingTimer = setInterval(() => {
      const now = Date.now();
      for (const st of clients.values()) {
        this.sendToSocket(st.ws, S2C.Ping, (w) => w.f64(now));
      }
    }, 5000);
    this.pingTimer.unref?.();

    this.saveTimer = setInterval(() => {
      void this.opts.store.flushDirty().catch((err) => {
        console.error('[game-server] Checkpoint flush error:', err);
      });
    }, this.saveIntervalMs);
    this.saveTimer.unref?.();
  }

  attachToServer(server: HttpServer): void {
    server.on('upgrade', (req: IncomingMessage, socket, head) => {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
      const okPath = url.pathname === '/ws' || /^\/server\/\d+\/ws$/.test(url.pathname);
      if (!okPath || this.draining || this.wss.clients.size >= this.maxConnections) {
        socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.wss.emit('connection', ws, req);
      });
    });
  }

  private sendToSocket(ws: WebSocket, opcode: number, builder?: (w: PacketWriter) => void): void {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > this.maxBufferedBytes) {
      ws.close(1013, 'Slow consumer');
      return;
    }
    const frame = encodeFrame(opcode, builder);
    ws.send(frame, { binary: true });
  }

  private handleConnection(ws: WebSocket): void {
    let state: GameSocketState | null = null;
    const bucket = new TokenBucket(this.packetRate, this.packetBurst);
    let queueMsgs = 0;
    let queueBytes = 0;
    let chain = Promise.resolve();

    const detach = async () => {
      if (!state) return;
      const current = state;
      state = null;
      if (this.ctx.clients.get(current.role.id) === current) {
        this.ctx.clients.delete(current.role.id);
        this.ctx.world.remove(current.role.id);
        this.registry.logout(this.ctx, current);
        await this.opts.sessions.incrChannelOnline(current.channelId, -1).catch(() => {});
        this.opts.store.markRoleDirty(current.role.id);
        await this.opts.store.flushDirty().catch(() => {});
      }
    };

    ws.on('message', (data, isBinary) => {
      if (this.draining) return;
      if (!isBinary) {
        ws.close(1003, 'Binary frames required');
        return;
      }
      const raw = Buffer.isBuffer(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data as ArrayBuffer);

      queueMsgs += 1;
      queueBytes += raw.byteLength;
      if (queueMsgs > 64 || queueBytes > 128 * 1024) {
        ws.close(1008, 'Command queue full');
        return;
      }

      chain = chain.then(async () => {
        try {
          const frames = decodeFrames(raw);
          for (const frame of frames) {
            if (!bucket.allow(1)) {
              ws.close(1008, 'Rate limit exceeded');
              return;
            }
            validateInboundPacket(frame.id, frame.body);
            const reader = new PacketReader(frame.body);

            if (!state) {
              if (frame.id !== C2S.Hello) {
                this.sendToSocket(ws, S2C.Kick, (w) => w.str(KickReason.NotLoggedIn));
                ws.close(1008, KickReason.NotLoggedIn);
                return;
              }
              let token: string;
              let roleId: number;
              try {
                token = reader.str(256);
                roleId = reader.u32();
              } catch {
                this.sendToSocket(ws, S2C.Kick, (w) => w.str(KickReason.MalformedHello));
                ws.close(1002, KickReason.MalformedHello);
                return;
              }
              const sess = await this.opts.sessions.get(token);
              if (!sess || sess.expiresAt <= Date.now()) {
                this.sendToSocket(ws, S2C.Kick, (w) => w.str(KickReason.SessionExpired));
                ws.close(1008, KickReason.SessionExpired);
                return;
              }
              const acc = this.opts.store.getAccountById(sess.accountId);
              if (!acc || acc.lockedAt !== null) {
                this.sendToSocket(ws, S2C.Kick, (w) => w.str(KickReason.AccountLocked));
                ws.close(1008, KickReason.AccountLocked);
                return;
              }
              const role = this.opts.store.getRoleById(roleId);
              if (!role || role.deletedAt !== null || role.accountId !== sess.accountId) {
                this.sendToSocket(ws, S2C.Kick, (w) => w.str(KickReason.RoleNotFound));
                ws.close(1008, KickReason.RoleNotFound);
                return;
              }

              // Single-active-socket takeover with S114 Kick to old socket
              if (this.ctx.clients.has(role.id)) {
                this.ctx.kickRole(role.id, KickReason.DuplicateLogin, 1008);
              }

              const stats = createDefaultRoleStats(role);
              if (role.hp <= 0) role.hp = stats.maxHp;
              const ch = sess.channelId ?? this.opts.channelId;
              state = {
                ws,
                token,
                accountId: acc.id,
                account: acc.username,
                channelId: ch,
                role,
                walkState: this.ctx.walkGuard.createState(role.x, role.y, stats.speed),
                sessionExpiresAt: sess.expiresAt,
                flyingUntilMs: 0,
                queuedGround: [],
                sitting: false,
                cooldowns: new Map(),
                pveCombo: 0,
                pveComboExpiresAt: 0,
                lastChatAtMs: 0,
                lastAutoTickMs: 0,
                lastDeathRecap: null,
              };
              this.ctx.clients.set(role.id, state);
              await this.opts.sessions.incrChannelOnline(ch, 1).catch(() => {});

              // Send S101 Welcome + Item catalog + S102 EnterScene
              this.sendToSocket(ws, S2C.Welcome, (w) => {
                w.u32(role.id)
                  .str(role.name)
                  .u8(role.sect)
                  .u8(role.head)
                  .u16(role.level)
                  .u32(role.scene)
                  .i16(role.x)
                  .i16(role.y)
                  .u16(role.skills.length);
                for (const sk of role.skills) w.u32(sk.skillId).u16(sk.level);
              });
              const defs = Object.values(ITEM_CATALOG);
              this.sendToSocket(ws, S2C.ItemDefs, (w) => {
                w.u16(defs.length);
                for (const d of defs) {
                  w.u32(d.id).str(d.name).str(d.kind).i32(d.value).u32(d.price).u16(d.minLevel);
                }
              });
              this.registry.login(this.ctx, state);
              this.ctx.enterScene(state, role.scene, role.x, role.y);
              continue;
            }

            if (Date.now() > state.sessionExpiresAt) {
              this.ctx.kickRole(state.role.id, KickReason.SessionExpired, 1008);
              return;
            }

            if (frame.id === C2S.Pong || frame.id === C2S.Heartbeat) {
              continue;
            }
            if (frame.id === C2S.LeaveGame) {
              ws.close(1000, 'LeaveGame');
              return;
            }

            await this.registry.dispatch(this.ctx, state, frame.id, reader);
          }
        } catch (err) {
          if (isProtocolError(err)) {
            ws.close(1002, err.message.slice(0, 100));
          } else {
            // Non-protocol bug: log safely, drop packet, keep socket alive
            console.error('[game-server] Packet handler error:', err);
          }
        } finally {
          queueMsgs = Math.max(0, queueMsgs - 1);
          queueBytes = Math.max(0, queueBytes - raw.byteLength);
        }
      });
    });

    ws.on('close', () => {
      void detach();
    });
    ws.on('error', () => {
      void detach();
    });
  }

  get eventLoopP95Ms(): number {
    return this.scheduler.eventLoopP95Ms;
  }

  async shutdown(): Promise<void> {
    this.draining = true;
    this.scheduler.drain();
    clearInterval(this.pingTimer);
    clearInterval(this.saveTimer);
    for (const st of this.ctx.clients.values()) {
      this.ctx.kickRole(st.role.id, KickReason.ServerDraining, 1001);
    }
    this.wss.close();
    await this.opts.store.flushDirty();
  }
}
