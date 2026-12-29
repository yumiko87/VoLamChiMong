import { DIR_DELTAS } from '@vlcm/protocol';
import { VmapGrid } from './vmap.js';

export interface WalkState {
  x: number;
  y: number;
  budgetTiles: number;
  lastTimestampMs: number;
  strikes: number;
}

export interface WalkValidationResult {
  acceptedDirs: number[];
  finalX: number;
  finalY: number;
  repositioned: boolean;
  strikeDelta: number;
  reason?: 'OUT_OF_BOUNDS' | 'START_DRIFT' | 'WALL_HIT' | 'SPEED_EXCEEDED' | 'BAD_DIR';
}

export interface WalkGuardOptions {
  graceMs?: number;
  maxStartDriftTiles?: number;
  maxBudgetTiles?: number;
  maxStrikes?: number;
}

/**
 * Server-authoritative movement guard combining:
 * 1) VMAP step-by-step collision (including diagonal corner blocking).
 * 2) Movement speed token budget with generous latency grace so legitimate players
 *    never rubber-band while speedhacks/teleports are immediately clipped.
 */
export class WalkGuard {
  private readonly graceMs: number;
  private readonly maxStartDriftTiles: number;
  private readonly maxBudgetTiles: number;
  readonly maxStrikes: number;

  constructor(opts: WalkGuardOptions = {}) {
    this.graceMs = opts.graceMs ?? 350;
    this.maxStartDriftTiles = opts.maxStartDriftTiles ?? 2;
    this.maxBudgetTiles = opts.maxBudgetTiles ?? 12;
    this.maxStrikes = opts.maxStrikes ?? 10;
  }

  createState(x: number, y: number, speedTilesPerSec: number, nowMs = Date.now()): WalkState {
    const graceTiles = (speedTilesPerSec * this.graceMs) / 1000;
    return {
      x,
      y,
      budgetTiles: Math.min(this.maxBudgetTiles, Math.max(4, graceTiles + 2)),
      lastTimestampMs: nowMs,
      strikes: 0,
    };
  }

  private refill(state: WalkState, speedTilesPerSec: number, nowMs: number): void {
    const elapsedMs = Math.max(0, nowMs - state.lastTimestampMs);
    state.lastTimestampMs = nowMs;
    const cap = Math.max(this.maxBudgetTiles, (speedTilesPerSec * (this.graceMs + 1000)) / 1000);
    state.budgetTiles = Math.min(cap, state.budgetTiles + (speedTilesPerSec * elapsedMs) / 1000);
  }

  validateWalk(
    state: WalkState,
    grid: VmapGrid,
    startX: number,
    startY: number,
    dirs: readonly number[],
    speedTilesPerSec: number,
    nowMs = Date.now(),
  ): WalkValidationResult {
    this.refill(state, speedTilesPerSec, nowMs);

    if (!grid.inBounds(startX, startY)) {
      state.strikes += 1;
      return {
        acceptedDirs: [],
        finalX: state.x,
        finalY: state.y,
        repositioned: true,
        strikeDelta: 1,
        reason: 'OUT_OF_BOUNDS',
      };
    }

    const drift = Math.max(Math.abs(startX - state.x), Math.abs(startY - state.y));
    if (drift > this.maxStartDriftTiles) {
      state.strikes += 1;
      return {
        acceptedDirs: [],
        finalX: state.x,
        finalY: state.y,
        repositioned: true,
        strikeDelta: 1,
        reason: 'START_DRIFT',
      };
    }

    let curX = state.x;
    let curY = state.y;
    const acceptedDirs: number[] = [];
    let repositioned = false;
    let reason: WalkValidationResult['reason'];
    let strikeDelta = 0;

    for (const dir of dirs) {
      const delta = DIR_DELTAS[dir];
      if (!delta) {
        repositioned = true;
        reason = 'BAD_DIR';
        strikeDelta = 1;
        break;
      }
      const nx = curX + delta[0];
      const ny = curY + delta[1];
      const stepCost = delta[0] !== 0 && delta[1] !== 0 ? Math.SQRT2 : 1;

      if (!grid.canStep(curX, curY, nx, ny)) {
        repositioned = true;
        reason = 'WALL_HIT';
        strikeDelta = 1;
        break;
      }
      if (state.budgetTiles < stepCost) {
        repositioned = true;
        reason = 'SPEED_EXCEEDED';
        strikeDelta = 1;
        break;
      }
      state.budgetTiles -= stepCost;
      curX = nx;
      curY = ny;
      acceptedDirs.push(dir);
    }

    state.x = curX;
    state.y = curY;
    state.strikes += strikeDelta;
    return { acceptedDirs, finalX: curX, finalY: curY, repositioned, strikeDelta, reason };
  }

  validateStop(
    state: WalkState,
    grid: VmapGrid,
    targetX: number,
    targetY: number,
    speedTilesPerSec: number,
    nowMs = Date.now(),
  ): WalkValidationResult {
    this.refill(state, speedTilesPerSec, nowMs);
    if (!grid.inBounds(targetX, targetY) || grid.isSolid(targetX, targetY)) {
      state.strikes += 1;
      return {
        acceptedDirs: [],
        finalX: state.x,
        finalY: state.y,
        repositioned: true,
        strikeDelta: 1,
        reason: grid.inBounds(targetX, targetY) ? 'WALL_HIT' : 'OUT_OF_BOUNDS',
      };
    }
    const dist = Math.hypot(targetX - state.x, targetY - state.y);
    if (dist <= this.maxStartDriftTiles) {
      if (dist <= state.budgetTiles) {
        state.budgetTiles -= dist;
        state.x = targetX;
        state.y = targetY;
        return { acceptedDirs: [], finalX: state.x, finalY: state.y, repositioned: false, strikeDelta: 0 };
      }
      state.strikes += 1;
      return {
        acceptedDirs: [],
        finalX: state.x,
        finalY: state.y,
        repositioned: true,
        strikeDelta: 1,
        reason: 'SPEED_EXCEEDED',
      };
    }
    state.strikes += 1;
    return {
      acceptedDirs: [],
      finalX: state.x,
      finalY: state.y,
      repositioned: true,
      strikeDelta: 1,
      reason: 'START_DRIFT',
    };
  }
}
