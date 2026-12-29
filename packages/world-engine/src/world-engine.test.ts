import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AoiWorld,
  FixedTickScheduler,
  VMAP_FLAG_NO_SIT,
  WalkGuard,
  createProceduralVmap,
  parseVmap,
  serializeVmap,
} from './index.js';

test('VMAP roundtrip & diagonal corner blocking', () => {
  const grid = createProceduralVmap(16, 16, [
    { x: 5, y: 5, w: 1, h: 1 },
    { x: 8, y: 8, w: 2, h: 2, flag: VMAP_FLAG_NO_SIT },
  ]);
  const bytes = serializeVmap(grid);
  const parsed = parseVmap(bytes);
  assert.equal(parsed.width, 16);
  assert.equal(parsed.height, 16);
  assert.equal(parsed.isSolid(0, 0), true);
  assert.equal(parsed.isSolid(5, 5), true);
  assert.equal(parsed.canSit(8, 8), false);
  assert.equal(parsed.canSit(3, 3), true);
  // Stepping diagonally past corner (5,5) is blocked when orthogonally adjacent
  assert.equal(parsed.canStep(4, 5, 5, 4), false);
  assert.equal(parsed.canStep(3, 3, 4, 4), true);
});

test('AoiWorld isolates dungeon places sharing the same scene ID and keeps symmetry', () => {
  const entered: Array<[number, number]> = [];
  const left: Array<[number, number]> = [];
  const world = new AoiWorld(32, 2, {
    onEnter: (obs, tgt) => entered.push([obs.id, tgt.id]),
    onLeave: (obs, tgt) => left.push([obs.id, tgt.id]),
  });
  world.add({ id: 1, kind: 'player', scene: 20001, x: 10, y: 10 });
  world.add({ id: 2, kind: 'player', scene: 20001, x: 12, y: 12 });
  world.add({ id: 3, kind: 'player', scene: 20001, place: '20001#run1', x: 10, y: 10 });
  assert.equal(world.observers(world.get(1)!).length, 1);
  assert.equal(world.observers(world.get(3)!).length, 0);
  assert.equal(entered.length, 2); // (1,2) and (2,1)

  world.move(2, 120, 120);
  assert.equal(world.observers(world.get(1)!).length, 0);
  assert.equal(left.length, 2);
});

test('WalkGuard allows normal movement without rubber-band and clips wallhack/speedhack', () => {
  const grid = createProceduralVmap(40, 40, [{ x: 12, y: 10, w: 1, h: 5 }]);
  const guard = new WalkGuard({ graceMs: 350, maxBudgetTiles: 10 });
  const state = guard.createState(10, 10, 6, 1000);

  // Normal step East (dir=3)
  const ok = guard.validateWalk(state, grid, 10, 10, [3], 6, 1200);
  assert.equal(ok.repositioned, false);
  assert.equal(ok.finalX, 11);
  assert.equal(ok.strikeDelta, 0);

  // Attempt to walk straight into wall at x=12
  const wall = guard.validateWalk(state, grid, 11, 10, [3, 3], 6, 1400);
  assert.equal(wall.repositioned, true);
  assert.equal(wall.reason, 'WALL_HIT');
  assert.equal(wall.finalX, 11);

  // Speedhack attempt: 40 steps instantly
  const spam = guard.validateWalk(
    state,
    grid,
    11,
    10,
    Array.from({ length: 40 }, () => 5), // South
    6,
    1450,
  );
  assert.equal(spam.repositioned, true);
  assert.equal(spam.reason, 'SPEED_EXCEEDED');
  assert.ok(spam.acceptedDirs.length < 40);
});

test('FixedTickScheduler tracks p95 lag and stops cleanly on drain', () => {
  const s = new FixedTickScheduler(50, () => {});
  s.start();
  assert.equal(typeof s.eventLoopP95Ms, 'number');
  s.drain();
});
