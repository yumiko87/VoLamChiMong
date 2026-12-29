import { ProtocolError } from './codec.js';
import { C2S } from './opcodes.js';

type Rule = { exact?: number; min?: number; max?: number };

const INBOUND_RULES: Record<number, Rule> = {
  [C2S.Hello]: { min: 6, max: 512 },
  [C2S.SceneReady]: { exact: 4 },
  [C2S.Stop]: { exact: 4 },
  [C2S.Chat]: { min: 3, max: 1024 },
  [C2S.Attack]: { exact: 6 },
  [C2S.LeaveGame]: { exact: 0 },
  [C2S.Cast]: { exact: 12 },
  [C2S.Slot]: { exact: 6 },
  [C2S.UseItem]: { exact: 6 },
  [C2S.EquipItem]: { exact: 6 },
  [C2S.BuyItem]: { min: 8, max: 140 },
  [C2S.SellItem]: { min: 6, max: 140 },
  [C2S.Pickup]: { exact: 4 },
  [C2S.Sit]: { exact: 1 },
  [C2S.AttrSheet]: { exact: 0 },
  [C2S.AddStat]: { exact: 3 },
  [C2S.SubStat]: { exact: 3 },
  [C2S.Jump]: { exact: 4 },
  [C2S.AutoConfig]: { exact: 3 },
  [C2S.AutoToggle]: { exact: 1 },
  [C2S.HeadChange]: { exact: 1 },
  [C2S.UpgradeSkill]: { exact: 4 },
  [C2S.TeleportQuote]: { exact: 4 },
  [C2S.Teleport]: { min: 4, max: 8 },
  [C2S.Pong]: { exact: 8 },
  [C2S.Transport]: { exact: 4 },
  [C2S.Walk]: { min: 5, max: 125 },
  [C2S.Heartbeat]: { exact: 4 },
};

export function validateInboundPacket(id: number, body: Uint8Array): void {
  const rule = INBOUND_RULES[id];
  if (!rule) return; // Unknown opcodes are safely ignored or rejected by dispatcher
  const len = body.byteLength;
  if (rule.exact !== undefined && len !== rule.exact) {
    throw new ProtocolError(
      `Packet ${id} expected exact body length ${rule.exact}, got ${len}`,
      'BAD_BODY_LENGTH',
    );
  }
  if (rule.min !== undefined && len < rule.min) {
    throw new ProtocolError(
      `Packet ${id} expected min body length ${rule.min}, got ${len}`,
      'BAD_BODY_LENGTH',
    );
  }
  if (rule.max !== undefined && len > rule.max) {
    throw new ProtocolError(
      `Packet ${id} expected max body length ${rule.max}, got ${len}`,
      'BAD_BODY_LENGTH',
    );
  }
}
