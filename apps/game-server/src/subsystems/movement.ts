import { C2S, S2C } from '@vlcm/protocol';
import { createDefaultRoleStats } from '@vlcm/portal-api';
import type { GameplaySubsystem } from './types.js';

export function createMovementSubsystem(): GameplaySubsystem {
  return {
    name: 'movement',
    handle(ctx, state, opcode, reader) {
      if (opcode === C2S.Walk) {
        if (state.role.hp <= 0) return true;
        const startX = reader.i16();
        const startY = reader.i16();
        const count = reader.u8();
        if (count > 120 || reader.remaining() < count) return true;
        const dirs: number[] = [];
        for (let i = 0; i < count; i++) dirs.push(reader.u8());

        const runWalk = () => {
          const scene = ctx.scenes.get(state.role.scene);
          if (!scene) return;
          if (state.sitting) {
            state.sitting = false;
            ctx.broadcastObservers(
              { id: state.role.id, kind: 'player', scene: scene.id, x: state.role.x, y: state.role.y },
              S2C.EntityLook,
              (w) => w.u32(state.role.id).u8(0),
              state,
            );
          }
          const stats = createDefaultRoleStats(state.role);
          const result = ctx.walkGuard.validateWalk(
            state.walkState,
            scene.vmap,
            startX,
            startY,
            dirs,
            stats.speed,
          );
          if (result.finalX !== state.role.x || result.finalY !== state.role.y) {
            state.role.x = result.finalX;
            state.role.y = result.finalY;
            ctx.world.move(state.role.id, result.finalX, result.finalY);
            ctx.saveRole(state.role.id);
          }
          if (result.acceptedDirs.length > 0) {
            ctx.broadcastObservers(
              { id: state.role.id, kind: 'player', scene: scene.id, x: state.role.x, y: state.role.y },
              S2C.EntityWalk,
              (w) => {
                w.u32(state.role.id).i16(state.role.x).i16(state.role.y).u8(result.acceptedDirs.length);
                for (const d of result.acceptedDirs) w.u8(d);
              },
              state,
            );
          }
          if (result.repositioned) {
            ctx.send(state, S2C.EntityPos, (w) => {
              w.u32(state.role.id).i16(result.finalX).i16(result.finalY);
            });
            if (result.strikeDelta > 0 && state.walkState.strikes >= ctx.walkGuard.maxStrikes) {
              ctx.audit.log(
                'walk_guard_kick',
                state.account,
                { roleId: state.role.id, strikes: state.walkState.strikes, reason: result.reason },
                { level: 'security' },
              );
            }
          }
        };

        if (Date.now() < state.flyingUntilMs) {
          state.queuedGround.push(runWalk);
          return true;
        }
        runWalk();
        return true;
      }

      if (opcode === C2S.Stop) {
        if (state.role.hp <= 0) return true;
        const tx = reader.i16();
        const ty = reader.i16();
        const runStop = () => {
          const scene = ctx.scenes.get(state.role.scene);
          if (!scene) return;
          const stats = createDefaultRoleStats(state.role);
          const result = ctx.walkGuard.validateStop(state.walkState, scene.vmap, tx, ty, stats.speed);
          if (result.repositioned) {
            ctx.send(state, S2C.EntityPos, (w) => w.u32(state.role.id).i16(result.finalX).i16(result.finalY));
            return;
          }
          state.role.x = result.finalX;
          state.role.y = result.finalY;
          ctx.world.move(state.role.id, result.finalX, result.finalY);
          ctx.saveRole(state.role.id);
          ctx.broadcastObservers(
            { id: state.role.id, kind: 'player', scene: scene.id, x: state.role.x, y: state.role.y },
            S2C.EntityStop,
            (w) => w.u32(state.role.id).i16(result.finalX).i16(result.finalY),
            state,
          );
        };
        if (Date.now() < state.flyingUntilMs) {
          state.queuedGround.push(runStop);
          return true;
        }
        runStop();
        return true;
      }

      if (opcode === C2S.Jump) {
        if (state.role.hp <= 0) return true;
        const toX = reader.i16();
        const toY = reader.i16();
        const scene = ctx.scenes.get(state.role.scene);
        if (!scene) return true;
        const dist = Math.hypot(toX - state.role.x, toY - state.role.y);
        const ppCost = 20;
        if (!scene.vmap.inBounds(toX, toY) || scene.vmap.isSolid(toX, toY) || dist > 12 || state.role.pp < ppCost) {
          ctx.send(state, S2C.JumpReject, (w) => w.u8(state.role.pp < ppCost ? 1 : 2));
          return true;
        }
        state.sitting = false;
        state.role.pp -= ppCost;
        state.role.x = toX;
        state.role.y = toY;
        state.walkState.x = toX;
        state.walkState.y = toY;
        state.walkState.budgetTiles = Math.max(state.walkState.budgetTiles, 4);
        state.flyingUntilMs = Date.now() + 450;
        ctx.world.move(state.role.id, toX, toY);
        ctx.saveRole(state.role.id);
        ctx.broadcastObservers(
          { id: state.role.id, kind: 'player', scene: scene.id, x: toX, y: toY },
          S2C.JumpFly,
          (w) => w.u32(state.role.id).i16(toX).i16(toY),
          state,
        );
        ctx.send(state, S2C.JumpPp, (w) => w.u16(state.role.pp));
        return true;
      }

      if (opcode === C2S.Sit) {
        const wantSit = reader.u8() !== 0;
        const scene = ctx.scenes.get(state.role.scene);
        if (!scene) return true;
        if (wantSit && !scene.vmap.canSit(state.role.x, state.role.y)) {
          ctx.notice(state, 'Không thể đả tọa tại vị trí này.');
          return true;
        }
        state.sitting = wantSit;
        ctx.broadcastObservers(
          { id: state.role.id, kind: 'player', scene: scene.id, x: state.role.x, y: state.role.y },
          S2C.EntityLook,
          (w) => w.u32(state.role.id).u8(wantSit ? 1 : 0),
          state,
        );
        return true;
      }

      return false;
    },

    onTick(ctx, nowMs) {
      for (const state of ctx.clients.values()) {
        // Flush queued ground packets once jump flight ends
        if (state.flyingUntilMs > 0 && nowMs >= state.flyingUntilMs) {
          state.flyingUntilMs = 0;
          const queued = state.queuedGround.splice(0, state.queuedGround.length);
          for (const fn of queued) fn();
        }
        // Passive stamina regen + meditation Chân khí gain every 1s
        const stats = createDefaultRoleStats(state.role);
        if (nowMs % 1000 < 55) {
          if (state.role.pp < stats.maxPp) {
            state.role.pp = Math.min(stats.maxPp, state.role.pp + Math.max(5, Math.floor(stats.maxPp * 0.04)));
            ctx.send(state, S2C.JumpPp, (w) => w.u16(state.role.pp));
          }
          if (state.sitting && state.role.hp > 0) {
            state.role.chanKhi += 5;
            state.role.hp = Math.min(stats.maxHp, state.role.hp + Math.max(5, Math.floor(stats.maxHp * 0.03)));
            state.role.mp = Math.min(stats.maxMp, state.role.mp + Math.max(5, Math.floor(stats.maxMp * 0.04)));
            ctx.send(state, S2C.EntityHp, (w) => w.u32(state.role.id).i32(state.role.hp).i32(stats.maxHp));
            ctx.send(state, S2C.EntityMp, (w) => w.u32(state.role.id).i32(state.role.mp).i32(stats.maxMp));
            ctx.saveRole(state.role.id);
          }
        }
      }
    },
  };
}
