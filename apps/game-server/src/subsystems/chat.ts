import { C2S, ChatChannel, S2C } from '@vlcm/protocol';
import type { GameplaySubsystem } from './types.js';

export function createChatSubsystem(): GameplaySubsystem {
  return {
    name: 'chat',
    handle(ctx, state, opcode, reader) {
      if (opcode !== C2S.Chat) return false;
      const channel = reader.u8();
      const text = reader.str(600).trim();
      if (text.length === 0 || text.length > 300) {
        ctx.notice(state, 'Nội dung chat phải từ 1 đến 300 ký tự.');
        return true;
      }
      const now = Date.now();
      if (now - state.lastChatAtMs < 600) {
        ctx.notice(state, 'Bạn gửi tin nhắn quá nhanh.');
        return true;
      }
      state.lastChatAtMs = now;

      const emit = (w: import('@vlcm/protocol').PacketWriter) => {
        w.u8(channel).u32(state.role.id).str(state.role.name).str(text);
      };

      if (channel === ChatChannel.World) {
        ctx.broadcastAll(S2C.Chat, emit);
      } else {
        ctx.broadcastObservers(
          { id: state.role.id, kind: 'player', scene: state.role.scene, x: state.role.x, y: state.role.y },
          S2C.Chat,
          emit,
          state,
        );
      }
      return true;
    },
  };
}
