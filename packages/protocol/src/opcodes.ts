export const PROTO_VERSION = 3;

export const C2S = {
  Hello: 1,
  SceneReady: 2,
  Stop: 3,
  Chat: 4,
  Attack: 6,
  ClientLog: 7,
  GM: 8,
  LeaveGame: 9,
  Cast: 200,
  Slot: 201,
  UseItem: 260,
  EquipItem: 261,
  BuyItem: 262,
  SellItem: 263,
  Pickup: 270,
  Sit: 355,
  AttrSheet: 370,
  AddStat: 371,
  SubStat: 372,
  Jump: 819,
  AutoConfig: 1120,
  AutoToggle: 1122,
  HeadChange: 1200,
  UpgradeSkill: 1201,
  TeleportQuote: 2040,
  Teleport: 2041,
  Pong: 10003,
  Transport: 10051,
  Walk: 10061,
  MacroKy: 10680,
  ScenePx: 11550,
  Heartbeat: 40301,
} as const;

export const S2C = {
  Welcome: 101,
  EnterScene: 102,
  EntityEnter: 103,
  EntityLeave: 104,
  EntityWalk: 105,
  EntityStop: 106,
  EntityPos: 107,
  Chat: 108,
  Attack: 109,
  EntityHp: 110,
  EntityDead: 111,
  Notice: 112,
  SelfAttr: 113,
  Kick: 114,
  EntityRevive: 115,
  EntityLook: 116,
  DeathRecap: 118,
  SkillDefs: 210,
  SkillState: 211,
  EntityMp: 212,
  SkillCast: 214,
  ItemDefs: 240,
  BagSnapshot: 241,
  DropSpawn: 250,
  DropRemove: 251,
  JumpFly: 820,
  JumpState: 821,
  JumpPp: 822,
  JumpReject: 823,
  Wallet: 850,
  TeleportQuote: 2060,
  PveCombo: 2380,
  Ping: 10002,
} as const;

export type C2SOpcode = (typeof C2S)[keyof typeof C2S];
export type S2COpcode = (typeof S2C)[keyof typeof S2C];

export const AttackFlags = {
  None: 0,
  Crit: 1,
  Miss: 2,
  Dead: 4,
} as const;

export const ChatChannel = {
  Scene: 1,
  World: 2,
  Whisper: 3,
  Party: 4,
  Guild: 5,
} as const;

export const KickReason = {
  MalformedHello: 'Gói đăng nhập sai định dạng',
  RoleNotFound: 'Không tìm thấy nhân vật',
  SessionExpired: 'Phiên đăng nhập hết hạn, hãy đăng nhập lại',
  NotLoggedIn: 'Chưa đăng nhập',
  DuplicateLogin: 'Bạn đăng nhập ở nơi khác, bị ngắt kết nối với server.',
  AccountLocked: 'Tài khoản đã bị khoá.',
  ServerDraining: 'Máy chủ đang bảo trì, vui lòng thử lại sau.',
} as const;

export const SECT_NAMES: Record<number, string> = {
  1: 'Thiếu Lâm',
  2: 'Toàn Chân',
  3: 'Cổ Mộ',
  4: 'Đào Hoa',
  5: 'Bạch Đà',
  6: 'Minh Giáo',
};

export const PLAYABLE_SECTS = [1, 2, 3, 4] as const;

export const DIR_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], // 0: NW
  [0, -1],  // 1: N
  [1, -1],  // 2: NE
  [1, 0],   // 3: E
  [1, 1],   // 4: SE
  [0, 1],   // 5: S
  [-1, 1],  // 6: SW
  [-1, 0],  // 7: W
];
