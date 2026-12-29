import { AttackFlags, C2S, S2C } from '@vlcm/protocol';
import { createDefaultRoleStats } from '@vlcm/portal-api';
import { ITEM_CATALOG, SKILL_CATALOG } from '../data/world-data.js';
import type { GameplaySubsystem } from './types.js';

export function createCombatSubsystem(): GameplaySubsystem {
  return {
    name: 'combat',
    handle(ctx, state, opcode, reader) {
      if (opcode === C2S.Attack) {
        const targetId = reader.u32();
        const skillId = reader.u16() || 1;
        ctx.castSkill(state, skillId, targetId);
        return true;
      }
      if (opcode === C2S.Cast) {
        const skillId = reader.u32();
        const targetId = reader.u32();
        reader.i16(); // x
        reader.i16(); // y
        ctx.castSkill(state, skillId, targetId);
        return true;
      }
      return false;
    },
  };
}

export function performCast(
  ctx: import('./types.js').GameContext,
  state: import('./types.js').GameSocketState,
  skillId: number,
  targetId: number,
): void {
  if (state.role.hp <= 0) {
    // Allow respawn trigger if casting while dead? No, ignore.
    return;
  }
  const skill = SKILL_CATALOG[skillId] ?? SKILL_CATALOG[1]!;
  const now = Date.now();
  const readyAt = state.cooldowns.get(skill.id) ?? 0;
  if (now < readyAt) return;
  if (state.role.mp < skill.mpCost) {
    ctx.notice(state, 'Nội lực không đủ.');
    return;
  }

  const monster = ctx.monsters.get(targetId);
  if (!monster || !monster.alive || monster.scene !== state.role.scene) return;

  const dist = Math.hypot(monster.x - state.role.x, monster.y - state.role.y);
  if (dist > skill.range + 2) {
    ctx.notice(state, 'Mục tiêu quá xa.');
    return;
  }

  state.sitting = false;
  state.cooldowns.set(skill.id, now + skill.cooldownMs);
  state.role.mp = Math.max(0, state.role.mp - skill.mpCost);

  const stats = createDefaultRoleStats(state.role);
  const weaponBonus = state.role.equipped.weapon ? (ITEM_CATALOG[state.role.equipped.weapon]?.value ?? 0) : 0;
  const totalAtk = stats.atk + weaponBonus;
  const isCrit = Math.random() * 100 < stats.crit;
  const rawDmg = Math.max(1, Math.round((totalAtk * skill.power - monster.def * 0.4) * (isCrit ? 1.5 : 1.0)));
  const actualDmg = Math.min(monster.hp, rawDmg);

  monster.hp -= actualDmg;
  monster.targetRoleId = state.role.id;
  const dead = monster.hp <= 0;
  let flags = AttackFlags.None;
  if (isCrit) flags |= AttackFlags.Crit;
  if (dead) flags |= AttackFlags.Dead;

  // Wire format matches client reader: u32 attacker, u32 target, i32 skill, i32 dmg, u8 flags, i32 hp
  ctx.broadcastObservers(
    { id: monster.id, kind: 'monster', scene: monster.scene, x: monster.x, y: monster.y },
    S2C.Attack,
    (w) => {
      w.u32(state.role.id).u32(monster.id).i32(skill.id).i32(actualDmg).u8(flags).i32(monster.hp);
    },
    state,
  );
  ctx.send(state, S2C.EntityMp, (w) => w.u32(state.role.id).i32(state.role.mp).i32(stats.maxMp));
  ctx.saveRole(state.role.id);

  if (dead) {
    monster.alive = false;
    monster.respawnAtMs = now + 5000;
    ctx.broadcastObservers(
      { id: monster.id, kind: 'monster', scene: monster.scene, x: monster.x, y: monster.y },
      S2C.EntityDead,
      (w) => w.u32(monster.id),
      state,
    );
    ctx.onMonsterKilled(monster, state);
  }
}
