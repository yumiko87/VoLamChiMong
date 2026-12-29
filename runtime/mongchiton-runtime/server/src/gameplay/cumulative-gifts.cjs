'use strict';
// Cumulative Gifts ("Tích Lũy Nhận Quà"):
//   - Nạp tích luỹ (C2642 -> S2643 parts 1..4, S2644 open/dot)
//   - Tích tiêu    (C2645 -> S2646 tabs Tiêu ngày / Tiêu tuần, S2647 open/dot)
//   - Claim        (C1242: i32 line/actId, i32 day, i32 order)
// Exact wire format read from client-readable/v/7c1bebf98598/src/main.js (Cq / Mq readers).
// Also backs the unified Kỳ Ngộ hub's "Tích Lũy Nhận Quà" section.
const C_NAP_INFO = 2642;
const C_TIEU_INFO = 2645;
const C_CLAIM = 1242;
const S_NAP_PART = 2643;
const S_NAP_STATE = 2644;
const S_TIEU_TABS = 2646;
const S_TIEU_STATE = 2647;

function dayKey(ts = Date.now()) {
  return new Date(ts + 7 * 3600000).toISOString().slice(0, 10);
}
function weekKey(ts = Date.now()) {
  const d = new Date(ts + 7 * 3600000);
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d - jan1) / 86400000) + jan1.getUTCDay() + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
function secsToMidnight(ts = Date.now()) {
  const d = new Date(ts + 7 * 3600000);
  const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - 7 * 3600000;
  return Math.max(60, Math.floor((end - ts) / 1000));
}

// Tiêu ngày & Tiêu tuần milestones matched to 42.96.16.138 (with accessible starter thresholds + Thông Cam)
const SPEND_TABS = Object.freeze([
  {
    id: 201,
    name: 'Tiêu ngày',
    scope: 'day',
    tiers: [
      { order: 1, need: 500,    items: [{ id: 9120, count: 10, bind: true }] },   // Mộng Huyễn Đơn x10
      { order: 2, need: 5000,   items: [{ id: 3400, count: 1,  bind: true }] },   // Thông Cam x1
      { order: 3, need: 20000,  items: [{ id: 3400, count: 2,  bind: true }] },   // Thông Cam x2
    ],
  },
  {
    id: 202,
    name: 'Tiêu tuần',
    scope: 'week',
    tiers: [
      { order: 1, need: 1000,   items: [{ id: 1227, count: 20, bind: true }] },   // Long Thú Cân x20
      { order: 2, need: 10000,  items: [{ id: 3400, count: 1,  bind: true }] },   // Thông Cam x1
      { order: 3, need: 50000,  items: [{ id: 3400, count: 2,  bind: true }] },   // Thông Cam x2
    ],
  },
]);

// Nạp tích luỹ (4 parts matching client main.js `np = [1, 2, 3, 4]`)
const TOPUP_PARTS = Object.freeze([
  {
    part: 1, line: 101, name: 'Nạp ngày', scope: 'day',
    desc: 'Tích lũy Vàng trong ngày để nhận thưởng.',
    tiers: [
      { order: 1, need: 1000,  items: [{ id: 9318, count: 2, bind: true }] },
      { order: 2, need: 5000,  items: [{ id: 2082, count: 3, bind: true }] },
      { order: 3, need: 20000, items: [{ id: 3400, count: 1, bind: true }] },
    ],
  },
  {
    part: 2, line: 102, name: 'Dài hạn', scope: 'total',
    desc: 'Tổng Vàng tích lũy dài hạn trên máy chủ.',
    tiers: [
      { order: 1, need: 1000,  items: [{ id: 900001, count: 20, bind: true }, { id: 900002, count: 20, bind: true }] },
      { order: 2, need: 10000, items: [{ id: 707766, count: 1, bind: true }] },
      { order: 3, need: 50000, items: [{ id: 3400, count: 2, bind: true }] },
    ],
  },
  {
    part: 3, line: 103, name: 'Nạp Liên Tục', scope: 'streak',
    desc: 'Tích lũy số ngày có nạp hoặc nhận quà đăng nhập liên tiếp.',
    tiers: [
      { order: 1, need: 1, thr: 1000, items: [{ id: 9298, count: 2, bind: true }] },
      { order: 2, need: 3, thr: 1000, items: [{ id: 3400, count: 1, bind: true }] },
    ],
  },
  {
    part: 4, line: 104, name: 'Nạp tuần', scope: 'week',
    desc: 'Tích lũy Vàng trong tuần để nhận thưởng lớn.',
    tiers: [
      { order: 1, need: 5000,  items: [{ id: 1227, count: 10, bind: true }] },
      { order: 2, need: 25000, items: [{ id: 3400, count: 1, bind: true }] },
    ],
  },
]);

function init(r, ts = Date.now()) {
  const c = (r.cumulative ||= {
    day: '', spentDay: 0, topupDay: 0,
    week: '', spentWeek: 0, topupWeek: 0,
    topupTotal: 0, streakDays: 0, streakDate: '',
    claimed: {},
  });
  c.claimed ||= {};
  const dk = dayKey(ts), wk = weekKey(ts);
  if (c.day !== dk) {
    c.day = dk; c.spentDay = 0; c.topupDay = 0;
    for (const k of Object.keys(c.claimed)) {
      if (k.startsWith('201:') || k.startsWith('101:')) delete c.claimed[k];
    }
  }
  if (c.week !== wk) {
    c.week = wk; c.spentWeek = 0; c.topupWeek = 0;
    for (const k of Object.keys(c.claimed)) {
      if (k.startsWith('202:') || k.startsWith('104:')) delete c.claimed[k];
    }
  }
  return c;
}

module.exports = function createCumulativeGifts({ send, save, grant, onChange = () => {}, defs = new Map(), now = Date.now }) {
  const notice = (ws, text) => send(ws, 112, (w) => w.u8(1).str(text));

  function progressOf(c, scope) {
    if (scope === 'day') return { spend: c.spentDay, topup: c.topupDay };
    if (scope === 'week') return { spend: c.spentWeek, topup: c.topupWeek };
    if (scope === 'streak') return { spend: c.streakDays, topup: c.streakDays };
    return { spend: c.spentWeek, topup: c.topupTotal };
  }
  function statusOf(c, lineOrId, tier, val) {
    if (c.claimed[`${lineOrId}:${tier.order}`]) return 2; // đã nhận
    return val >= tier.need ? 1 : 0; // 1 = nhận được, 0 = chưa đạt
  }

  function hasNapDot(r) {
    const c = init(r, now());
    return TOPUP_PARTS.some((p) => {
      const v = progressOf(c, p.scope).topup;
      return p.tiers.some((t) => statusOf(c, p.line, t, v) === 1);
    });
  }
  function hasTieuDot(r) {
    const c = init(r, now());
    return SPEND_TABS.some((tab) => {
      const v = progressOf(c, tab.scope).spend;
      return tab.tiers.some((t) => statusOf(c, tab.id, t, v) === 1);
    });
  }

  function sendNapState(ws) { send(ws, S_NAP_STATE, (w) => w.u8(1).u8(hasNapDot(ws.role) ? 1 : 0)); }
  function sendTieuState(ws) { send(ws, S_TIEU_STATE, (w) => w.u8(1).u8(hasTieuDot(ws.role) ? 1 : 0)); }

  function writeMoc(w, tier, st, part) {
    w.i32(tier.order).i32(tier.need).u8(st).u16(tier.items.length);
    for (const it of tier.items) w.i32(it.id).i32(it.count).u8(it.bind ? 1 : 0);
    if (part === 3) w.i32(tier.thr || 1000).u16(st === 2 ? tier.need : (st === 1 ? tier.need : 0));
  }

  function sendNapAll(ws) {
    const ts = now(), c = init(ws.role, ts), dk = dayKey(ts), toMid = secsToMidnight(ts);
    for (const p of TOPUP_PARTS) {
      const paid = progressOf(c, p.scope).topup;
      send(ws, S_NAP_PART, (w) => {
        w.u8(p.part).u8(1).i32(p.line).str(p.name).str(dk).u8(1).i32(toMid + 86400 * 6).i32(toMid).i32(paid);
        if (p.part === 1 || p.part === 4) {
          w.u16(1).u16(1).u16(1).u8(1).u16(p.tiers.length);
          for (const t of p.tiers) writeMoc(w, t, statusOf(c, p.line, t, paid), p.part);
        } else {
          w.u16(p.tiers.length);
          for (const t of p.tiers) writeMoc(w, t, statusOf(c, p.line, t, paid), p.part);
        }
        w.str(p.desc || '');
      });
    }
    sendNapState(ws);
  }

  function sendTieuAll(ws) {
    const ts = now(), c = init(ws.role, ts), dk = dayKey(ts), wk = weekKey(ts), toMid = secsToMidnight(ts);
    send(ws, S_TIEU_TABS, (w) => {
      w.u8(SPEND_TABS.length);
      for (const tab of SPEND_TABS) {
        const spent = progressOf(c, tab.scope).spend;
        const left = tab.scope === 'day' ? toMid : toMid + 86400 * 6;
        w.i32(tab.id).str(tab.name).str(tab.scope === 'day' ? dk : wk).i32(left).i32(spent).u8(0);
        w.u16(tab.tiers.length);
        for (const t of tab.tiers) writeMoc(w, t, statusOf(c, tab.id, t, spent), 0);
      }
    });
    sendTieuState(ws);
  }

  function claimTier(role, lineOrId, order) {
    const ts = now(), c = init(role, ts);
    const spendTab = SPEND_TABS.find((t) => t.id === lineOrId);
    const topupPart = TOPUP_PARTS.find((p) => p.line === lineOrId);
    const def = spendTab || topupPart;
    if (!def) return { ok: false, error: 'Không tìm thấy mốc tích lũy.' };
    const tier = def.tiers.find((t) => t.order === order);
    if (!tier) return { ok: false, error: 'Mốc thưởng không hợp lệ.' };
    const key = `${lineOrId}:${order}`;
    if (c.claimed[key]) return { ok: false, error: 'Mốc này đã nhận rồi.' };
    const current = spendTab ? progressOf(c, def.scope).spend : progressOf(c, def.scope).topup;
    if (current < tier.need) return { ok: false, error: `Chưa đạt mốc (${current.toLocaleString('vi-VN')}/${tier.need.toLocaleString('vi-VN')}).` };
    const staged = JSON.parse(JSON.stringify(role));
    for (const it of tier.items) {
      if (!grant(staged, it.id, it.count)) return { ok: false, error: 'Túi đồ đã đầy, hãy dọn bớt chỗ trống.' };
    }
    if (staged.inventory) role.inventory = staged.inventory;
    c.claimed[key] = ts;
    save();
    return { ok: true, items: tier.items, name: def.name, need: tier.need };
  }

  function recordSpend(ws, amount) {
    const n = Math.floor(Number(amount) || 0);
    if (n <= 0 || !ws?.role) return;
    const c = init(ws.role, now());
    c.spentDay += n;
    c.spentWeek += n;
    save();
    if (ws.ready) sendTieuState(ws);
  }

  function recordTopup(ws, amount) {
    const n = Math.floor(Number(amount) || 0);
    if (n <= 0 || !ws?.role) return;
    const ts = now(), c = init(ws.role, ts), dk = dayKey(ts);
    c.topupDay += n;
    c.topupWeek += n;
    c.topupTotal += n;
    if (c.streakDate !== dk) { c.streakDate = dk; c.streakDays += 1; }
    save();
    if (ws.ready) sendNapState(ws);
  }

  function formatItems(items) {
    return items.map((it) => {
      const d = defs.get(it.id);
      const rawBig = d?.iconBig || d?.icon || 4338;
      const iconBig = rawBig === 4003 ? 4036 : rawBig;
      return { id: it.id, count: it.count, bind: !!it.bind, name: d?.name || `#${it.id}`, iconBig, iconUrl: `/cdn/res/data/ico_big/ico${iconBig}.png` };
    });
  }

  function getState(role) {
    const ts = now(), c = init(role, ts);
    return {
      day: c.day, week: c.week,
      spentDay: c.spentDay, spentWeek: c.spentWeek,
      topupDay: c.topupDay, topupWeek: c.topupWeek, topupTotal: c.topupTotal,
      streakDays: c.streakDays,
      spendTabs: SPEND_TABS.map((tab) => {
        const val = progressOf(c, tab.scope).spend;
        return {
          id: tab.id, name: tab.name, scope: tab.scope, progress: val,
          tiers: tab.tiers.map((t) => ({ order: t.order, need: t.need, status: statusOf(c, tab.id, t, val), items: formatItems(t.items) })),
        };
      }),
      topupParts: TOPUP_PARTS.map((p) => {
        const val = progressOf(c, p.scope).topup;
        return {
          part: p.part, line: p.line, name: p.name, scope: p.scope, desc: p.desc, progress: val,
          tiers: p.tiers.map((t) => ({ order: t.order, need: t.need, status: statusOf(c, p.line, t, val), items: formatItems(t.items) })),
        };
      }),
    };
  }

  function handle(ws, id, b) {
    if (id !== C_NAP_INFO && id !== C_TIEU_INFO && id !== C_CLAIM) return false;
    if (!ws.ready || !ws.role) return true;
    if (id === C_NAP_INFO) { sendNapAll(ws); return true; }
    if (id === C_TIEU_INFO) { sendTieuAll(ws); return true; }
    if (id === C_CLAIM) {
      if (b.length !== 12) throw Error('cumulative claim packet length');
      const lineId = b.readInt32BE(0), order = b.readInt32BE(8);
      const res = claimTier(ws.role, lineId, order);
      if (!res.ok) notice(ws, res.error);
      else {
        notice(ws, `Nhận thưởng ${res.name} (mốc ${res.need.toLocaleString('vi-VN')}) thành công!`);
        onChange(ws);
      }
      sendNapAll(ws);
      sendTieuAll(ws);
      return true;
    }
    return true;
  }

  return {
    init, handle, recordSpend, recordTopup, claimTier, getState,
    sendNapAll, sendTieuAll,
    login(ws) { sendNapState(ws); sendTieuState(ws); },
    packets: { C_NAP_INFO, C_TIEU_INFO, C_CLAIM, S_NAP_PART, S_NAP_STATE, S_TIEU_TABS, S_TIEU_STATE },
  };
};

module.exports.packets = {
  sizes: { [C_NAP_INFO]: 0, [C_TIEU_INFO]: 0, [C_CLAIM]: 12 },
  C_NAP_INFO, C_TIEU_INFO, C_CLAIM, S_NAP_PART, S_NAP_STATE, S_TIEU_TABS, S_TIEU_STATE,
};
