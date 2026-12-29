import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ItemDef, MonsterSpawnDef, NpcDef, PortalDef, SkillDef } from '@vlcm/protocol';
import { VmapGrid, createProceduralVmap, parseVmap } from '@vlcm/world-engine';

export interface SceneData {
  id: number;
  name: string;
  width: number;
  height: number;
  permitPvp: boolean;
  safeZone: boolean;
  vmap: VmapGrid;
  npcs: NpcDef[];
  portals: PortalDef[];
  spawns: MonsterSpawnDef[];
}

export const ITEM_CATALOG: Record<number, ItemDef> = {
  101: { id: 101, name: 'Kim Sang Dược', kind: 'potion_hp', value: 180, price: 80, minLevel: 1, maxStack: 99 },
  102: { id: 102, name: 'Hoàn Hồn Đan', kind: 'potion_mp', value: 120, price: 60, minLevel: 1, maxStack: 99 },
  201: { id: 201, name: 'Thanh Phong Kiếm', kind: 'weapon', value: 22, price: 450, minLevel: 1, maxStack: 1 },
  202: { id: 202, name: 'Huyền Thiết Giáp', kind: 'armor', value: 18, price: 500, minLevel: 1, maxStack: 1 },
  301: { id: 301, name: 'Bích Linh Đơn', kind: 'material', value: 1, price: 150, minLevel: 1, maxStack: 99 },
  302: { id: 302, name: 'Đá Ám Khí', kind: 'material', value: 1, price: 200, minLevel: 1, maxStack: 99 },
};

export const SKILL_CATALOG: Record<number, SkillDef> = {
  1: { id: 1, name: 'Công Kích Cơ Bản', sect: 0, mpCost: 0, cooldownMs: 550, range: 3, power: 1.0, aoeTargets: 1 },
  1001: { id: 1001, name: 'La Hán Quyền', sect: 1, mpCost: 12, cooldownMs: 900, range: 4, power: 1.45, aoeTargets: 2 },
  2001: { id: 2001, name: 'Nhất Khí Hóa Tam Thanh', sect: 2, mpCost: 14, cooldownMs: 950, range: 5, power: 1.5, aoeTargets: 2 },
  3001: { id: 3001, name: 'Ngọc Nữ Tâm Kinh', sect: 3, mpCost: 13, cooldownMs: 850, range: 5, power: 1.55, aoeTargets: 2 },
  4001: { id: 4001, name: 'Phân Hoa Phất Liễu', sect: 4, mpCost: 15, cooldownMs: 900, range: 6, power: 1.6, aoeTargets: 3 },
};

export function expRequiredForLevel(level: number): number {
  return Math.max(100, Math.floor(100 * Math.pow(level, 1.6)));
}

export function loadWorldScenes(worldDataDir?: string): Map<number, SceneData> {
  const scenes = new Map<number, SceneData>();

  if (worldDataDir && existsSync(join(worldDataDir, 'scene')) && existsSync(join(worldDataDir, 'map'))) {
    const sceneDir = resolve(worldDataDir, 'scene');
    const mapDir = resolve(worldDataDir, 'map');
    for (const file of readdirSync(sceneDir)) {
      if (!file.endsWith('.json')) continue;
      const raw = JSON.parse(readFileSync(join(sceneDir, file), 'utf8')) as {
        id: number;
        name: string;
        w: number;
        h: number;
        pathName: string;
        permitPvp?: boolean;
        npcs?: Array<{ id: number; name: string; x: number; y: number }>;
        trans?: Array<{ x: number; y: number; target: number; tx?: number; ty?: number; name?: string }>;
      };
      const vmapPath = join(mapDir, `${raw.pathName}.vmap`);
      if (!existsSync(vmapPath)) continue;
      const vmap = parseVmap(readFileSync(vmapPath));
      scenes.set(raw.id, {
        id: raw.id,
        name: raw.name,
        width: raw.w,
        height: raw.h,
        permitPvp: raw.permitPvp ?? false,
        safeZone: !raw.permitPvp,
        vmap,
        npcs: (raw.npcs ?? []).map((n) => ({ id: n.id, name: n.name, role: 'quest', x: n.x, y: n.y })),
        portals: (raw.trans ?? []).map((p, idx) => ({
          id: idx + 1,
          x: p.x,
          y: p.y,
          targetScene: p.target,
          targetX: p.tx ?? 32,
          targetY: p.ty ?? 32,
          label: p.name ?? `Đến ${p.target}`,
        })),
        spawns: [],
      });
    }
    if (scenes.size > 0) return scenes;
  }

  // Procedural playable starter world when external 1.2GB asset pack is not mounted
  const zhongnanVmap = createProceduralVmap(64, 64, [
    { x: 14, y: 12, w: 6, h: 4 },
    { x: 42, y: 18, w: 5, h: 7 },
    { x: 18, y: 40, w: 8, h: 3 },
    { x: 44, y: 42, w: 6, h: 5 },
    { x: 29, y: 29, w: 2, h: 2, flag: 8 }, // no-sit altar marker
  ]);

  scenes.set(20001, {
    id: 20001,
    name: 'Chung Nam Sơn 2',
    width: 64,
    height: 64,
    permitPvp: false,
    safeZone: true,
    vmap: zhongnanVmap,
    npcs: [
      { id: 9001, name: 'Khúc Linh Lung', role: 'quest', x: 30, y: 27 },
      { id: 9002, name: 'Tiệm Tạp Hóa', role: 'shop', x: 35, y: 27 },
      { id: 9003, name: 'Truyền Tống', role: 'teleporter', x: 32, y: 23 },
    ],
    portals: [
      { id: 1, x: 52, y: 32, targetScene: 20002, targetX: 14, targetY: 32, label: 'Tương Dương Phủ' },
    ],
    spawns: [
      { cfgId: 501, name: 'Sơn Tặc', level: 3, maxHp: 90, atk: 12, def: 3, x: 24, y: 33, expReward: 65, copperReward: 35 },
      { cfgId: 501, name: 'Sơn Tặc', level: 3, maxHp: 90, atk: 12, def: 3, x: 27, y: 36, expReward: 65, copperReward: 35 },
      { cfgId: 501, name: 'Sơn Tặc', level: 4, maxHp: 110, atk: 14, def: 4, x: 37, y: 35, expReward: 80, copperReward: 42 },
      { cfgId: 502, name: 'Hắc Phong Đạo Tặc', level: 5, maxHp: 140, atk: 16, def: 5, x: 39, y: 29, expReward: 95, copperReward: 55 },
      { cfgId: 502, name: 'Hắc Phong Đạo Tặc', level: 5, maxHp: 140, atk: 16, def: 5, x: 26, y: 24, expReward: 95, copperReward: 55 },
      { cfgId: 599, name: 'Đầu Lĩnh Sơn Tặc', level: 8, maxHp: 320, atk: 24, def: 8, x: 48, y: 26, expReward: 220, copperReward: 150, isBoss: true },
    ],
  });

  const xiangyangVmap = createProceduralVmap(64, 64, [
    { x: 20, y: 15, w: 7, h: 5 },
    { x: 37, y: 15, w: 7, h: 5 },
    { x: 20, y: 44, w: 7, h: 5 },
    { x: 37, y: 44, w: 7, h: 5 },
  ]);

  scenes.set(20002, {
    id: 20002,
    name: 'Tương Dương',
    width: 64,
    height: 64,
    permitPvp: false,
    safeZone: true,
    vmap: xiangyangVmap,
    npcs: [
      { id: 9101, name: 'Thủ Khố', role: 'depot', x: 28, y: 28 },
      { id: 9102, name: 'Phạm Xảo Tượng (Cường Hóa)', role: 'forge', x: 35, y: 28 },
      { id: 9103, name: 'Thương Nhân Kỳ Trân', role: 'shop', x: 32, y: 36 },
    ],
    portals: [
      { id: 2, x: 10, y: 32, targetScene: 20001, targetX: 48, targetY: 32, label: 'Chung Nam Sơn 2' },
    ],
    spawns: [],
  });

  return scenes;
}
