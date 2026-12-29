import { S2C } from '@vlcm/protocol';
import type { GameplaySubsystem, MonsterRuntime } from './types.js';

const MONSTER_ID_BASE = 10_000_000;
const RESPAWN_MS = 5000;
const COMBO_WINDOW_MS = 10_000;

export function spawnSceneMonsters(
  ctx: import('./types.js').GameContext,
  sceneId: number,
): void {
  const scene = ctx.scenes.get(sceneId);
  if (!scene) return;
  scene.spawns.forEach((sp, idx) => {
    const id = MONSTER_ID_BASE + sceneId * 100 + idx;
    if (ctx.monsters.has(id)) return;
    const pos = scene.vmap.findNearestWalkable(sp.x, sp.y) ?? { x: sp.x, y: sp.y };
    const m: MonsterRuntime = {
      id,
      cfgId: sp.cfgId,
      name: sp.name,
      level: sp.level,
      scene: sceneId,
      spawnX: pos.x,
      spawnY: pos.y,
      x: pos.x,
      y: pos.y,
      hp: sp.maxHp,
      maxHp: sp.maxHp,
      atk: sp.atk,
      def: sp.def,
      expReward: sp.expReward,
      copperReward: sp.copperReward,
      isBoss: sp.isBoss ?? false,
      alive: true,
      targetRoleId: null,
      lastAttackMs: 0,
      lastMoveMs: 0,
      respawnAtMs: 0,
    };
    ctx.monsters.set(id, m);
    ctx.world.add({
      id: m.id,
      kind: 'monster',
      scene: m.scene,
      x: m.x,
      y: m.y,
      meta: { name: m.name, level: m.level, hp: m.hp, maxHp: m.maxHp, cfgId: m.cfgId, isBoss: m.isBoss },
    });
  });
}

export function createMonstersSubsystem(): GameplaySubsystem {
  return {
    name: 'monsters',
    handle() {
      return false;
    },
    onTick(ctx, nowMs) {
      // Clear expired PVE combos
      for (const state of ctx.clients.values()) {
        if (state.pveCombo > 0 && nowMs >= state.pveComboExpiresAt) {
          state.pveCombo = 0;
          ctx.send(state, S2C.PveCombo, (w) => w.u32(0).u32(state.role.pveBestCombo));
        }
      }

      // Monster AI & respawn cycle (full AOI leave -> add)
      for (const m of ctx.monsters.values()) {
        if (!m.alive) {
          if (nowMs >= m.respawnAtMs) {
            ctx.world.remove(m.id);
            m.alive = true;
            m.hp = m.maxHp;
            m.x = m.spawnX;
            m.y = m.spawnY;
            m.targetRoleId = null;
            ctx.world.add({
              id: m.id,
              kind: 'monster',
              scene: m.scene,
              x: m.x,
              y: m.y,
              meta: { name: m.name, level: m.level, hp: m.hp, maxHp: m.maxHp, cfgId: m.cfgId, isBoss: m.isBoss },
            });
          }
          continue;
        }

        const scene = ctx.scenes.get(m.scene);
        if (!scene) continue;

        if (m.targetRoleId !== null) {
          const tgt = ctx.clients.get(m.targetRoleId);
          if (!tgt || tgt.role.hp <= 0 || tgt.role.scene !== m.scene) {
            m.targetRoleId = null;
            continue;
          }
          const distFromSpawn = Math.hypot(m.x - m.spawnX, m.y - m.spawnY);
          const distToPlayer = Math.hypot(tgt.role.x - m.x, tgt.role.y - m.y);
          if (distFromSpawn > 12 || distToPlayer > 12) {
            m.targetRoleId = null;
            m.x = m.spawnX;
            m.y = m.spawnY;
            ctx.world.move(m.id, m.x, m.y);
            ctx.broadcastObservers(
              { id: m.id, kind: 'monster', scene: m.scene, x: m.x, y: m.y },
              S2C.EntityStop,
              (w) => w.u32(m.id).i16(m.x).i16(m.y),
            );
            continue;
          }
          if (distToPlayer <= 2.2) {
            if (nowMs - m.lastAttackMs >= 1600) {
              m.lastAttackMs = nowMs;
              ctx.broadcastObservers(
                { id: m.id, kind: 'monster', scene: m.scene, x: m.x, y: m.y },
                S2C.SkillCast,
                (w) => w.u32(m.id).u32(tgt.role.id).i32(1),
                tgt,
              );
              ctx.applyPlayerDamage(tgt, m.id, m.name, 1, m.atk);
            }
          } else if (nowMs - m.lastMoveMs >= 450) {
            m.lastMoveMs = nowMs;
            const nx = m.x + Math.sign(tgt.role.x - m.x);
            const ny = m.y + Math.sign(tgt.role.y - m.y);
            if (scene.vmap.canStep(m.x, m.y, nx, ny)) {
              m.x = nx;
              m.y = ny;
              ctx.world.move(m.id, nx, ny);
              ctx.broadcastObservers(
                { id: m.id, kind: 'monster', scene: m.scene, x: m.x, y: m.y },
                S2C.EntityStop,
                (w) => w.u32(m.id).i16(nx).i16(ny),
              );
            }
          }
        }
      }
    },
  };
}

export { COMBO_WINDOW_MS, RESPAWN_MS };
