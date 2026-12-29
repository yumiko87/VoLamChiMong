'use strict';
// Unified "Kỳ ngộ giang hồ" backend (v0.5.0):
// Combines ALL 13 tabs matching 42.96.16.138/choi/ AND preserves play.kyucvlcm.click's
// 154-item/7-tab Tiền Trang Chi Mộng, Giftcodes, Đăng nhập, Năng động, & Tích Lũy Nhận Quà.
const fs = require('node:fs');
const path = require('node:path');

const TT_CATALOG = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/tientrang-catalog.json'), 'utf8'));
const TT_ITEMS_BY_ROW = new Map();
for (const tab of TT_CATALOG.tabs) {
  for (const item of tab.items) TT_ITEMS_BY_ROW.set(item.rowId, { ...item, tabId: tab.id, tabName: tab.name });
}
const SKILLS = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/skills.json'), 'utf8'));
const PARTY_SKILLS = (() => {
  const m = new Map();
  for (const s of SKILLS) {
    if (!s.party) continue;
    if (!m.has(s.party)) m.set(s.party, []);
    m.get(s.party).push(s);
  }
  for (const list of m.values()) list.sort((a, b) => a.needLevel - b.needLevel || a.mode - b.mode);
  return m;
})();
const SECT_BODY = Object.freeze({ 1: 152, 2: 148, 3: 150, 4: 156 });
const SECT_NAMES = Object.freeze({ 1: 'Thiếu Lâm', 2: 'Toàn Chân', 3: 'Cổ Mộ', 4: 'Đào Hoa' });

const GIFTCODES_DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/giftcodes.json'), 'utf8')).codes || {};
const GIFT_PREVIEW = Object.freeze([
  { code: 'VLCM1',      title: 'Gói Tân Thủ',  desc: 'Vàng +50.000 · Vé Vàng +5.000 · Đồng +5.000.000 · EXP +500.000 · Dược phẩm ×20' },
  { code: 'VLCMDONG',   title: 'Gói Đồng',     desc: 'Đồng +1.000.000 · Đĩnh Sắt ×2' },
  { code: 'MONGCHITON', title: 'Mộng Chí Tôn', desc: 'Đồng +100.000 · Kim Sang Dược ×20 · Nội Lực Đan ×20' },
  { code: 'TANTHU2026', title: 'Tân Thủ 2026', desc: 'Đồng +50.000 · Vàng +100 · Tục Mệnh Đơn ×5 · Tụ Pháp Đơn ×5' },
  { code: 'PHUCLOI',    title: 'Quà Phúc Lợi', desc: 'Nguyên liệu cao cấp ×10 · Đĩnh Sắt ×10' },
  { code: 'VIPTHANG',   title: 'Quà Tháng',    desc: 'Vàng +200 · Hồi Thể Đơn ×5' },
]);

// 42.96.16.138: 10-item Đổi nguyên liệu bằng Vàng khóa
const EXCHANGE_ITEMS = Object.freeze([
  { id: 910065, name: 'Bùa Đổi Môn Phái',        price: 200, icon: '/cdn/res/data/ico_jpg/icon_2940.jpg',  note: 'Đổi môn phái' },
  { id: 40826,  name: 'Chuyển Chức Huyền Thiết', price: 50,  icon: '/cdn/res/data/ico_jpg/icon_11345.jpg', note: 'Chuyển vũ khí Lv60+' },
  { id: 910066, name: 'Hồn Nguyên Đơn',          price: 5,   icon: '/cdn/res/data/ico_jpg/icon_4847.jpg',  note: 'Nâng cấp Hồn Hoàn' },
  { id: 910067, name: 'Đột Phá Hồn Lực',         price: 25,  icon: '/cdn/res/data/ico_jpg/icon_5394.jpg',  note: 'Đột phá mốc 10' },
  { id: 910068, name: 'Linh Phách Hộ Thể',       price: 15,  icon: '/cdn/res/data/ico_jpg/icon_4779.jpg',  note: 'Bảo vệ cấp đột phá' },
  { id: 910069, name: 'Hồn Cốt Khải Giới',       price: 50,  icon: '/cdn/res/data/ico_jpg/icon_2373.jpg',  note: 'Mở ô Hồn Cốt 5/6' },
  { id: 910070, name: 'Huân Chương Hồn Cốt',     price: 40,  icon: '/cdn/res/data/ico_jpg/icon_16742.jpg', note: 'Khảm ô Hồn Cốt' },
  { id: 910071, name: 'Ấn Linh Thú',             price: 100, icon: '/cdn/res/data/ico_jpg/icon_21012.jpg', note: 'Kích hoạt Lục Long / Phụng Điêu' },
  { id: 732267, name: 'Giám Bảo Lệnh',           price: 100, icon: '/cdn/res/data/ico_jpg/icon_10675.jpg', note: 'Đặt cược Vạn Bảo Các' },
  { id: 910076, name: 'Mảnh Bí Kíp',             price: 30,  icon: '/cdn/res/data/ico_jpg/icon_2918.jpg',  note: 'Đổi bí kíp khóa' },
]);

// 42.96.16.138: Đoạn Chiến Thương milestones
const DCT_MILESTONES = Object.freeze([
  { score: 50,  itemId: 3100, name: 'Thông Lam', count: 1, icon: '/cdn/res/data/ico_jpg/icon_3783.jpg' },
  { score: 150, itemId: 3100, name: 'Thông Lam', count: 3, icon: '/cdn/res/data/ico_jpg/icon_3783.jpg' },
  { score: 250, itemId: 3100, name: 'Thông Lam', count: 5, icon: '/cdn/res/data/ico_jpg/icon_3783.jpg' },
]);

// 42.96.16.138: Monthly check-in milestones (3/7/15/28)
const MONTH_SIGN_MILESTONES = Object.freeze([
  { day: 3,  items: [{ id: 2016, name: 'Hồi Thể Đơn', count: 2, icon: '/cdn/res/data/ico_jpg/icon_3526.jpg' }] },
  { day: 7,  items: [{ id: 2014, name: 'Tục Mệnh Đơn', count: 2, icon: '/cdn/res/data/ico_jpg/icon_3527.jpg' }] },
  { day: 15, items: [{ id: 9298, name: 'Nguyên liệu cao cấp', count: 3, icon: '/cdn/res/data/ico_jpg/icon_5479.jpg' }] },
  { day: 28, items: [{ id: 9318, name: 'Đĩnh Sắt', count: 5, icon: '/cdn/res/data/ico_big/ico5398.png' }] },
]);

// 42.96.16.138: Online rewards (15/30/60/120 phút)
const ONLINE_TIERS = Object.freeze([
  { minutes: 15,  items: [{ id: 900001, name: 'Kim Sang Dược', count: 10, icon: '/cdn/res/data/ico_jpg/icon_2468.jpg' }] },
  { minutes: 30,  items: [{ id: 900002, name: 'Nội Lực Đan', count: 10, icon: '/cdn/res/data/ico_jpg/icon_2469.jpg' }] },
  { minutes: 60,  items: [{ id: 2016, name: 'Hồi Thể Đơn', count: 3, icon: '/cdn/res/data/ico_jpg/icon_3526.jpg' }] },
  { minutes: 120, items: [{ id: 9298, name: 'Nguyên liệu cao cấp', count: 2, icon: '/cdn/res/data/ico_jpg/icon_5479.jpg' }] },
]);

// Consecutive login rewards (play.kyucvlcm.click 2/4/7 ngày)
const LOGIN_TIERS = Object.freeze([
  { day: 2, items: [{ id: 1010, name: 'Kinh Mạch Đồng Nhân', count: 1, iconBig: 2264 }, { id: 1101, name: 'Kinh Nghiệm Đơn x2', count: 1, iconBig: 2255 }] },
  { day: 4, items: [{ id: 1222, name: 'Bồ Đề Đơn', count: 1, iconBig: 4409 }, { id: 1021, name: 'Đá Dưỡng Thiên', count: 1, iconBig: 4216 }, { id: 1012, name: 'Loa Nhỏ', count: 1, iconBig: 2256 }] },
  { day: 7, items: [{ id: 1201, name: 'Hoa Hồng Đỏ', count: 3, iconBig: 2446 }, { id: 9104, name: 'Bia Ám Khí', count: 2, iconBig: 3800 }, { id: 1008, name: 'Luyện Cốt Đơn', count: 2, iconBig: 2261 }] },
]);

// Năng động chests (play.kyucvlcm.click 30/100/500/700)
const ACTIVE_CHESTS = Object.freeze([
  { score: 30,  items: [{ id: 900001, name: 'Kim Sang Dược', count: 10, iconBig: 4036 }] },
  { score: 100, items: [{ id: 9318, name: 'Đĩnh Sắt', count: 1, iconBig: 5398 }] },
  { score: 500, items: [{ id: 2082, name: 'Chân Khí Đơn-Sử Thi', count: 2, iconBig: 8481 }] },
  { score: 700, items: [{ id: 3400, name: 'Thông Cam', count: 1, iconBig: 4338 }] },
]);

// Mỗi ngày tích lũy (play.kyucvlcm.click exact 5 milestones: 1, 3, 7, 14, 24 ngày)
const DAILY_SIGN_MILESTONES = Object.freeze([
  { day: 1,  items: [{ id: 9298, name: 'Nguyên liệu cao cấp', count: 1, iconBig: 5477 }, { id: 1229, name: 'Bích Linh Đơn', count: 1, iconBig: 4753 }, { id: 1222, name: 'Bồ Đề Đơn', count: 1, iconBig: 4409 }] },
  { day: 3,  items: [{ id: 9298, name: 'Nguyên liệu cao cấp', count: 3, iconBig: 5477 }, { id: 1220, name: 'Luyện Cốt Đơn (thần)', count: 1, iconBig: 4268 }, { id: 9113, name: 'Bồ Đề Đơn thần kỳ', count: 1, iconBig: 4202 }] },
  { day: 7,  items: [{ id: 9298, name: 'Nguyên liệu cao cấp', count: 7, iconBig: 5477 }, { id: 9393, name: 'Long Thú Cân (Thần)', count: 2, iconBig: 5693 }, { id: 1215, name: 'Chân Long Đồng Nhân', count: 7, iconBig: 3951 }] },
  { day: 14, items: [{ id: 9298, name: 'Nguyên liệu cao cấp', count: 14, iconBig: 5477 }, { id: 707440, name: 'Túi Đá Quý-Loại 5', count: 3, iconBig: 4534 }, { id: 2042, name: 'Bí Kíp Giáng Long', count: 14, iconBig: 5610 }, { id: 1231, name: 'Hỗn Nguyên Đơn', count: 14, iconBig: 4848 }] },
  { day: 24, items: [{ id: 9298, name: 'Nguyên liệu cao cấp', count: 24, iconBig: 5477 }, { id: 3015, name: 'Thông Vàng-Đầy Sao', count: 1, iconBig: 4338 }, { id: 1216, name: 'Kinh Nghiệm Đơn x5', count: 1, iconBig: 4036 }, { id: 2042, name: 'Bí Kíp Giáng Long', count: 24, iconBig: 5610 }, { id: 9143, name: 'Võ Công Đơn', count: 1, iconBig: 5184 }, { id: 1231, name: 'Hỗn Nguyên Đơn', count: 24, iconBig: 4848 }, { id: 707766, name: 'Túi Đá Quý Loại 6', count: 1, iconBig: 3920 }] },
]);

// Bí kíp mới — Thuộc tính ẩn
const HIDDEN_SETS = Object.freeze([
  { id: 'thancung', name: 'Thần Cung',       topId: 9227, botId: 9228, need: 1000, icon: '/cdn/res/data/ico_jpg/icon_3758.jpg', desc: '1.288 điểm tiềm năng' },
  { id: 'dandien',  name: 'Đan Điền',        topId: 9260, botId: 9261, need: 1000, icon: '/cdn/res/data/ico_jpg/icon_4454.jpg', desc: '588 điểm tiềm năng · Công +1.500 · Phòng +750' },
  { id: 'batquai',  name: 'Bát Quái',        topId: 9370, botId: 9371, need: 1000, icon: '/cdn/res/data/ico_jpg/icon_5620.jpg', desc: '1.000 điểm tiềm năng' },
  { id: 'docco',    name: 'Độc Cô Cửu Kiếm', topId: 9494, botId: 9495, need: 1000, icon: '/cdn/res/data/ico_jpg/icon_6145.jpg', desc: '+999 tất cả thuộc tính' },
]);

// Hồn Hoàn — 4 Hồn Vực
const HON_VUC_SKILLS = Object.freeze([
  { id: 80003197, lv: 10,  label: 'Tấn công +80',   icon: '/cdn/res/data/ico_jpg/icon_2378.jpg' },
  { id: 80003198, lv: 40,  label: 'Phòng thủ +60',  icon: '/cdn/res/data/ico_jpg/icon_2390.jpg' },
  { id: 80003199, lv: 70,  label: 'Bạo kích +50',   icon: '/cdn/res/data/ico_jpg/icon_2396.jpg' },
  { id: 80003200, lv: 100, label: 'Sinh lực +1000', icon: '/cdn/res/data/ico_jpg/icon_2372.jpg' },
]);
const HON_COT_UNLOCK_LV = Object.freeze([30, 60, 90, 100, 0, 0]);

// Thiên Phú — 7 elements
const TP_HE_ORDER = Object.freeze([1, 2, 5, 3, 4, 7, 6]);
const TP_HE_META = Object.freeze({
  1: { name: 'Tấn công',  short: 'Công', icon: '/cdn/res/data/ico_jpg/icon_2378.jpg', perTier: '+20 Công' },
  2: { name: 'Phòng thủ', short: 'Thủ',  icon: '/cdn/res/data/ico_jpg/icon_2390.jpg', perTier: '+15 Thủ' },
  3: { name: 'Bạo kích',  short: 'Bạo',  icon: '/cdn/res/data/ico_jpg/icon_2396.jpg', perTier: '+10 Bạo' },
  4: { name: 'Né tránh',  short: 'Né',   icon: '/cdn/res/data/ico_jpg/icon_2384.jpg', perTier: '+10 Né' },
  5: { name: 'Sinh lực',  short: 'HP',   icon: '/cdn/res/data/ico_jpg/icon_2372.jpg', perTier: '+200 HP' },
  6: { name: 'Thể lực',   short: 'TL',   icon: '/cdn/res/data/ico_jpg/icon_2402.jpg', perTier: '+30 TL' },
  7: { name: 'Nội lực',   short: 'MP',   icon: '/cdn/res/data/ico_jpg/icon_3941.jpg', perTier: '+30 MP' },
});

// Vạn Bảo Các — 5 orb groups
const VAN_BAO_GROUPS = Object.freeze([
  { id: 0, label: 'Viên 1-2', mult: 2,  payout: 200,  gems: [1, 2], icon: '/cdn/res/data/ico_jpg/icon_2378.jpg' },
  { id: 1, label: 'Viên 3-4', mult: 2,  payout: 200,  gems: [3, 4], icon: '/cdn/res/data/ico_jpg/icon_2390.jpg' },
  { id: 2, label: 'Viên 5',   mult: 5,  payout: 500,  gems: [5],    icon: '/cdn/res/data/ico_jpg/icon_2396.jpg' },
  { id: 3, label: 'Viên 6',   mult: 5,  payout: 500,  gems: [6],    icon: '/cdn/res/data/ico_jpg/icon_2384.jpg' },
  { id: 4, label: 'Viên 7',   mult: 10, payout: 1000, gems: [7],    icon: '/cdn/res/data/ico_jpg/icon_2372.jpg' },
]);

// Thu mua đồ Thần
const BUYBACK_PRICE = 200000;
const BUYBACK_IDS = new Set([119201, 119101, 113701, 113801]);
const BUYBACK_RE = /Hiên Viên|Đồ Thần|Truyền Thuyết - Thần/i;
const BUYBACK_REFS = Object.freeze([
  { id: 119201, name: 'Hổ Dực',                         icon: '/cdn/res/data/ico_jpg/icon_5308.jpg' },
  { id: 119101, name: 'Long Ngâm',                      icon: '/cdn/res/data/ico_jpg/icon_6158.jpg' },
  { id: 113701, name: 'Truyền Thuyết - Thần Long Phù',  icon: '/cdn/res/data/ico_jpg/icon_11338.jpg' },
  { id: 0,      name: 'Đồ Thần Hiên Viên (Môn phái)',   icon: '/cdn/res/data/ico_jpg/icon_2907.jpg' },
]);

function monthKey(ts = Date.now()) { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth() + 1}`; }
function dayKey(ts = Date.now()) { return new Date(ts + 7 * 3600000).toISOString().slice(0, 10); }
function popcount(mask) { let n = 0; for (let i = 1; i <= 31; i++) if (mask & (1 << i)) n++; return n; }

function createKyNgo({ roles, sessions, owners, world, send, gameplay, v2, save, flush, rewardFn }) {
  const { sendCompressedJson } = require('./enhancements.cjs');
  const itemBuffs = require('../gameplay/item-buffs.cjs');
  const appearance = require('../gameplay/appearance.cjs');
  const itemDefs = require('../gameplay/inventory.cjs').itemDefinitions;
  const defsById = new Map(itemDefs.map((d) => [d.id, d]));
  const defsByName = new Map(itemDefs.map((d) => [String(d.name || '').trim().toLowerCase(), d]));

  function bagCount(r, id) {
    return (r.inventory?.slots || []).filter((it) => (it.slot || 0) >= 100 && it.id === id)
      .reduce((n, it) => n + (it.count || 0), 0);
  }
  function bagSpend(r, id, n) {
    if (bagCount(r, id) < n) return false;
    let left = n;
    for (const it of r.inventory?.slots || []) {
      if ((it.slot || 0) >= 100 && it.id === id && left > 0) {
        const take = Math.min(left, it.count || 0);
        it.count -= take;
        left -= take;
      }
    }
    if (r.inventory) r.inventory.slots = r.inventory.slots.filter((it) => it.count > 0);
    return left === 0;
  }
  function resolveItemId(it) {
    if (it.id && defsById.has(it.id)) return it.id;
    return defsByName.get(String(it.name || '').trim().toLowerCase())?.id || null;
  }
  function isBuybackEligible(d) {
    if (!d) return false;
    if (BUYBACK_IDS.has(d.id)) return true;
    return d.kind === 2 && BUYBACK_RE.test(String(d.name || ''));
  }

  function pushLive(role, withLook = false) {
    const ws = owners.get(role.id);
    if (!ws || ws.readyState !== 1) return;
    try {
      gameplay.inventory.wallet(ws);
      gameplay.inventory.snapshot(ws);
      gameplay.self(ws);
      gameplay.sheet(ws);
      if (ws.ready) gameplay.state(ws);
      if (withLook && send && world && ws.entity) {
        for (const peer of world.observers(ws.entity)) {
          send(peer, 116, (w) => { w.u32(role.id); appearance.write(w, role); });
        }
      }
    } catch {}
  }

  async function resolveRole(req, body) {
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const token = body?.token || bearer;
    const url = new URL(req.url, 'http://localhost');
    const qToken = url.searchParams.get('token');
    const account = await sessions.get(token || qToken);
    if (!account) return { error: 'Phiên đăng nhập đã hết hạn, vui lòng tải lại game.', status: 401 };
    const reqRoleId = Number(body?.roleId || url.searchParams.get('roleId') || 0);
    const mine = roles().filter((r) => r.account === account && !r.deletedAt);
    const role = (reqRoleId ? mine.find((r) => r.id === reqRoleId) : null) || mine.find((r) => owners.has(r.id)) || mine[0];
    if (!role) return { error: 'Không tìm thấy nhân vật đang chơi.', status: 404 };
    gameplay.init(role);
    return { account, role };
  }

  function ensureKyNgoState(r) {
    const dk = dayKey();
    const mk = monthKey();
    r.kyngo ||= {
      bankGold: 0, bankLocked: 0,
      ttBought: {}, onlineClaimed: {}, loginClaimed: {}, activeClaimed: {},
      signClaimed: {}, monthSignClaimed: {}, activeScore: 0, activeDay: '',
      weaponSkin: 0, hiddenSets: {}, honCotInlaid: {},
      dct: { day: dk, matches: 0, points: 0, claimed: {}, battle: null },
    };
    const k = r.kyngo;
    k.ttBought ||= {}; k.onlineClaimed ||= {}; k.loginClaimed ||= {};
    k.activeClaimed ||= {}; k.signClaimed ||= {}; k.monthSignClaimed ||= {};
    k.hiddenSets ||= {}; k.honCotInlaid ||= {};
    k.dct ||= { day: dk, matches: 0, points: 0, claimed: {}, battle: null };
    k.dct.claimed ||= {};
    if (k.dct.day !== dk) { k.dct.day = dk; k.dct.matches = 0; k.dct.battle = null; }
    if (k.activeDay !== dk) { k.activeDay = dk; k.activeScore = Math.max(k.activeScore || 0, 30); k.onlineClaimed = {}; k.activeClaimed = {}; }

    r.welfare ||= { sign: { month: '', mask: 0, claimed: {} }, online: { day: '', seconds: 0, tiers: {}, loginDate: '', loginTotal: 1, logins: {} }, codes: {} };
    if (r.welfare.sign.month !== mk) { r.welfare.sign.month = mk; r.welfare.sign.mask = 0; r.welfare.sign.claimed = {}; k.signClaimed = {}; k.monthSignClaimed = {}; }

    r.honhoan ||= { lv: 0, broken: [], skill: 0, cells: {} };
    if (!Array.isArray(r.honhoan.broken)) r.honhoan.broken = [];
    r.honhoan.cells ||= {};

    r.luclong ||= { long: false, dieu: false };

    r.thienphu ||= { talents: [], inlay: [], free: { doan: 1, moi: 1, day: dk }, curHe: 1, pending: null };
    if (!Array.isArray(r.thienphu.talents)) r.thienphu.talents = [];
    if (!Array.isArray(r.thienphu.inlay)) r.thienphu.inlay = [];
    r.thienphu.free ||= { doan: 1, moi: 1, day: dk };
    if (r.thienphu.free.day !== dk) { r.thienphu.free.day = dk; r.thienphu.free.doan = 1; r.thienphu.free.moi = 1; }
    if (!r.thienphu.curHe) r.thienphu.curHe = 1;

    r.vanbao ||= { picks: [], lastResult: null };
    if (!Array.isArray(r.vanbao.picks)) r.vanbao.picks = [];

    return k;
  }

  function codeRedeemed(r, code) {
    const up = code.toUpperCase();
    if (r.welfare?.codes?.[up]) return true;
    return roles().some((x) => x.account && x.account === r.account && x.welfare?.codes?.[up]);
  }

  function buildState(r) {
    const k = ensureKyNgoState(r);
    const signDays = popcount(r.welfare.sign.mask >>> 0);
    const today = new Date().getDate();
    const checkedToday = !!(r.welfare.sign.mask & (1 << today));
    const onlineMinutes = Math.floor((r.welfare.online.seconds || 0) / 60);
    const loginTotal = Math.max(1, r.welfare.online.loginTotal || 1);
    const cum = gameplay.cumulative.getState(r);
    const kb = itemBuffs.kyngoBonuses(r);
    const hh = r.honhoan;
    const hhAtGate = hh.lv > 0 && hh.lv % 10 === 0 && !hh.broken.includes(hh.lv);
    const bagWeapons60 = (r.inventory?.slots || [])
      .filter((it) => (it.slot || 0) >= 100)
      .map((it) => { const d = defsById.get(it.id); return d && d.kind === 2 && d.position === 1 && (d.limitGrade || 0) >= 60 && d.party && d.party !== r.party ? { slot: it.slot, id: it.id, name: d.name, level: d.limitGrade || 0, party: d.party } : null; })
      .filter(Boolean);
    const buybackBag = (r.inventory?.slots || [])
      .filter((it) => (it.slot || 0) >= 100)
      .map((it) => { const d = defsById.get(it.id); return isBuybackEligible(d) ? { slot: it.slot, id: it.id, name: d.name, count: it.count || 1 } : null; })
      .filter(Boolean);
    const vanbaoTotalBet = r.vanbao.picks.reduce((s, p) => s + (p.lenh || 0), 0);

    return {
      ok: true,
      role: { id: r.id, name: r.name, level: r.level || 1, party: r.party || 1, partyName: SECT_NAMES[r.party || 1] || 'Thiếu Lâm', sex: r.sex || 0 },
      bonuses: kb,
      wallet: {
        gold: r.wallet?.gold || 0,
        locked: r.wallet?.locked || 0,
        bankGold: k.bankGold || 0,
        bankLocked: k.bankLocked || 0,
        copper: r.copper || 0,
      },
      exchange: EXCHANGE_ITEMS.map((ex) => ({ ...ex, owned: bagCount(r, ex.id) })),
      tientrang: {
        tabs: TT_CATALOG.tabs.map((t) => ({
          id: t.id, name: t.name, count: t.count,
          items: t.items.map((it) => ({
            ...it,
            bought: k.ttBought[it.rowId] || 0,
            remaining: it.maxLimit > 0 ? Math.max(0, it.maxLimit - (k.ttBought[it.rowId] || 0)) : -1,
          })),
        })),
      },
      ngoaihinh: {
        mountCount: r.mounts?.list?.length || 0,
        mountSkin: r.mounts?.rideSkin || 0,
        weaponSkin: k.weaponSkin || 0,
      },
      dct: {
        matches: k.dct.matches || 0,
        maxMatches: 3,
        points: k.dct.points || 0,
        battle: k.dct.battle || null,
        milestones: DCT_MILESTONES.map((m) => ({
          ...m,
          claimed: !!k.dct.claimed[m.score],
          ready: (k.dct.points || 0) >= m.score && !k.dct.claimed[m.score],
        })),
      },
      gifts: {
        codes: GIFT_PREVIEW.map((g) => ({ ...g, redeemed: codeRedeemed(r, g.code) })),
        onlineMinutes,
        onlineSeconds: r.welfare.online.seconds || 0,
        onlineTiers: ONLINE_TIERS.map((t) => ({ ...t, claimed: !!k.onlineClaimed[t.minutes], ready: onlineMinutes >= t.minutes })),
        loginTotal,
        loginTiers: LOGIN_TIERS.map((t) => ({ ...t, claimed: !!k.loginClaimed[t.day], ready: loginTotal >= t.day })),
        activeScore: k.activeScore || 0,
        activeChests: ACTIVE_CHESTS.map((t) => ({ ...t, claimed: !!k.activeClaimed[t.score], ready: (k.activeScore || 0) >= t.score })),
      },
      cumulative: {
        signMonth: new Date().getMonth() + 1,
        signDay: today,
        signDays,
        checkedToday,
        monthMilestones: MONTH_SIGN_MILESTONES.map((m) => ({
          day: m.day,
          claimed: !!k.monthSignClaimed[m.day],
          ready: signDays >= m.day && !k.monthSignClaimed[m.day],
          items: m.items,
        })),
        signMilestones: DAILY_SIGN_MILESTONES.map((m) => ({
          day: m.day,
          claimed: !!k.signClaimed[m.day],
          ready: signDays >= m.day && !k.signClaimed[m.day],
          items: m.items.map((it) => ({ ...it, iconUrl: `/cdn/res/data/ico_big/ico${it.iconBig}.png` })),
        })),
        ...cum,
      },
      bikip: {
        fragments: bagCount(r, 910076),
        sets: HIDDEN_SETS.map((s) => ({
          ...s,
          topHave: bagCount(r, s.topId),
          botHave: bagCount(r, s.botId),
          active: !!k.hiddenSets[s.id],
        })),
      },
      doiphai: {
        current: r.party || 1,
        buaCount: bagCount(r, 910065) + bagCount(r, 740860),
        ironCount: bagCount(r, 40826),
        wornSectGear: (r.inventory?.slots || []).some((it) => (it.slot || 0) < 100 && (defsById.get(it.id)?.party || 0) > 0),
        bagWeapons60,
      },
      honhoan: {
        lv: hh.lv | 0,
        atGate: hhAtGate,
        skill: hh.skill | 0,
        materials: {
          upgrade: bagCount(r, 910066),
          break: bagCount(r, 910067),
          guard: bagCount(r, 910068),
          unlock: bagCount(r, 910069),
          medal: bagCount(r, 910070),
        },
        skills: HON_VUC_SKILLS.map((s) => ({ ...s, unlocked: (hh.lv | 0) >= s.lv, active: (hh.skill | 0) === s.id })),
        cells: [1, 2, 3, 4, 5, 6].map((pos) => {
          const reqLv = HON_COT_UNLOCK_LV[pos - 1];
          const open = pos <= 4 ? (hh.lv | 0) >= reqLv : !!hh.cells[pos];
          return { pos, reqLv, open, inlaid: !!k.honCotInlaid[pos] };
        }),
      },
      luclong: {
        seals: bagCount(r, 910071),
        long: !!r.luclong.long,
        dieu: !!r.luclong.dieu,
      },
      thienphu: {
        curHe: r.thienphu.curHe || 1,
        heOrder: TP_HE_ORDER,
        heMeta: TP_HE_META,
        doanFree: r.thienphu.free.doan | 0,
        moiFree: r.thienphu.free.moi | 0,
        pending: r.thienphu.pending || null,
        talents: r.thienphu.talents || [],
        inlay: r.thienphu.inlay || [],
      },
      vanbao: {
        tokens: bagCount(r, 732267),
        totalBet: vanbaoTotalBet,
        maxBet: 10,
        groups: VAN_BAO_GROUPS.map((g) => ({
          ...g,
          myBet: r.vanbao.picks.filter((p) => p.group === g.id).reduce((s, p) => s + (p.lenh || 0), 0),
        })),
        lastResult: r.vanbao.lastResult || null,
      },
      thucuoi: {
        mats: { longThuCan: bagCount(r, 9393) + bagCount(r, 1227), longLanDon: bagCount(r, 1223) },
        list: (r.mounts?.list || []).map((m) => ({
          id: m.id,
          name: m.name || `Thú cưỡi #${m.horseId || m.id}`,
          level: m.level || 1,
          grade: m.grade || 1,
          aptitude: m.aptitude || 0,
          legendTier: m.legendTier || 0,
        })),
      },
      thumua: {
        price: BUYBACK_PRICE,
        refs: BUYBACK_REFS,
        eligible: buybackBag,
      },
    };
  }

  async function readJson(req) {
    let raw = '';
    for await (const c of req) {
      raw += c;
      if (raw.length > 65536) return null;
    }
    try { return raw ? JSON.parse(raw) : {}; } catch { return null; }
  }

  function convertSkills(r, from, to) {
    const src = PARTY_SKILLS.get(from) || [];
    const dst = PARTY_SKILLS.get(to) || [];
    if (!r.known) return;
    for (let i = 0; i < src.length; i++) {
      const owned = r.known[src[i].id];
      if (!owned) continue;
      delete r.known[src[i].id];
      if (dst[i]) r.known[dst[i].id] = { level: owned.level, slot: owned.slot };
    }
  }

  async function handle(req, res, p, ip) {
    if (!p.startsWith('/api/kyngo/')) return false;

    if (p === '/api/kyngo/state' && req.method === 'GET') {
      const ctx = await resolveRole(req, {});
      if (ctx.error) { sendCompressedJson(req, res, { ok: false, error: ctx.error }, ctx.status); return true; }
      sendCompressedJson(req, res, buildState(ctx.role));
      return true;
    }

    if (req.method !== 'POST') {
      sendCompressedJson(req, res, { ok: false, error: 'method' }, 405);
      return true;
    }
    const b = await readJson(req);
    if (!b) { sendCompressedJson(req, res, { ok: false, error: 'json' }, 400); return true; }
    const ctx = await resolveRole(req, b);
    if (ctx.error) { sendCompressedJson(req, res, { ok: false, error: ctx.error }, ctx.status); return true; }
    const { account, role } = ctx;
    const k = ensureKyNgoState(role);
    const ws = owners.get(role.id);
    const fail = (error, status = 400) => { sendCompressedJson(req, res, { ok: false, error }, status); return true; };

    // 1a. Tiền Trang Chi Mộng: buy item from 154-item catalog (Vé Vàng first -> Vàng)
    if (p === '/api/kyngo/tientrang/buy') {
      const rowId = Number(b.rowId);
      const count = Math.floor(Number(b.count) || 1);
      const row = TT_ITEMS_BY_ROW.get(rowId);
      if (!row || count < 1 || count > 999) return fail('Vật phẩm hoặc số lượng không hợp lệ.');
      const already = k.ttBought[rowId] || 0;
      if (row.maxLimit > 0 && already + count > row.maxLimit) return fail(`Vật phẩm này giới hạn tối đa ${row.maxLimit} cái/nhân vật.`);
      const totalCost = row.price * count;
      const locked = role.wallet?.locked || 0;
      const gold = role.wallet?.gold || 0;
      const useLocked = Math.min(locked, totalCost);
      const useGold = totalCost - useLocked;
      if (useGold > gold) return fail(`Không đủ Vàng/Vé Vàng (cần ${totalCost.toLocaleString('vi-VN')}).`);
      const staged = JSON.parse(JSON.stringify(role));
      if (!gameplay.inventory.grant(staged, row.itemId, count)) return fail('Túi đồ đã đầy, hãy dọn bớt chỗ trống.');
      role.inventory = staged.inventory;
      role.wallet.locked = locked - useLocked;
      role.wallet.gold = gold - useGold;
      k.ttBought[rowId] = already + count;
      if (ws) gameplay.cumulative.recordSpend(ws, totalCost);
      else { const c = gameplay.cumulative.init(role); c.spentDay += totalCost; c.spentWeek += totalCost; }
      await v2.ledger.record({ roleId: role.id, currency: useLocked >= totalCost ? 'locked' : 'gold', delta: -totalCost, balanceBefore: locked + gold, balanceAfter: role.wallet.locked + role.wallet.gold, reason: `tientrang_buy:${row.rowId}:${row.name}x${count}` });
      v2.audit.log('tientrang_buy', account, { roleId: role.id, rowId, name: row.name, count, cost: totalCost }, ip);
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Mua thành công ${count} × ${row.name}.` });
      return true;
    }

    // 1b. Đổi nguyên liệu bằng Vàng khóa (42.96.16.138 10 items)
    if (p === '/api/kyngo/exchange') {
      const id = Number(b.id);
      const count = Math.floor(Number(b.count) || 1);
      const item = EXCHANGE_ITEMS.find((x) => x.id === id);
      if (!item || count < 1 || count > 999) return fail('Nguyên liệu hoặc số lượng không hợp lệ.');
      const cost = item.price * count;
      const before = role.wallet?.locked || 0;
      if (before < cost) return fail(`Không đủ Vàng khóa (cần ${cost.toLocaleString('vi-VN')}, hiện có ${before.toLocaleString('vi-VN')}).`);
      const staged = JSON.parse(JSON.stringify(role));
      if (!gameplay.inventory.grant(staged, item.id, count)) return fail('Túi đồ đã đầy, hãy dọn bớt chỗ trống.');
      role.inventory = staged.inventory;
      role.wallet.locked = before - cost;
      await v2.ledger.record({ roleId: role.id, currency: 'locked', delta: -cost, balanceBefore: before, balanceAfter: role.wallet.locked, reason: `kyngo_exchange:${item.id}x${count}` });
      v2.audit.log('kyngo_exchange', account, { roleId: role.id, itemId: item.id, count, cost }, ip);
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đổi thành công ${count} × ${item.name} (-${cost.toLocaleString('vi-VN')} Vàng khóa).` });
      return true;
    }

    // 1c. Ngân Khố (Gửi / Rút Vàng & Vàng khóa)
    if (p === '/api/kyngo/bank') {
      const action = b.action;
      const cur = b.currency === 'locked' ? 'locked' : 'gold';
      const amount = Math.floor(Number(b.amount) || 0);
      const bankKey = cur === 'locked' ? 'bankLocked' : 'bankGold';
      if (amount <= 0 || !Number.isSafeInteger(amount)) return fail('Số lượng không hợp lệ.');
      if (action === 'deposit') {
        if ((role.wallet[cur] || 0) < amount) return fail('Số dư trong túi không đủ.');
        role.wallet[cur] -= amount;
        k[bankKey] = (k[bankKey] || 0) + amount;
      } else if (action === 'withdraw') {
        if ((k[bankKey] || 0) < amount) return fail('Số dư trong ngân khố không đủ.');
        k[bankKey] -= amount;
        role.wallet[cur] = (role.wallet[cur] || 0) + amount;
      } else return fail('Thao tác không hợp lệ.');
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `${action === 'deposit' ? 'Gửi' : 'Rút'} ${amount.toLocaleString('vi-VN')} ${cur === 'locked' ? 'Vàng khóa' : 'Vàng'} thành công.` });
      return true;
    }

    // 2. Ngoại hình
    if (p === '/api/kyngo/ngoaihinh') {
      const kind = b.kind;
      if (kind === 'mount') {
        if (!role.mounts?.list?.length) return fail('Cần có Thú cưỡi trong chuồng để đổi dáng cưỡi.');
        const next = role.mounts.rideSkin === 12662 ? 0 : 12662;
        role.mounts.rideSkin = next;
        role.mounts.fightSkin = next;
        save(); await flush(); pushLive(role, true);
        sendCompressedJson(req, res, { ...buildState(role), message: next ? 'Đã khoác ngoại hình Long Lân (Truyền Thuyết)!' : 'Đã gỡ ngoại hình Long Lân.' });
        return true;
      }
      if (kind === 'weapon') {
        const val = Number(b.value) || 0;
        if (![0, 102601, 102602].includes(val)) return fail('Ngoại hình Thần Binh không hợp lệ.');
        k.weaponSkin = val;
        save(); await flush(); pushLive(role, true);
        const label = val === 102602 ? 'Chu Tiên Liêm' : val === 102601 ? 'Cuồng Long Trảo' : 'Vũ khí gốc';
        sendCompressedJson(req, res, { ...buildState(role), message: `Đã chuyển ngoại hình Thần Binh sang: ${label}.` });
        return true;
      }
      return fail('Loại ngoại hình không hợp lệ.');
    }

    // 3. Đoạn Chiến Thương (Cổ Lôi)
    if (p === '/api/kyngo/dct/join') {
      const side = b.side === 'red' ? 'red' : 'blue';
      if (k.dct.battle) return fail('Bạn đang trong trận đấu Cổ Lôi.');
      if ((k.dct.matches || 0) >= 3) return fail('Hôm nay bạn đã hoàn thành đủ 3/3 trận Cổ Lôi.');
      const enemySide = side === 'red' ? 'Phe Xanh' : 'Phe Đỏ';
      k.dct.battle = { side, enemyName: `Cao thủ ${enemySide}`, playerHp: 1000, playerMax: 1000, enemyHp: 1000, enemyMax: 1000, turn: 1, buffTurns: 0, log: [`Bạn gia nhập ${side === 'red' ? 'Phe Đỏ' : 'Phe Xanh'} đối đầu ${enemySide}!`] };
      save(); await flush();
      sendCompressedJson(req, res, { ...buildState(role), message: 'Bắt đầu trận đấu Cổ Lôi!' });
      return true;
    }
    if (p === '/api/kyngo/dct/action') {
      const bt = k.dct.battle;
      if (!bt) return fail('Chưa có trận đấu đang diễn ra.');
      const move = String(b.move || 'attack');
      let pDmg = 0, eDmg = 130 + Math.floor(Math.random() * 90), line = '';
      if (move === 'attack') {
        pDmg = Math.round((180 + Math.floor(Math.random() * 80)) * (bt.buffTurns > 0 ? 1.35 : 1));
        bt.enemyHp = Math.max(0, bt.enemyHp - pDmg);
        line = `Lượt ${bt.turn}: Bạn Xuất kích gây ${pDmg} sát thương.`;
      } else if (move === 'defend') {
        eDmg = Math.round(eDmg * 0.4);
        pDmg = 90 + Math.floor(Math.random() * 40);
        bt.enemyHp = Math.max(0, bt.enemyHp - pDmg);
        line = `Lượt ${bt.turn}: Bạn Thủ thế, phản đòn ${pDmg} sát thương.`;
      } else {
        const heal = 220;
        bt.playerHp = Math.min(bt.playerMax, bt.playerHp + heal);
        bt.buffTurns = 3;
        line = `Lượt ${bt.turn}: Bạn Trợ uy hồi +${heal} HP và tăng 35% công (3 đòn).`;
      }
      if (bt.buffTurns > 0 && move !== 'cheer') bt.buffTurns--;
      let msg = line;
      if (bt.enemyHp <= 0) {
        k.dct.matches = (k.dct.matches || 0) + 1;
        k.dct.points = (k.dct.points || 0) + 100;
        k.dct.battle = null;
        msg = 'Chiến thắng Cổ Lôi! (+100 điểm)';
      } else {
        bt.playerHp = Math.max(0, bt.playerHp - eDmg);
        bt.log.push(`${line} Địch phản kích -${eDmg} HP.`);
        if (bt.log.length > 8) bt.log = bt.log.slice(-8);
        bt.turn++;
        if (bt.playerHp <= 0) {
          k.dct.matches = (k.dct.matches || 0) + 1;
          k.dct.points = (k.dct.points || 0) + 35;
          k.dct.battle = null;
          msg = 'Thất bại tại Cổ Lôi (+35 điểm an ủi).';
        }
      }
      save(); await flush();
      sendCompressedJson(req, res, { ...buildState(role), message: msg });
      return true;
    }
    if (p === '/api/kyngo/dct/claim') {
      const score = Number(b.score);
      const ms = DCT_MILESTONES.find((m) => m.score === score);
      if (!ms) return fail('Mốc điểm không hợp lệ.');
      if (k.dct.claimed[score]) return fail('Bạn đã nhận mốc này rồi.');
      if ((k.dct.points || 0) < score) return fail(`Cần ${score} điểm (hiện ${k.dct.points || 0}).`);
      const staged = JSON.parse(JSON.stringify(role));
      if (!gameplay.inventory.grant(staged, ms.itemId, ms.count)) return fail('Túi đồ đã đầy.');
      role.inventory = staged.inventory;
      k.dct.claimed[score] = Date.now();
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Nhận ${ms.name} × ${ms.count} thành công!` });
      return true;
    }

    // 4. Điểm danh & Tích Lũy Nhận Quà
    if (p === '/api/kyngo/cumulative/sign-check') {
      const today = new Date().getDate(), bit = 1 << today;
      if (role.welfare.sign.mask & bit) {
        sendCompressedJson(req, res, { ...buildState(role), message: 'Hôm nay bạn đã điểm danh rồi.' });
        return true;
      }
      const staged = JSON.parse(JSON.stringify(role));
      if (!gameplay.inventory.grant(staged, 900001, 5) || !gameplay.inventory.grant(staged, 900002, 5)) return fail('Túi đồ đã đầy.');
      role.inventory = staged.inventory;
      role.welfare.sign.mask = (role.welfare.sign.mask | bit) >>> 0;
      k.activeScore = Math.min(700, (k.activeScore || 0) + 30);
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: 'Điểm danh thành công! (+5 Kim Sang Dược, +5 Nội Lực Đan, +30 Năng động)' });
      return true;
    }
    if (p === '/api/kyngo/diemdanh/claim') {
      const day = Number(b.day);
      const ms = MONTH_SIGN_MILESTONES.find((m) => m.day === day);
      if (!ms) return fail('Mốc điểm danh tháng không hợp lệ.');
      if (k.monthSignClaimed[day]) return fail('Mốc này đã nhận rồi.');
      const have = popcount(role.welfare.sign.mask >>> 0);
      if (have < day) return fail(`Cần điểm danh ${day} ngày (hiện ${have} ngày).`);
      const staged = JSON.parse(JSON.stringify(role));
      for (const it of ms.items) {
        if (!gameplay.inventory.grant(staged, it.id, it.count)) return fail('Túi đồ đã đầy.');
      }
      role.inventory = staged.inventory;
      k.monthSignClaimed[day] = Date.now();
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Nhận quà điểm danh ${day} ngày thành công!` });
      return true;
    }
    if (p === '/api/kyngo/cumulative/sign-claim') {
      const day = Number(b.day);
      const ms = DAILY_SIGN_MILESTONES.find((m) => m.day === day);
      if (!ms) return fail('Mốc tích lũy không hợp lệ.');
      if (k.signClaimed[day]) return fail('Mốc này đã nhận rồi.');
      const have = popcount(role.welfare.sign.mask >>> 0);
      if (have < day) return fail(`Cần tích lũy đủ ${day} ngày (hiện ${have} ngày).`);
      const staged = JSON.parse(JSON.stringify(role));
      for (const it of ms.items) {
        const iid = resolveItemId(it);
        if (!iid || !gameplay.inventory.grant(staged, iid, it.count)) return fail('Túi đồ đã đầy.');
      }
      role.inventory = staged.inventory;
      k.signClaimed[day] = Date.now();
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đã nhận quà Mỗi ngày tích lũy mốc ${day} ngày!` });
      return true;
    }
    if (p === '/api/kyngo/cumulative/claim') {
      const lineId = Number(b.lineId), order = Number(b.order);
      const result = gameplay.cumulative.claimTier(role, lineId, order);
      if (!result.ok) return fail(result.error);
      save(); await flush(); pushLive(role);
      if (ws?.ready) { gameplay.cumulative.sendNapAll(ws); gameplay.cumulative.sendTieuAll(ws); }
      sendCompressedJson(req, res, { ...buildState(role), message: `Nhận thưởng ${result.name} (mốc ${result.need.toLocaleString('vi-VN')}) thành công!` });
      return true;
    }

    // 5. Quà online / Giftcode / Đăng nhập / Năng động
    if (p === '/api/kyngo/gift/code') {
      const code = String(b.code || '').trim().toUpperCase();
      const def = GIFTCODES_DATA[code];
      if (!code || !def) return fail('Mã quà tặng không tồn tại hoặc đã hết hạn.');
      if (codeRedeemed(role, code)) return fail('Tài khoản của bạn đã nhận mã này rồi.');
      const staged = JSON.parse(JSON.stringify(role));
      for (const it of def.items || []) {
        if (!gameplay.inventory.grant(staged, it.id, it.count)) return fail('Túi đồ đã đầy, hãy dọn bớt rồi nhập lại.');
      }
      if (staged.inventory) role.inventory = staged.inventory;
      if (def.copper) role.copper = (role.copper || 0) + def.copper;
      if (def.gold) role.wallet.gold = (role.wallet.gold || 0) + def.gold;
      if (def.locked) role.wallet.locked = (role.wallet.locked || 0) + def.locked;
      if (def.exp && rewardFn) rewardFn(role, def.exp, 0);
      role.welfare.codes[code] = Date.now();
      if (def.gold) {
        if (ws) gameplay.cumulative.recordTopup(ws, def.gold);
        else { const c = gameplay.cumulative.init(role); c.topupDay += def.gold; c.topupWeek += def.gold; c.topupTotal += def.gold; }
      }
      v2.audit.log('giftcode_redeem', account, { roleId: role.id, code }, ip);
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Nhập mã "${code}" thành công!` });
      return true;
    }
    if (p === '/api/kyngo/gift/online') {
      const minutes = Number(b.minutes);
      const tier = ONLINE_TIERS.find((t) => t.minutes === minutes);
      if (!tier) return fail('Mốc online không hợp lệ.');
      if (k.onlineClaimed[minutes]) return fail('Đã nhận mốc này hôm nay.');
      const haveMin = Math.floor((role.welfare.online.seconds || 0) / 60);
      if (haveMin < minutes) return fail(`Cần online đủ ${minutes} phút (hiện ${haveMin} phút).`);
      const staged = JSON.parse(JSON.stringify(role));
      for (const it of tier.items) {
        const iid = resolveItemId(it);
        if (!iid || !gameplay.inventory.grant(staged, iid, it.count)) return fail('Túi đồ đã đầy.');
      }
      role.inventory = staged.inventory;
      k.onlineClaimed[minutes] = Date.now();
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đã nhận quà online ${minutes} phút!` });
      return true;
    }
    if (p === '/api/kyngo/gift/online-check') {
      const haveMin = Math.floor((role.welfare.online.seconds || 0) / 60);
      const ready = ONLINE_TIERS.filter((t) => !k.onlineClaimed[t.minutes] && haveMin >= t.minutes);
      if (!ready.length) {
        sendCompressedJson(req, res, { ...buildState(role), message: `Hiện online ${haveMin} phút — chưa có mốc mới để nhận.` });
        return true;
      }
      const staged = JSON.parse(JSON.stringify(role));
      let claimed = 0;
      for (const t of ready) {
        let ok = true;
        for (const it of t.items) {
          const iid = resolveItemId(it);
          if (!iid || !gameplay.inventory.grant(staged, iid, it.count)) { ok = false; break; }
        }
        if (ok) { k.onlineClaimed[t.minutes] = Date.now(); claimed++; }
      }
      role.inventory = staged.inventory;
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: claimed ? `Đã tự động nhận ${claimed} mốc quà online!` : 'Túi đồ đầy, không thể nhận thêm.' });
      return true;
    }
    if (p === '/api/kyngo/gift/login') {
      const day = Number(b.day);
      const tier = LOGIN_TIERS.find((t) => t.day === day);
      if (!tier) return fail('Mốc đăng nhập không hợp lệ.');
      if (k.loginClaimed[day]) return fail('Đã nhận mốc này rồi.');
      const total = Math.max(1, role.welfare.online.loginTotal || 1);
      if (total < day) return fail(`Cần đăng nhập ${day} ngày (hiện ${total} ngày).`);
      const staged = JSON.parse(JSON.stringify(role));
      for (const it of tier.items) {
        const iid = resolveItemId(it);
        if (!iid || !gameplay.inventory.grant(staged, iid, it.count)) return fail('Túi đồ đã đầy.');
      }
      role.inventory = staged.inventory;
      k.loginClaimed[day] = Date.now();
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đã nhận quà đăng nhập ${day} ngày!` });
      return true;
    }
    if (p === '/api/kyngo/gift/active') {
      const score = Number(b.score);
      const chest = ACTIVE_CHESTS.find((t) => t.score === score);
      if (!chest) return fail('Rương năng động không hợp lệ.');
      if (k.activeClaimed[score]) return fail('Đã nhận rương này hôm nay.');
      if ((k.activeScore || 0) < score) return fail(`Cần ${score} điểm năng động (hiện ${k.activeScore || 0}).`);
      const staged = JSON.parse(JSON.stringify(role));
      for (const it of chest.items) {
        const iid = resolveItemId(it);
        if (!iid || !gameplay.inventory.grant(staged, iid, it.count)) return fail('Túi đồ đã đầy.');
      }
      role.inventory = staged.inventory;
      k.activeClaimed[score] = Date.now();
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đã mở rương Năng động ${score} điểm!` });
      return true;
    }

    // 6. Bí kíp mới
    if (p === '/api/kyngo/bikip/exchange') {
      const target = Number(b.target);
      if (![58001, 58002].includes(target)) return fail('Bí kíp không hợp lệ.');
      if (bagCount(role, 910076) < 1) return fail('Cần 1 Mảnh Bí Kíp để đổi.');
      const staged = JSON.parse(JSON.stringify(role));
      if (!gameplay.inventory.grant(staged, target, 1)) return fail('Túi đồ đã đầy.');
      bagSpend(staged, 910076, 1);
      role.inventory = staged.inventory;
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đã đổi thành công ${target === 58001 ? 'Phá Huyết Cuồng Sát' : 'Ngưng Huyết Li Hồn'}!` });
      return true;
    }
    if (p === '/api/kyngo/bikip/activate') {
      const setId = String(b.setId || '');
      const set = HIDDEN_SETS.find((s) => s.id === setId);
      if (!set) return fail('Bộ bí kíp không hợp lệ.');
      if (k.hiddenSets[setId]) return fail('Bộ thuộc tính ẩn này đã kích hoạt.');
      if (bagCount(role, set.topId) < set.need || bagCount(role, set.botId) < set.need) {
        return fail(`Cần ${set.need} mảnh Thượng và ${set.need} mảnh Hạ.`);
      }
      bagSpend(role, set.topId, set.need);
      bagSpend(role, set.botId, set.need);
      k.hiddenSets[setId] = Date.now();
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Kích hoạt thuộc tính ẩn "${set.name}" thành công! (${set.desc})` });
      return true;
    }

    // 7. Đổi môn phái
    if (p === '/api/kyngo/doiphai/change') {
      const party = Number(b.party);
      if (![1, 2, 3, 4].includes(party)) return fail('Môn phái không hợp lệ.');
      if ((role.party | 0) === party) return fail('Bạn đang ở môn phái này rồi.');
      const wornSect = (role.inventory?.slots || []).some((it) => (it.slot || 0) < 100 && (defsById.get(it.id)?.party || 0) > 0);
      if (wornSect) return fail('Hãy tháo trang bị theo phái trước khi đổi.');
      const usedToken = bagSpend(role, 910065, 1) || bagSpend(role, 740860, 1);
      if (!usedToken) return fail('Cần 1 Bùa Đổi Môn Phái để đổi phái.');
      const from = role.party | 0;
      role.party = party;
      if (party === 3 || party === 4) role.sex = 1;
      role.body = SECT_BODY[party] || 152;
      convertSkills(role, from, party);
      v2.audit.log('doiphai_change', account, { roleId: role.id, from, to: party }, ip);
      save(); await flush(); pushLive(role, true);
      sendCompressedJson(req, res, { ...buildState(role), message: `Chúc mừng! Đã gia nhập ${SECT_NAMES[party]}!` });
      return true;
    }
    if (p === '/api/kyngo/doiphai/convert-weapon') {
      const slot = Number(b.slot);
      const targetParty = Number(b.targetParty) || role.party;
      const it = (role.inventory?.slots || []).find((x) => x.slot === slot && slot >= 100);
      const d = it ? defsById.get(it.id) : null;
      if (!it || !d || d.kind !== 2 || d.position !== 1 || (d.limitGrade || 0) < 60) return fail('Chọn vũ khí cấp 60+ trong túi đồ.');
      if (![1, 2, 3, 4].includes(targetParty) || d.party === targetParty) return fail('Môn phái đích không hợp lệ.');
      const match = itemDefs.find((x) => x.kind === 2 && x.position === 1 && x.party === targetParty && x.limitGrade === d.limitGrade && x.quality === d.quality)
        || itemDefs.find((x) => x.kind === 2 && x.position === 1 && x.party === targetParty && Math.abs((x.limitGrade || 0) - (d.limitGrade || 0)) <= 10);
      if (!match) return fail('Không tìm thấy vũ khí tương đương cho môn phái này.');
      if ((role.copper || 0) < 100000) return fail('Cần 100.000 đồng để chuyển vũ khí.');
      if (!bagSpend(role, 40826, 1)) return fail('Cần 1 Chuyển Chức Huyền Thiết.');
      role.copper -= 100000;
      it.id = match.id;
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đã chuyển thành ${match.name}!` });
      return true;
    }

    // 8. Hồn Hoàn
    if (p === '/api/kyngo/honhoan/action') {
      const hh = role.honhoan;
      const op = String(b.op || '');
      const atGate = hh.lv > 0 && hh.lv % 10 === 0 && !hh.broken.includes(hh.lv);
      if (op === 'up') {
        if (hh.lv >= 100) return fail('Hồn Hoàn đã đạt cấp tối đa 100.');
        if (atGate) return fail('Cần Đột phá mốc cấp 10 trước khi nâng tiếp.');
        if (!bagSpend(role, 910066, 1)) return fail('Không đủ Hồn Nguyên Đơn.');
        hh.lv += 1;
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: `Nâng cấp Hồn Hoàn lên cấp ${hh.lv}!` });
        return true;
      }
      if (op === 'break') {
        if (!atGate) return fail('Chưa tới mốc đột phá.');
        const guard = !!b.guard;
        if (guard && bagCount(role, 910068) < 1) return fail('Không đủ Linh Phách Hộ Thể.');
        if (!bagSpend(role, 910067, 1)) return fail('Không đủ Đột Phá Hồn Lực.');
        if (guard) bagSpend(role, 910068, 1);
        let msg;
        if (Math.random() < 0.6) {
          hh.broken.push(hh.lv);
          msg = `Đột phá Hồn Hoàn cấp ${hh.lv} thành công!`;
        } else if (guard) {
          msg = 'Đột phá thất bại, Linh Phách Hộ Thể đã bảo vệ cấp.';
        } else {
          const floor = Math.max(0, ...hh.broken);
          hh.lv = Math.max(floor, hh.lv - (1 + Math.floor(Math.random() * 5)));
          msg = `Đột phá thất bại, Hồn Hoàn giảm xuống cấp ${hh.lv}.`;
        }
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: msg });
        return true;
      }
      if (op === 'pick') {
        const skill = Number(b.skill) || 0;
        const meta = HON_VUC_SKILLS.find((s) => s.id === skill);
        if (skill !== 0 && (!meta || hh.lv < meta.lv)) return fail('Hồn Vực này chưa mở khóa.');
        hh.skill = skill;
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: meta ? `Đã kích hoạt Hồn Vực: ${meta.label}!` : 'Đã bỏ chọn Hồn Vực.' });
        return true;
      }
      if (op === 'unlock') {
        const pos = Number(b.pos);
        if (pos !== 5 && pos !== 6) return fail('Chỉ ô 5 và ô 6 mới cần mở bằng vật phẩm.');
        if (hh.cells[pos]) return fail('Ô Hồn Cốt này đã mở rồi.');
        if (!bagSpend(role, 910069, 1)) return fail('Cần 1 Hồn Cốt Khải Giới.');
        hh.cells[pos] = true;
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: `Đã mở khóa ô Hồn Cốt ${pos}!` });
        return true;
      }
      if (op === 'inlay') {
        const pos = Number(b.pos);
        if (pos < 1 || pos > 6) return fail('Ô không hợp lệ.');
        const open = pos <= 4 ? hh.lv >= HON_COT_UNLOCK_LV[pos - 1] : !!hh.cells[pos];
        if (!open) return fail('Ô Hồn Cốt này chưa mở khóa.');
        if (k.honCotInlaid[pos]) return fail('Ô này đã khảm Huân Chương rồi.');
        if (!bagSpend(role, 910070, 1)) return fail('Cần 1 Huân Chương Hồn Cốt.');
        k.honCotInlaid[pos] = true;
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: `Đã khảm Huân Chương vào ô Hồn Cốt ${pos} (+20 Công, +150 HP)!` });
        return true;
      }
      if (op === 'remove') {
        const pos = Number(b.pos);
        if (!k.honCotInlaid[pos]) return fail('Ô này đang trống.');
        const staged = JSON.parse(JSON.stringify(role));
        if (!gameplay.inventory.grant(staged, 910070, 1)) return fail('Túi đồ đã đầy.');
        role.inventory = staged.inventory;
        delete k.honCotInlaid[pos];
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: `Đã tháo Huân Chương khỏi ô ${pos}.` });
        return true;
      }
      return fail('Thao tác Hồn Hoàn không hợp lệ.');
    }

    // 9. Lục Long & Kim Phụng Điêu
    if (p === '/api/kyngo/luclong/activate') {
      const kind = b.kind === 'dieu' ? 'dieu' : 'long';
      if (role.luclong[kind]) return fail(`${kind === 'long' ? 'Lục Long' : 'Kim Phụng Điêu'} đã kích hoạt vĩnh viễn rồi.`);
      if (!bagSpend(role, 910071, 3)) return fail('Cần 3 Ấn Linh Thú để kích hoạt.');
      role.luclong[kind] = true;
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: kind === 'long' ? 'Kích hoạt Lục Long thành công! (+120 Công, +60 Bạo kích)' : 'Kích hoạt Kim Phụng Điêu thành công! (+90 Thủ, +800 Sinh lực)' });
      return true;
    }

    // 10. Thiên Phú
    if (p === '/api/kyngo/thienphu/action') {
      const tp = role.thienphu;
      const op = String(b.op || '');
      if (op === 'refresh') {
        if (tp.free.moi > 0) tp.free.moi--;
        else if ((role.wallet?.locked || 0) >= 50) role.wallet.locked -= 50;
        else return fail('Cần 50 Vàng khóa để đổi hệ.');
        const idx = TP_HE_ORDER.indexOf(tp.curHe);
        tp.curHe = TP_HE_ORDER[(idx + 1) % TP_HE_ORDER.length];
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: `Đã chuyển sang hệ ${TP_HE_META[tp.curHe].name}.` });
        return true;
      }
      if (op === 'guess') {
        if (tp.free.doan > 0) tp.free.doan--;
        else if ((role.wallet?.locked || 0) >= 50) role.wallet.locked -= 50;
        else return fail('Cần 50 Vàng khóa để Đoán mệnh.');
        const loai = 1 + (Math.random() < 0.08 ? 2 : Math.random() < 0.35 ? 1 : 0);
        const uid = Date.now() + Math.floor(Math.random() * 9999);
        const he = tp.curHe || 1;
        tp.pending = { uid, id: 9810 + he * 10 + loai, he, loai };
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: `Đoán trúng Thiên Phú ${TP_HE_META[he].name} Bậc ${loai}!` });
        return true;
      }
      if (op === 'claim') {
        if (!tp.pending) return fail('Không có Thiên Phú đang chờ nhận.');
        tp.talents.push(tp.pending);
        const got = tp.pending;
        tp.pending = null;
        save(); await flush();
        sendCompressedJson(req, res, { ...buildState(role), message: `Đã nhận ${TP_HE_META[got.he].name} Bậc ${got.loai} vào Túi Thiên Phú.` });
        return true;
      }
      if (op === 'inlay') {
        const uid = Number(b.uid);
        const idx = tp.talents.findIndex((t) => (t.uid || t.id) === uid);
        if (idx < 0) return fail('Không tìm thấy Thiên Phú trong túi.');
        const rune = tp.talents[idx];
        if (tp.inlay.some((o) => o.he === rune.he)) return fail(`Hệ ${TP_HE_META[rune.he].name} đã có Thiên Phú khảm rồi.`);
        if (tp.inlay.length >= 7) return fail('Đã khảm đủ 7 ô Thái Cực.');
        tp.talents.splice(idx, 1);
        tp.inlay.push(rune);
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: `Đã khảm ${TP_HE_META[rune.he].name} Bậc ${rune.loai}!` });
        return true;
      }
      if (op === 'remove') {
        const he = Number(b.he);
        const idx = tp.inlay.findIndex((o) => o.he === he);
        if (idx < 0) return fail('Ô này chưa khảm.');
        const [rune] = tp.inlay.splice(idx, 1);
        tp.talents.push(rune);
        save(); await flush(); pushLive(role);
        sendCompressedJson(req, res, { ...buildState(role), message: `Đã tháo ${TP_HE_META[he].name}.` });
        return true;
      }
      if (op === 'fuse') {
        const he = Number(b.he);
        const matches = tp.talents.filter((t) => t.he === he && (t.loai || 1) < 10).sort((a, z) => (a.loai || 1) - (z.loai || 1));
        if (matches.length < 3) return fail('Cần ít nhất 3 Thiên Phú cùng hệ để ghép.');
        const take = matches.slice(0, 3);
        const newTier = Math.min(10, Math.max(...take.map((t) => t.loai || 1)) + 1);
        const takeSet = new Set(take);
        tp.talents = tp.talents.filter((t) => !takeSet.has(t));
        tp.talents.push({ uid: Date.now() + Math.floor(Math.random() * 9999), id: 9810 + he * 10 + newTier, he, loai: newTier });
        save(); await flush();
        sendCompressedJson(req, res, { ...buildState(role), message: `Ghép thành công ${TP_HE_META[he].name} Bậc ${newTier}!` });
        return true;
      }
      return fail('Thao tác Thiên Phú không hợp lệ.');
    }

    // 11. Vạn Bảo Các
    if (p === '/api/kyngo/vanbao/bet') {
      const group = Number(b.group);
      const amount = Math.floor(Number(b.amount) || 1);
      const grp = VAN_BAO_GROUPS.find((g) => g.id === group);
      if (!grp || amount < 1 || amount > 10) return fail('Cửa cược hoặc số lệnh không hợp lệ.');
      const curTotal = role.vanbao.picks.reduce((s, x) => s + (x.lenh || 0), 0);
      if (curTotal + amount > 10) return fail(`Tối đa 10 lệnh mỗi kỳ (đã đặt ${curTotal}/10).`);
      if (!bagSpend(role, 732267, amount)) return fail('Không đủ Giám Bảo Lệnh.');
      role.vanbao.picks.push({ group, lenh: amount });
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đã đặt ${amount} lệnh vào ${grp.label} (×${grp.mult}).` });
      return true;
    }
    if (p === '/api/kyngo/vanbao/roll') {
      if (!role.vanbao.picks.length) return fail('Hãy đặt ít nhất 1 lệnh trước khi mở Khoáng Thạch.');
      const gem = 1 + Math.floor(Math.random() * 7);
      let win = 0, totalBet = 0;
      for (const pk of role.vanbao.picks) {
        totalBet += pk.lenh || 0;
        const grp = VAN_BAO_GROUPS.find((g) => g.id === pk.group);
        if (grp && grp.gems.includes(gem)) win += (pk.lenh || 0) * grp.payout;
      }
      role.vanbao.picks = [];
      role.vanbao.lastResult = { gem, win, totalBet, at: Date.now() };
      if (win > 0) {
        const before = role.wallet?.locked || 0;
        role.wallet.locked = before + win;
        await v2.ledger.record({ roleId: role.id, currency: 'locked', delta: win, balanceBefore: before, balanceAfter: role.wallet.locked, reason: `vanbao_win:gem${gem}` });
      }
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: win > 0 ? `Mở trúng Viên ${gem}! Nhận +${win.toLocaleString('vi-VN')} Vàng khóa!` : `Khoáng Thạch ra Viên ${gem} — chúc bạn may mắn lần sau!` });
      return true;
    }

    // 12. Thú cưỡi Thần
    if (p === '/api/kyngo/thucuoi/evolve') {
      const mountId = Number(b.mountId);
      const m = (role.mounts?.list || []).find((x) => x.id === mountId);
      if (!m) return fail('Không tìm thấy thú cưỡi.');
      if ((m.legendTier || 0) >= 5) return fail('Thú cưỡi đã đạt Truyền Thuyết tối đa (5 sao).');
      const spent = bagSpend(role, 9393, 1) || bagSpend(role, 1227, 1) || bagSpend(role, 1223, 1);
      if (!spent) return fail('Cần 1 Long Thú Cân hoặc Long Lân Đơn để tiến hóa.');
      m.legendTier = (m.legendTier || 0) + 1;
      m.aptitude = (m.aptitude || 0) + 10;
      m.level = (m.level || 1) + 2;
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Tiến hóa ${m.name || 'Thú cưỡi'} lên Truyền Thuyết ★${m.legendTier}! (+10 Tư chất, +2 Cấp)` });
      return true;
    }

    // 13. Thu mua đồ Thần
    if (p === '/api/kyngo/thumua/sell') {
      const slot = Number(b.slot);
      const it = (role.inventory?.slots || []).find((x) => x.slot === slot && slot >= 100);
      const d = it ? defsById.get(it.id) : null;
      if (!it || !isBuybackEligible(d)) return fail('Vật phẩm không thuộc danh sách thu mua đồ Thần.');
      it.count = (it.count || 1) - 1;
      role.inventory.slots = role.inventory.slots.filter((x) => x.count > 0);
      const before = role.wallet?.gold || 0;
      role.wallet.gold = before + BUYBACK_PRICE;
      await v2.ledger.record({ roleId: role.id, currency: 'gold', delta: BUYBACK_PRICE, balanceBefore: before, balanceAfter: role.wallet.gold, reason: `thumua_dothan:${d.id}:${d.name}` });
      v2.audit.log('thumua_dothan', account, { roleId: role.id, itemId: d.id, name: d.name, price: BUYBACK_PRICE }, ip);
      save(); await flush(); pushLive(role);
      sendCompressedJson(req, res, { ...buildState(role), message: `Đã bán ${d.name} (+${BUYBACK_PRICE.toLocaleString('vi-VN')} Vàng không khóa)!` });
      return true;
    }

    sendCompressedJson(req, res, { ok: false, error: 'unknown kyngo route' }, 404);
    return true;
  }

  return { handle, TT_CATALOG, DAILY_SIGN_MILESTONES, EXCHANGE_ITEMS };
}

module.exports = { createKyNgo, TT_CATALOG, DAILY_SIGN_MILESTONES, EXCHANGE_ITEMS };
