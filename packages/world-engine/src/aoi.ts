export type EntityKind = 'player' | 'monster' | 'npc' | 'drop';

export interface AoiEntity {
  readonly id: number;
  readonly kind: EntityKind;
  scene: number;
  place?: string;
  x: number;
  y: number;
  meta?: unknown;
}

export interface AoiCallbacks<T extends AoiEntity> {
  onEnter(observer: T, target: T): void;
  onLeave(observer: T, target: T): void;
}

interface PlaceBucket<T extends AoiEntity> {
  entities: Map<number, T>;
  cells: Map<string, Set<number>>;
}

export class AoiWorld<T extends AoiEntity = AoiEntity> {
  private readonly places = new Map<string, PlaceBucket<T>>();
  private readonly entityPlace = new Map<number, string>();
  private readonly entityCell = new Map<number, string>();

  constructor(
    readonly cellSize = 32,
    readonly viewRadiusCells = 2,
    private readonly callbacks?: AoiCallbacks<T>,
  ) {}

  keyOf(entity: Pick<AoiEntity, 'scene' | 'place'>): string {
    return entity.place ?? String(entity.scene);
  }

  private cellCoord(x: number, y: number): [number, number] {
    return [Math.floor(x / this.cellSize), Math.floor(y / this.cellSize)];
  }

  private cellKey(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  private getOrCreatePlace(placeKey: string): PlaceBucket<T> {
    let bucket = this.places.get(placeKey);
    if (!bucket) {
      bucket = { entities: new Map(), cells: new Map() };
      this.places.set(placeKey, bucket);
    }
    return bucket;
  }

  private gatherNearby(bucket: PlaceBucket<T>, x: number, y: number, excludeId: number): Set<T> {
    const [cx, cy] = this.cellCoord(x, y);
    const out = new Set<T>();
    for (let dy = -this.viewRadiusCells; dy <= this.viewRadiusCells; dy++) {
      for (let dx = -this.viewRadiusCells; dx <= this.viewRadiusCells; dx++) {
        const set = bucket.cells.get(this.cellKey(cx + dx, cy + dy));
        if (!set) continue;
        for (const id of set) {
          if (id === excludeId) continue;
          const e = bucket.entities.get(id);
          if (e) out.add(e);
        }
      }
    }
    return out;
  }

  add(entity: T): void {
    if (this.entityPlace.has(entity.id)) {
      this.remove(entity.id);
    }
    const pk = this.keyOf(entity);
    const bucket = this.getOrCreatePlace(pk);
    const [cx, cy] = this.cellCoord(entity.x, entity.y);
    const ck = this.cellKey(cx, cy);

    const neighbors = this.gatherNearby(bucket, entity.x, entity.y, entity.id);
    bucket.entities.set(entity.id, entity);
    let cell = bucket.cells.get(ck);
    if (!cell) {
      cell = new Set();
      bucket.cells.set(ck, cell);
    }
    cell.add(entity.id);
    this.entityPlace.set(entity.id, pk);
    this.entityCell.set(entity.id, ck);

    if (this.callbacks) {
      for (const n of neighbors) {
        this.callbacks.onEnter(entity, n);
        this.callbacks.onEnter(n, entity);
      }
    }
  }

  move(id: number, x: number, y: number): void {
    const pk = this.entityPlace.get(id);
    if (!pk) return;
    const bucket = this.places.get(pk);
    if (!bucket) return;
    const entity = bucket.entities.get(id);
    if (!entity) return;

    const oldNeighbors = this.gatherNearby(bucket, entity.x, entity.y, id);
    const oldCk = this.entityCell.get(id)!;
    const [ncx, ncy] = this.cellCoord(x, y);
    const newCk = this.cellKey(ncx, ncy);

    entity.x = x;
    entity.y = y;

    if (newCk !== oldCk) {
      const oldCell = bucket.cells.get(oldCk);
      if (oldCell) {
        oldCell.delete(id);
        if (oldCell.size === 0) bucket.cells.delete(oldCk);
      }
      let newCell = bucket.cells.get(newCk);
      if (!newCell) {
        newCell = new Set();
        bucket.cells.set(newCk, newCell);
      }
      newCell.add(id);
      this.entityCell.set(id, newCk);

      const newNeighbors = this.gatherNearby(bucket, x, y, id);
      if (this.callbacks) {
        for (const n of oldNeighbors) {
          if (!newNeighbors.has(n)) {
            this.callbacks.onLeave(entity, n);
            this.callbacks.onLeave(n, entity);
          }
        }
        for (const n of newNeighbors) {
          if (!oldNeighbors.has(n)) {
            this.callbacks.onEnter(entity, n);
            this.callbacks.onEnter(n, entity);
          }
        }
      }
    }
  }

  remove(id: number): T | undefined {
    const pk = this.entityPlace.get(id);
    if (!pk) return undefined;
    const bucket = this.places.get(pk);
    if (!bucket) return undefined;
    const entity = bucket.entities.get(id);
    if (!entity) return undefined;

    const neighbors = this.gatherNearby(bucket, entity.x, entity.y, id);
    const ck = this.entityCell.get(id);
    if (ck) {
      const cell = bucket.cells.get(ck);
      if (cell) {
        cell.delete(id);
        if (cell.size === 0) bucket.cells.delete(ck);
      }
    }
    bucket.entities.delete(id);
    this.entityPlace.delete(id);
    this.entityCell.delete(id);
    if (bucket.entities.size === 0) {
      this.places.delete(pk);
    }

    if (this.callbacks) {
      for (const n of neighbors) {
        this.callbacks.onLeave(entity, n);
        this.callbacks.onLeave(n, entity);
      }
    }
    return entity;
  }

  get(id: number): T | undefined {
    const pk = this.entityPlace.get(id);
    if (!pk) return undefined;
    return this.places.get(pk)?.entities.get(id);
  }

  observers(entity: Pick<AoiEntity, 'id' | 'scene' | 'place' | 'x' | 'y'>): T[] {
    const bucket = this.places.get(this.keyOf(entity));
    if (!bucket) return [];
    return [...this.gatherNearby(bucket, entity.x, entity.y, entity.id)];
  }

  inPlace(placeKey: string): T[] {
    const bucket = this.places.get(placeKey);
    if (!bucket) return [];
    return [...bucket.entities.values()];
  }

  get placeCount(): number {
    return this.places.size;
  }

  get entityCount(): number {
    return this.entityPlace.size;
  }
}
