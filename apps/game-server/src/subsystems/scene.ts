import { C2S, S2C } from '@vlcm/protocol';
import { createDefaultRoleStats } from '@vlcm/portal-api';
import type { GameplaySubsystem } from './types.js';

export function createSceneSubsystem(): GameplaySubsystem {
  return {
    name: 'scene',
    handle(ctx, state, opcode, reader) {
      if (opcode === C2S.SceneReady) {
        const sceneId = reader.u32();
        const scene = ctx.scenes.get(sceneId) ?? ctx.scenes.get(state.role.scene);
        if (!scene) return true;
        // Register player entity into AOI world
        ctx.world.add({
          id: state.role.id,
          kind: 'player',
          scene: scene.id,
          x: state.role.x,
          y: state.role.y,
          meta: { name: state.role.name, sect: state.role.sect, level: state.role.level, hp: state.role.hp },
        });
        ctx.refreshRoleState(state);
        return true;
      }

      if (opcode === C2S.Transport) {
        const portalId = reader.u32();
        const scene = ctx.scenes.get(state.role.scene);
        if (!scene) return true;
        const portal = scene.portals.find((p) => p.id === portalId);
        if (!portal) {
          ctx.notice(state, 'Cổng dịch chuyển không tồn tại.');
          return true;
        }
        const dist = Math.max(Math.abs(state.role.x - portal.x), Math.abs(state.role.y - portal.y));
        if (dist > 3) {
          ctx.notice(state, 'Hãy lại gần cổng dịch chuyển hơn.');
          return true;
        }
        ctx.enterScene(state, portal.targetScene, portal.targetX, portal.targetY);
        return true;
      }

      if (opcode === C2S.TeleportQuote) {
        const targetScene = reader.u32();
        const scene = ctx.scenes.get(targetScene);
        ctx.send(state, S2C.TeleportQuote, (w) => {
          w.u32(targetScene).u32(scene ? 50 : 0).str(scene?.name ?? '');
        });
        return true;
      }

      if (opcode === C2S.Teleport) {
        const targetScene = reader.u32();
        const scene = ctx.scenes.get(targetScene);
        if (!scene) {
          ctx.notice(state, 'Bản đồ đích không tồn tại.');
          return true;
        }
        const tx = reader.remaining() >= 4 ? reader.i16() : Math.floor(scene.width / 2);
        const ty = reader.remaining() >= 2 ? reader.i16() : Math.floor(scene.height / 2);
        const walkable = scene.vmap.findNearestWalkable(tx, ty) ?? { x: 32, y: 32 };
        ctx.enterScene(state, scene.id, walkable.x, walkable.y);
        return true;
      }

      if (opcode === C2S.AttrSheet) {
        ctx.refreshRoleState(state);
        return true;
      }

      if (opcode === C2S.AddStat) {
        const idx = reader.u8();
        const amt = reader.u16();
        if (idx < 4 && amt > 0 && amt <= state.role.freePoints) {
          state.role.points[idx]! += amt;
          state.role.freePoints -= amt;
          const stats = createDefaultRoleStats(state.role);
          state.role.hp = Math.min(state.role.hp, stats.maxHp);
          state.role.mp = Math.min(state.role.mp, stats.maxMp);
          ctx.saveRole(state.role.id);
          ctx.refreshRoleState(state);
        }
        return true;
      }

      return false;
    },
  };
}
