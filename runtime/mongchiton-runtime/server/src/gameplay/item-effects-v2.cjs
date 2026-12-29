'use strict';
// Real server-side C260 usage effects for supplemental Mall & Tiền Trang items
// gathered from play.kyucvlcm.click & 42.96.16.138 (v0.4.0).
const fs = require('node:fs');
const path = require('node:path');

const EXTRAS = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/v2-mall-extras.json'), 'utf8')); }
  catch { return { extraDefs: [], mallRows: [], specialIds: {} }; }
})();
const SPECIAL = EXTRAS.specialIds || {};

// Cảnh giới materials from play.kyucvlcm.click Event tab (permanent passive stats per pill, capped).
const REALM_PILLS = Object.freeze({
  30508: { name: 'Hạt Đơn', stat: 'hp', amount: 100, cap: 50 },
  30507: { name: 'Cao Hổ', stat: 'atk', amount: 40, cap: 50 },
  30506: { name: 'Báo Đơn', stat: 'crit', amount: 25, cap: 50 },
  30505: { name: 'Mật Gấu', stat: 'def', amount: 40, cap: 50 },
  30504: { name: 'Mật Rắn', stat: 'dodge', amount: 25, cap: 50 },
  30503: { name: 'Xương Sói', stat: 'atk', amount: 30, cap: 50 },
  30502: { name: 'Thịt Cáo Đỏ', stat: 'dodge', amount: 20, cap: 50 },
  30501: { name: 'Nhung Hươu', stat: 'hp', amount: 150, cap: 50 },
});

// 12 Con Giáp (Hổ Phách) spirit bonuses — keyed by lowercase item name.
const ZODIAC_BY_NAME = Object.freeze({
  'hổ phách-tý':   { key: 'ty',   atk: 100, dodge: 50 },
  'hổ phách-sửu':  { key: 'suu',  def: 100, hp: 600 },
  'hổ phách-dần':  { key: 'dan',  atk: 120, hp: 500 },
  'hổ phách-mão':  { key: 'mao',  def: 100, dodge: 50 },
  'hổ phách-thìn': { key: 'thin', atk: 150, crit: 50 },
  'hổ phách-tỵ':   { key: 'ty2',  def: 80,  crit: 80 },
  'hổ phách-ngọ':  { key: 'ngo',  atk: 100, hp: 1000 },
  'hổ phách-mùi':  { key: 'mui',  def: 120, hp: 600 },
  'hổ phách-thân': { key: 'than', dodge: 80, crit: 80 },
  'hổ phách-dậu':  { key: 'dau',  atk: 100, dodge: 60 },
  'hổ phách-tuất': { key: 'tuat', def: 100, hp: 800 },
  'hổ phách-hợi':  { key: 'hoi',  hp: 1500, mp: 500 },
});

const GEM_LV6 = [6601, 6602, 6603, 6604, 6605, 6606];
const GEM_LV5 = [6501, 6502, 6503, 6504, 6505, 6506];
const GEM_LV1 = [6101, 6102, 6103, 6104, 6105, 6106];

// Upgrade hammers (Chùy thường / Lam / Lục / Tím / Vàng)
const HAMMER_BOOST = Object.freeze({ 3003: 5, 3004: 10, 3005: 15, 3006: 20 });

function ensureV2Bonus(r) {
  r.v2Bonuses ||= { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, dodge: 0, pills: {}, zodiac: {} };
  r.v2Bonuses.pills ||= {};
  r.v2Bonuses.zodiac ||= {};
  return r.v2Bonuses;
}

function createItemEffectsV2({ defById, add, send, save, stats, self, sheet, resources, state, rewardFn, onZhenqi, now = Date.now, random = Math.random }) {
  const pick = (arr) => arr[Math.floor(random() * arr.length) % arr.length];
  const tryGrant = (r, id, n) => {
    const d = defById.get(id);
    return d ? add(r, d, n) : false;
  };
  const grantFirstValid = (r, ids, n = 1) => {
    for (const id of ids) {
      if (tryGrant(r, id, n)) return defById.get(id);
    }
    return null;
  };

  function use(ws, item, def, count, notice) {
    const r = ws.role;
    const id = item.id;
    const nm = String(def?.name || '').trim().toLowerCase();

    // 1. Đĩnh Sắt (9318): +880,000 đồng per bar
    if (id === 9318) {
      const gain = 880000 * count;
      if (!Number.isSafeInteger((r.copper || 0) + gain)) { notice('Vượt giới hạn tiền đồng.'); return true; }
      r.copper = (r.copper || 0) + gain;
      item.count -= count;
      save(); self?.(ws); sheet?.(ws);
      notice(`Sử dụng ${count} Đĩnh Sắt: +${gain.toLocaleString('vi-VN')} đồng.`);
      return true;
    }

    // 2. Chân Khí Đơn-Sử Thi (2082): +20,000 chân khí per pill
    if (id === 2082) {
      const gain = 20000 * count;
      r.zhenqi ||= { now: 0, max: 1000000 };
      r.zhenqi.now = Math.min(r.zhenqi.max || 1000000, (r.zhenqi.now || 0) + gain);
      item.count -= count;
      save(); self?.(ws); sheet?.(ws); onZhenqi?.(ws);
      notice(`Nhận +${gain.toLocaleString('vi-VN')} Chân Khí.`);
      return true;
    }

    // 3. Bồ Đề Đơn (1222) & Bồ Đề Đơn thần kỳ (9113)
    if (id === 1222 || id === 9113) {
      const gain = (id === 9113 ? 10000 : 3000) * count;
      r.zhenqi ||= { now: 0, max: 1000000 };
      r.zhenqi.now = Math.min(r.zhenqi.max || 1000000, (r.zhenqi.now || 0) + gain);
      item.count -= count;
      save(); self?.(ws); sheet?.(ws);
      notice(`Sử dụng ${def.name}: +${gain.toLocaleString('vi-VN')} Chân Khí.`);
      return true;
    }

    // 4. Võ Công Đơn (9143): +1 level to first learned skill < level
    if (id === 9143) {
      r.known ||= {};
      const cap = Math.max(1, r.level || 1);
      const skillEntry = Object.entries(r.known).find(([sid, k]) => Number(sid) !== 50000 && k && (k.level || 1) < cap);
      if (!skillEntry) { notice('Chưa có võ công nào có thể tăng cấp (hoặc đã bằng cấp nhân vật).'); return true; }
      skillEntry[1].level = (skillEntry[1].level || 1) + 1;
      item.count -= 1;
      save(); state?.(ws); sheet?.(ws); self?.(ws);
      notice(`Dùng Võ Công Đơn: võ học #${skillEntry[0]} lên cấp ${skillEntry[1].level}.`);
      return true;
    }

    // 5. Đào Thực Tinh Túy (9114): +5 tiềm năng per pill (cap 40,000)
    if (id === 9114) {
      r.v2PotentialUsed = r.v2PotentialUsed || 0;
      const maxMore = Math.floor((40000 - r.v2PotentialUsed) / 5);
      if (maxMore <= 0) { notice('Đã đạt giới hạn 40.000 điểm tiềm năng từ Đào Thực Tinh Túy.'); return true; }
      const used = Math.min(count, maxMore);
      r.free = (r.free || 0) + used * 5;
      r.v2PotentialUsed += used * 5;
      item.count -= used;
      save(); sheet?.(ws); self?.(ws);
      notice(`Dùng ${used} Đào Thực Tinh Túy: +${used * 5} điểm tiềm năng.`);
      return true;
    }

    // 6. Bó Hoa Hồng (7003): opens into 60 Hoa Hồng Đỏ (1201)
    if (id === 7003) {
      if (!tryGrant(r, 1201, 60)) { notice('Túi đồ không đủ chỗ để mở Bó Hoa Hồng.'); return true; }
      item.count -= 1;
      save();
      notice('Mở Bó Hoa Hồng nhận được 60 Hoa Hồng Đỏ!');
      return true;
    }

    // 7. Túi Đá Quý Loại 6 (707766) & Loại 5 (707440)
    if (id === 707766 || id === 707440) {
      const pool = id === 707766 ? GEM_LV6 : GEM_LV5;
      const got = grantFirstValid(r, [pick(pool), ...pool, ...GEM_LV1], 1);
      if (!got) { notice('Túi đồ đã đầy, không thể mở túi đá quý.'); return true; }
      item.count -= 1;
      save();
      notice(`Mở ${def.name} nhận được: ${got.name} ×1.`);
      return true;
    }

    // 8. Túi Phúc (from online rewards on play.kyucvlcm.click)
    if (id === SPECIAL.tuiPhuc || nm === 'túi phúc') {
      const roll = random();
      if (roll < 0.35) {
        r.copper = (r.copper || 0) + 100000;
        notice('Mở Túi Phúc nhận được 100.000 đồng!');
      } else if (roll < 0.7) {
        r.zhenqi ||= { now: 0, max: 1000000 };
        r.zhenqi.now = Math.min(r.zhenqi.max || 1000000, (r.zhenqi.now || 0) + 5000);
        notice('Mở Túi Phúc nhận được 5.000 Chân Khí!');
      } else {
        const got = grantFirstValid(r, [pick([900001, 900002, 1001, 1003, 1011, 2014, 2015, 2016]), 900001], 2);
        if (!got) { notice('Túi đồ đã đầy, không thể mở Túi Phúc.'); return true; }
        notice(`Mở Túi Phúc nhận được ${got.name} ×2!`);
      }
      item.count -= 1;
      save(); self?.(ws); sheet?.(ws);
      return true;
    }

    // 9. Thông Lam/Lục/Tím/Vàng/Cam (Tầm Bảo)
    if ([3100, 3200, 3300, 3015, 3400].includes(id) || id === SPECIAL.thongCam) {
      const pools = {
        3100: [1001, 1003, 1011, 6101, 6102, 6103, 9120],
        3200: [1004, 1005, 1006, 6104, 6105, 6106, 1227, 9298],
        3300: [9119, 9168, 9169, 9318, 2082, 9143, 9114],
        3015: [116401, 119201, 119101, 9168, 9169, 9318, 2082],
        3400: [119201, 119101, 119402, 113801, 9247, 9248, 9657, 9659, 9318, 2082],
      };
      const pool = pools[id] || pools[3400];
      const pickId = pick(pool);
      const got = grantFirstValid(r, [pickId, ...pool, 9318, 900001], 1);
      if (!got) { notice('Túi đồ đã đầy, không thể mở Tầm Bảo.'); return true; }
      item.count -= 1;
      save();
      notice(`Tầm Bảo ${def.name} trúng thưởng: ${got.name} ×1!`);
      return true;
    }

    // 10. Lệnh Ân Sư (2007): Lv>=50, one-time +50,000,000 EXP
    if (id === 2007) {
      if ((r.level || 1) < 50) { notice('Cần đạt cấp 50 mới có thể sử dụng Lệnh Ân Sư.'); return true; }
      if (r.usedMentorToken) { notice('Mỗi nhân vật chỉ được dùng Lệnh Ân Sư 1 lần.'); return true; }
      r.usedMentorToken = true;
      item.count -= 1;
      if (rewardFn) rewardFn(r, 50000000, 0);
      else r.exp = (r.exp || 0) + 50000000;
      save(); state?.(ws); self?.(ws); sheet?.(ws);
      notice('Dùng Lệnh Ân Sư thành công: +50.000.000 Kinh nghiệm!');
      return true;
    }

    // 11. Tẩy Tủy Đơn (1017): reset allocated points back to free potential points
    if (id === 1017) {
      const pts = r.points || [0, 0, 0, 0];
      const refunded = pts.reduce((a, b) => a + (b || 0), 0);
      if (refunded <= 0) { notice('Chưa có điểm tiềm năng nào được cộng để tẩy.'); return true; }
      r.points = [0, 0, 0, 0];
      r.free = (r.free || 0) + refunded;
      if (r.combat) {
        const mx = stats(r);
        r.combat.hp = Math.min(r.combat.hp ?? mx.hp, mx.hp);
        r.combat.mp = Math.min(r.combat.mp ?? mx.mp, mx.mp);
      }
      item.count -= 1;
      save(); self?.(ws); sheet?.(ws); resources?.(ws);
      notice(`Tẩy Tủy thành công: hoàn lại ${refunded} điểm tiềm năng.`);
      return true;
    }

    // 12. Bùa Mở Quầy (991401): +1 stall slot (max 20)
    if (id === 991401) {
      r.stallSlots = Math.max(10, r.stallSlots || 10);
      if (r.stallSlots >= 20) { notice('Quầy bán hàng đã đạt tối đa 20 ô.'); return true; }
      r.stallSlots += 1;
      item.count -= 1;
      save();
      notice(`Đã mở rộng quầy bày bán lên ${r.stallSlots}/20 ô.`);
      return true;
    }

    // 13. Túi Càn Khôn (731649): expand bag pages 8-10 (up to 10 pages = 300 slots)
    if (id === 731649) {
      r.inventory.pages = r.inventory.pages || 1;
      if (r.inventory.pages >= 10) { notice('Túi hành lý đã đạt tối đa 10 trang (300 ô).'); return true; }
      r.inventory.pages = Math.min(10, Math.max(r.inventory.pages + 1, 8));
      send(ws, 248, (w) => w.u8(r.inventory.pages));
      item.count -= 1;
      save();
      notice(`Mở Túi Càn Khôn: túi hành lý mở rộng lên ${r.inventory.pages * 30} ô!`);
      return true;
    }

    // 14. Chùy thường/Lam/Lục/Tím/Vàng: enhance worn weapon (pos 1) stars up to 11
    if (HAMMER_BOOST[id] || nm === 'chùy vàng') {
      const target = (r.inventory?.slots || []).find((s) => s.slot === 1) || (r.inventory?.slots || []).find((s) => s.slot < 100);
      if (!target) { notice('Hãy mặc ít nhất 1 trang bị trước khi dùng Chùy.'); return true; }
      target.stars = Array.isArray(target.stars) ? target.stars : [];
      const curStars = target.stars.filter((x) => x > 0).length;
      if (curStars < 11) {
        target.stars.push(1);
        item.count -= 1;
        save(); self?.(ws); sheet?.(ws);
        notice(`Dùng ${def.name} thành công: trang bị lên ${curStars + 1} sao!`);
      } else {
        target.opts = Array.isArray(target.opts) ? target.opts : [{ type: 1, val: 20 }];
        const boost = HAMMER_BOOST[id] || 30;
        target.opts[0].val = (target.opts[0].val || 0) + boost;
        item.count -= 1;
        save(); self?.(ws); sheet?.(ws);
        notice(`Dùng ${def.name}: tăng thêm +${boost} thuộc tính phụ trang bị!`);
      }
      return true;
    }

    // 15. Cảnh giới Event Pills (Hạt Đơn..Nhung Hươu)
    const rp = REALM_PILLS[id];
    if (rp) {
      const vb = ensureV2Bonus(r);
      const cur = vb.pills[id] || 0;
      if (cur >= rp.cap) { notice(`Đã dùng tối đa ${rp.cap} viên ${rp.name}.`); return true; }
      const used = Math.min(count, rp.cap - cur);
      vb.pills[id] = cur + used;
      vb[rp.stat] = (vb[rp.stat] || 0) + rp.amount * used;
      item.count -= used;
      save(); self?.(ws); sheet?.(ws); resources?.(ws);
      notice(`Dùng ${used} ${rp.name}: vĩnh viễn +${rp.amount * used} ${rp.stat.toUpperCase()} (${vb.pills[id]}/${rp.cap}).`);
      return true;
    }

    // 16. 12 Con Giáp (Hổ Phách-Tý..Hợi)
    const zd = ZODIAC_BY_NAME[nm];
    if (zd) {
      const vb = ensureV2Bonus(r);
      if (vb.zodiac[zd.key]) { notice(`Bạn đã kích hoạt tinh hồn ${def.name} rồi.`); return true; }
      vb.zodiac[zd.key] = true;
      for (const k of ['atk', 'def', 'hp', 'mp', 'crit', 'dodge']) {
        if (zd[k]) vb[k] = (vb[k] || 0) + zd[k];
      }
      item.count -= 1;
      save(); self?.(ws); sheet?.(ws); resources?.(ws);
      notice(`Kích hoạt tinh hồn ${def.name} thành công!`);
      return true;
    }

    // 17. Cổ Thụ Phách (Siêu) / Thẻ Thuộc Tính / Bùa May Mắn / Búp Bê Chân Khí
    if (id === 9115) {
      r.v2CothuUntil = now() + 86400000;
      item.count -= 1; save();
      notice('Kích hoạt Cổ Thụ Phách (Siêu): rút chân khí không giới hạn trong 24 giờ!');
      return true;
    }
    if (id === 1228) {
      const target = (r.inventory?.slots || []).find((s) => s.slot < 100 && Array.isArray(s.opts) && s.opts.length > 0);
      if (!target) { notice('Hãy mặc trang bị có thuộc tính phụ để dùng Thẻ Thuộc Tính.'); return true; }
      target.opts[0].val = Math.max(target.opts[0].val || 0, 120);
      item.count -= 1; save(); self?.(ws); sheet?.(ws);
      notice('Thẻ Thuộc Tính: đã nâng dòng thuộc tính phụ đầu tiên lên tối đa!');
      return true;
    }
    if (id === 900031) {
      const target = (r.inventory?.slots || []).find((s) => s.slot < 100);
      if (!target) { notice('Hãy mặc trang bị trước khi dùng Bùa May Mắn.'); return true; }
      target.opts = Array.isArray(target.opts) ? target.opts : [];
      if (target.opts.length >= 6) { notice('Trang bị đã đạt 6 dòng thuộc tính phụ.'); return true; }
      target.opts.push({ type: 1, val: 50 });
      item.count -= 1; save(); self?.(ws); sheet?.(ws);
      notice('Bùa May Mắn: đã thêm 1 dòng thuộc tính phụ (+50 Tấn công)!');
      return true;
    }
    if (id === 9101) {
      if (!r.zhenqi || r.zhenqi.now < 1000) { notice('Cần ít nhất 1.000 Chân Khí để nạp vào Búp Bê.'); return true; }
      r.zhenqi.now -= 1000;
      item.count -= 1; save(); self?.(ws); sheet?.(ws);
      notice('Đã nạp 1.000 Chân Khí vào Búp Bê Chân Khí.');
      return true;
    }
    if (id === 991402) {
      r.v2ColorNameUntil = now() + 7 * 86400000;
      item.count -= 1; save();
      notice('Kích hoạt Thẻ Sắc Danh trong 7 ngày!');
      return true;
    }

    return false;
  }

  return { use };
}

module.exports = { createItemEffectsV2, ensureV2Bonus, EXTRAS, REALM_PILLS, ZODIAC_BY_NAME };
