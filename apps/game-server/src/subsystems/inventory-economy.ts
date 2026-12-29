import { C2S, S2C } from '@vlcm/protocol';
import { EconomyError } from '@vlcm/security';
import { ITEM_CATALOG } from '../data/world-data.js';
import type { GameplaySubsystem } from './types.js';

export function createInventoryEconomySubsystem(): GameplaySubsystem {
  return {
    name: 'inventory-economy',
    async handle(ctx, state, opcode, reader) {
      if (opcode === C2S.UseItem) {
        const slot = reader.u16();
        const itemId = reader.u32();
        ctx.useItemSlot(state, slot, itemId);
        return true;
      }

      if (opcode === C2S.EquipItem) {
        const slot = reader.u16();
        const itemId = reader.u32();
        const item = state.role.items.find((it) => it.slot === slot && it.itemId === itemId);
        const def = ITEM_CATALOG[itemId];
        if (!item || !def || (def.kind !== 'weapon' && def.kind !== 'armor')) {
          ctx.notice(state, 'Không thể trang bị vật phẩm này.');
          return true;
        }
        if (state.role.level < def.minLevel) {
          ctx.notice(state, `Cần đạt cấp ${def.minLevel} để trang bị.`);
          return true;
        }
        if (def.kind === 'weapon') state.role.equipped.weapon = def.id;
        if (def.kind === 'armor') state.role.equipped.armor = def.id;
        ctx.saveRole(state.role.id);
        ctx.refreshRoleState(state);
        ctx.notice(state, `Đã trang bị [${def.name}].`);
        return true;
      }

      if (opcode === C2S.BuyItem) {
        const itemId = reader.u32();
        const count = Math.max(1, Math.min(99, reader.u16()));
        const idemKey = reader.str(128) || `buy:${state.role.id}:${itemId}:${Date.now()}:${Math.random()}`;
        const def = ITEM_CATALOG[itemId];
        if (!def) {
          ctx.notice(state, 'Vật phẩm không tồn tại.');
          return true;
        }
        const totalPrice = def.price * count;
        try {
          const res = await ctx.ledger.mutate({
            idempotencyKey: idemKey,
            roleId: state.role.id,
            currency: 'copper',
            delta: -totalPrice,
            reason: `shop_buy:${itemId}x${count}`,
          });
          if (!res.duplicate) {
            const stack = state.role.items.find((it) => it.itemId === itemId && it.count + count <= def.maxStack);
            if (stack) {
              stack.count += count;
            } else {
              const used = new Set(state.role.items.map((it) => it.slot));
              let freeSlot = 0;
              while (used.has(freeSlot) && freeSlot < state.role.bagCapacity) freeSlot++;
              if (freeSlot >= state.role.bagCapacity) {
                // Refund atomically if bag is full
                await ctx.ledger.mutate({
                  idempotencyKey: `${idemKey}:refund`,
                  roleId: state.role.id,
                  currency: 'copper',
                  delta: totalPrice,
                  reason: 'shop_refund_bag_full',
                });
                ctx.notice(state, 'Túi đồ đã đầy.');
                return true;
              }
              state.role.items.push({ slot: freeSlot, itemId, count, bound: false });
            }
            ctx.saveRole(state.role.id);
            ctx.refreshRoleState(state);
            ctx.notice(state, `Đã mua ${count}× [${def.name}].`);
          }
        } catch (err) {
          ctx.notice(state, err instanceof EconomyError ? err.message : 'Giao dịch thất bại.');
        }
        return true;
      }

      if (opcode === C2S.SellItem) {
        const slot = reader.u16();
        const count = Math.max(1, reader.u16());
        const idemKey = reader.str(128) || `sell:${state.role.id}:${slot}:${Date.now()}:${Math.random()}`;
        const idx = state.role.items.findIndex((it) => it.slot === slot);
        const item = idx >= 0 ? state.role.items[idx] : undefined;
        const def = item ? ITEM_CATALOG[item.itemId] : undefined;
        if (!item || !def || item.count < count) {
          ctx.notice(state, 'Không có đủ vật phẩm để bán.');
          return true;
        }
        const payout = Math.max(1, Math.floor((def.price * count) / 2));
        await ctx.ledger.mutate({
          idempotencyKey: idemKey,
          roleId: state.role.id,
          currency: 'copper',
          delta: payout,
          reason: `shop_sell:${def.id}x${count}`,
        });
        item.count -= count;
        if (item.count <= 0) state.role.items.splice(idx, 1);
        ctx.saveRole(state.role.id);
        ctx.refreshRoleState(state);
        ctx.send(state, S2C.Notice, (w) => w.str(`Đã bán [${def.name}], nhận ${payout} Đồng.`));
        return true;
      }

      if (opcode === C2S.Pickup) {
        const dropId = reader.u32();
        ctx.pickupDrop(state, dropId);
        return true;
      }

      return false;
    },
  };
}
