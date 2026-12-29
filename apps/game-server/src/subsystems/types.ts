import type { WebSocket } from 'ws';
import type { DeathRecapRecord, PacketReader, PacketWriter, RoleRecord } from '@vlcm/protocol';
import type { AuditLogger, EconomyLedger, LockManager } from '@vlcm/security';
import type { AoiEntity, AoiWorld, WalkGuard, WalkState } from '@vlcm/world-engine';
import type { PortalStore } from '@vlcm/portal-api';
import type { SceneData } from '../data/world-data.js';

export interface MonsterRuntime {
  id: number;
  cfgId: number;
  name: string;
  level: number;
  scene: number;
  spawnX: number;
  spawnY: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  expReward: number;
  copperReward: number;
  isBoss: boolean;
  alive: boolean;
  targetRoleId: number | null;
  lastAttackMs: number;
  lastMoveMs: number;
  respawnAtMs: number;
}

export interface DropRuntime {
  id: number;
  scene: number;
  place?: string;
  x: number;
  y: number;
  itemId: number;
  count: number;
  ownerRoleId: number;
  protectedUntilMs: number;
  expiresAtMs: number;
}

export interface GameSocketState {
  ws: WebSocket;
  token: string;
  accountId: number;
  account: string;
  channelId: number;
  role: RoleRecord;
  walkState: WalkState;
  sessionExpiresAt: number;
  flyingUntilMs: number;
  queuedGround: Array<() => void>;
  sitting: boolean;
  cooldowns: Map<number, number>;
  pveCombo: number;
  pveComboExpiresAt: number;
  lastChatAtMs: number;
  lastAutoTickMs: number;
  lastDeathRecap: DeathRecapRecord | null;
}

export interface GameContext {
  channelId: number;
  store: PortalStore;
  scenes: Map<number, SceneData>;
  world: AoiWorld<AoiEntity>;
  walkGuard: WalkGuard;
  lockManager: LockManager;
  ledger: EconomyLedger;
  audit: AuditLogger;
  clients: Map<number, GameSocketState>; // roleId -> active socket
  monsters: Map<number, MonsterRuntime>;
  drops: Map<number, DropRuntime>;
  nextDropId(): number;
  send(state: GameSocketState, opcode: number, builder?: (w: PacketWriter) => void): void;
  broadcastObservers(entity: AoiEntity, opcode: number, builder?: (w: PacketWriter) => void, includeSelf?: GameSocketState): void;
  broadcastAll(opcode: number, builder?: (w: PacketWriter) => void): void;
  saveRole(roleId: number): void;
  notice(state: GameSocketState, text: string): void;
  enterScene(state: GameSocketState, sceneId: number, x: number, y: number): void;
  applyPlayerDamage(state: GameSocketState, killerId: number, killerName: string, skillId: number, damage: number): void;
  onMonsterKilled(monster: MonsterRuntime, killer: GameSocketState): void;
  refreshRoleState(state: GameSocketState): void;
  kickRole(roleId: number, reason: string, code?: number): void;
  castSkill(state: GameSocketState, skillId: number, targetId: number): void;
  useItemSlot(state: GameSocketState, slot: number, itemId: number): boolean;
  pickupDrop(state: GameSocketState, dropId: number): boolean;
}

export interface GameplaySubsystem {
  readonly name: string;
  handle(ctx: GameContext, state: GameSocketState, opcode: number, reader: PacketReader): Promise<boolean> | boolean;
  onLogin?(ctx: GameContext, state: GameSocketState): void;
  onLogout?(ctx: GameContext, state: GameSocketState): void;
  onTick?(ctx: GameContext, nowMs: number): void;
}
