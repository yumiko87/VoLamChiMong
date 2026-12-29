import type { PacketReader } from '@vlcm/protocol';
import type { GameContext, GameSocketState, GameplaySubsystem } from './types.js';

export class SubsystemRegistry {
  private readonly list: GameplaySubsystem[] = [];

  register(sub: GameplaySubsystem): void {
    this.list.push(sub);
  }

  async dispatch(ctx: GameContext, state: GameSocketState, opcode: number, reader: PacketReader): Promise<boolean> {
    for (const sub of this.list) {
      const handled = await sub.handle(ctx, state, opcode, reader);
      if (handled) return true;
    }
    return false;
  }

  login(ctx: GameContext, state: GameSocketState): void {
    for (const sub of this.list) sub.onLogin?.(ctx, state);
  }

  logout(ctx: GameContext, state: GameSocketState): void {
    for (const sub of this.list) sub.onLogout?.(ctx, state);
  }

  tick(ctx: GameContext, nowMs: number): void {
    for (const sub of this.list) sub.onTick?.(ctx, nowMs);
  }

  get names(): string[] {
    return this.list.map((s) => s.name);
  }
}
