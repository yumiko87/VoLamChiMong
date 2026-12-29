export interface AccountRecord {
  id: number;
  username: string;
  passwordHash: string;
  lockedAt: number | null;
  createdAt: number;
}

export interface RoleItem {
  slot: number;
  itemId: number;
  count: number;
  bound: boolean;
  stars?: number;
}

export interface RoleEquipment {
  weapon?: number;
  armor?: number;
  accessory?: number;
}

export interface SkillEntry {
  skillId: number;
  level: number;
  slot?: number;
}

export interface AutoConfig {
  enabled: boolean;
  hpPct: number;
  mpPct: number;
  autoLoot: boolean;
}

export interface RoleStats {
  maxHp: number;
  maxMp: number;
  maxPp: number;
  atk: number;
  def: number;
  crit: number;
  dodge: number;
  speed: number; // tiles/sec
}

export interface RoleRecord {
  id: number;
  accountId: number;
  account: string;
  name: string;
  sect: number; // 1..6 (1..4 playable)
  head: number; // 1..20
  sex: number;  // 0=female, 1=male
  level: number;
  exp: number;
  scene: number;
  x: number;
  y: number;
  hp: number;
  mp: number;
  pp: number;
  chanKhi: number;
  freePoints: number;
  points: [number, number, number, number]; // [atk, def, dex, vit]
  copper: number;
  gold: number;
  boundGold: number;
  bagCapacity: number;
  items: RoleItem[];
  equipped: RoleEquipment;
  skills: SkillEntry[];
  auto: AutoConfig;
  pveBestCombo: number;
  revision: number;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ChannelInfo {
  id: number;
  name: string;
  capacity: number;
  online: number;
  status: number; // 1=Nhanh, 2=Bình thường, 3=Đông
  ws: string;
}

export interface ServerInfo {
  id: number;
  no: number;
  name: string;
  status: number;
  capacity: number;
  online: number;
  http: string;
  ws: string;
  game: string;
  channels: ChannelInfo[];
}

export interface ApiInfo {
  ok: true;
  now: number;
  dataVersion: string;
  protoVersion: number;
}

export interface DeathRecapRecord {
  killerId: number;
  killerName: string;
  skillId: number;
  damage: number;
  sceneId: number;
  x: number;
  y: number;
  timestamp: number;
}

export interface ItemDef {
  id: number;
  name: string;
  kind: 'potion_hp' | 'potion_mp' | 'weapon' | 'armor' | 'material';
  value: number;
  price: number;
  minLevel: number;
  sect?: number;
  maxStack: number;
}

export interface SkillDef {
  id: number;
  name: string;
  sect: number; // 0=common
  mpCost: number;
  cooldownMs: number;
  range: number;
  power: number;
  aoeTargets: number;
}

export interface PortalDef {
  id: number;
  x: number;
  y: number;
  targetScene: number;
  targetX: number;
  targetY: number;
  label: string;
}

export interface NpcDef {
  id: number;
  name: string;
  role: 'quest' | 'shop' | 'depot' | 'forge' | 'teleporter';
  x: number;
  y: number;
}

export interface MonsterSpawnDef {
  cfgId: number;
  name: string;
  level: number;
  maxHp: number;
  atk: number;
  def: number;
  x: number;
  y: number;
  expReward: number;
  copperReward: number;
  isBoss?: boolean;
}
