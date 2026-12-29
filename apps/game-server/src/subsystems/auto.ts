import { C2S } from '@vlcm/protocol';
import { createDefaultRoleStats } from '@vlcm/portal-api';
import { ITEM_CATALOG } from '../data/world-data.js';
import type { GameplaySubsystem } from './types.js';

export function createAutoSubsystem(): GameplaySubsystem {
  return {
    name: 'auto',
    handle(ctx, state, opcode, reader) {
      if (opcode === C2S.AutoConfig) {
        state.role.auto.hpPct = Math.max(10, Math.min(95, reader.u8()));
        state.role.auto.mpPct = Math.max(10, Math.min(95, reader.u8()));
        state.role.auto.autoLoot = reader.u8() !== 0;
        ctx.saveRole(state.role.id);
        return true;
      }
      if (opcode === C2S.AutoToggle) {
        state.role.auto.enabled = reader.u8() !== 0;
        ctx.saveRole(state.role.id);
        ctx.notice(state, state.role.auto.enabled ? 'Đã bật Treo máy tự đánh.' : 'Đã tắt Treo máy.');
        return true;
      }
      return false;
    },
    onTick(ctx, nowMs) {
      for (const state of ctx.clients.values()) {
        if (!state.role.auto.enabled || state.role.hp <= 0) continue;
        if (nowMs - state.lastAutoTickMs < 750) continue;
        state.lastAutoTickMs = nowMs;

        const stats = createDefaultRoleStats(state.role);
        // Auto-pot HP
        if ((state.role.hp / stats.maxHp) * 100 < state.role.auto.hpPct) {
          const hpPot = state.role.items.find((it) => ITEM_CATALOG[it.itemId]?.kind === 'potion_hp');
          if (hpPot) ctx.useItemSlot(state, hpPot.slot, hpPot.itemId);
        }
        // Auto-pot MP
        if ((state.role.mp / stats.maxMp) * 100 < state.role.auto.mpPct) {
          const mpPot = state.role.items.find((it) => ITEM_CATALOG[it.itemId]?.kind === 'potion_mp');
          if (mpPot) ctx.useItemSlot(state, mpPot.slot, mpPot.itemId);
        }
        // Auto-loot nearby drops
        if (state.role.auto.autoLoot) {
          for (const d of ctx.drops.values()) {
            if (d.scene === state.role.scene && Math.hypot(d.x - state.role.x, d.y - state.role.y) <= 6) {
              if (nowMs >= d.protectedUntilMs || d.ownerRoleId === state.role.id) {
                ctx.pickupDrop(state, d.id);
              }
            }
          }
        }
        // Auto-cast nearest living monster
        let bestId = 0;
        let bestDist = Infinity;
        for (const m of ctx.monsters.values()) {
          if (!m.alive || m.scene !== state.role.scene) continue;
          const dist = Math.hypot(m.x - state.role.x, m.y - state.role.y);
          if (dist < bestDist && dist <= 8) {
            bestDist = dist;
            bestId = m.id;
          }
        }
        if (bestId > 0) {
          const primarySkill = state.role.skills[0]?.skillId ?? 1;
          ctx.castSkill(state, primarySkill, bestId);
        }
      }
    },
  };
}
