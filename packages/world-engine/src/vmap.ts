export const VMAP_FLAG_SOLID = 1;
export const VMAP_FLAG_NO_SIT = 8;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  flag?: number;
}

export class VmapGrid {
  constructor(
    readonly width: number,
    readonly height: number,
    readonly tiles: Uint8Array,
  ) {
    if (tiles.byteLength !== width * height) {
      throw new Error(`VMAP size mismatch: expected ${width * height}, got ${tiles.byteLength}`);
    }
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  flagsAt(x: number, y: number): number {
    if (!this.inBounds(x, y)) return VMAP_FLAG_SOLID;
    return this.tiles[y * this.width + x] ?? VMAP_FLAG_SOLID;
  }

  isSolid(x: number, y: number): boolean {
    return (this.flagsAt(x, y) & VMAP_FLAG_SOLID) !== 0;
  }

  canSit(x: number, y: number): boolean {
    const f = this.flagsAt(x, y);
    return (f & (VMAP_FLAG_SOLID | VMAP_FLAG_NO_SIT)) === 0;
  }

  /**
   * Matches client canStep semantics: max 1 tile per axis, target must be walkable,
   * and diagonal steps cannot cut corners through adjacent solid tiles.
   */
  canStep(x0: number, y0: number, x1: number, y1: number): boolean {
    if (!this.inBounds(x1, y1)) return false;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    if (dx > 1 || dy > 1 || (dx === 0 && dy === 0)) return false;
    if (this.isSolid(x1, y1)) return false;
    if (dx === 1 && dy === 1) {
      if (this.isSolid(x1, y0) || this.isSolid(x0, y1)) return false;
    }
    return true;
  }

  findNearestWalkable(x: number, y: number, maxRadius = 10): { x: number; y: number } | null {
    const cx = Math.max(0, Math.min(this.width - 1, Math.round(x)));
    const cy = Math.max(0, Math.min(this.height - 1, Math.round(y)));
    if (!this.isSolid(cx, cy)) return { x: cx, y: cy };
    for (let r = 1; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (this.inBounds(nx, ny) && !this.isSolid(nx, ny)) {
            return { x: nx, y: ny };
          }
        }
      }
    }
    return null;
  }
}

export function parseVmap(buf: Uint8Array): VmapGrid {
  if (buf.byteLength < 9) {
    throw new Error('VMAP header too short');
  }
  const magic = String.fromCharCode(buf[0]!, buf[1]!, buf[2]!, buf[3]!);
  if (magic !== 'VMAP') {
    throw new Error(`Invalid VMAP magic: ${magic}`);
  }
  const version = buf[4]!;
  if (version !== 1) {
    throw new Error(`Unsupported VMAP version: ${version}`);
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const w = view.getUint16(5, false);
  const h = view.getUint16(7, false);
  if (buf.byteLength !== 9 + w * h) {
    throw new Error(`VMAP body size mismatch: expected ${9 + w * h}, got ${buf.byteLength}`);
  }
  return new VmapGrid(w, h, buf.slice(9));
}

export function serializeVmap(grid: VmapGrid): Uint8Array {
  const out = new Uint8Array(9 + grid.width * grid.height);
  out[0] = 'V'.charCodeAt(0);
  out[1] = 'M'.charCodeAt(0);
  out[2] = 'A'.charCodeAt(0);
  out[3] = 'P'.charCodeAt(0);
  out[4] = 1;
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint16(5, grid.width, false);
  view.setUint16(7, grid.height, false);
  out.set(grid.tiles, 9);
  return out;
}

export function createProceduralVmap(width: number, height: number, obstacles: Rect[] = []): VmapGrid {
  const tiles = new Uint8Array(width * height);
  // Solid outer border
  for (let x = 0; x < width; x++) {
    tiles[x] = VMAP_FLAG_SOLID;
    tiles[(height - 1) * width + x] = VMAP_FLAG_SOLID;
  }
  for (let y = 0; y < height; y++) {
    tiles[y * width] = VMAP_FLAG_SOLID;
    tiles[y * width + (width - 1)] = VMAP_FLAG_SOLID;
  }
  for (const r of obstacles) {
    const flag = r.flag ?? VMAP_FLAG_SOLID;
    for (let y = Math.max(0, r.y); y < Math.min(height, r.y + r.h); y++) {
      for (let x = Math.max(0, r.x); x < Math.min(width, r.x + r.w); x++) {
        tiles[y * width + x] = (tiles[y * width + x] ?? 0) | flag;
      }
    }
  }
  return new VmapGrid(width, height, tiles);
}
