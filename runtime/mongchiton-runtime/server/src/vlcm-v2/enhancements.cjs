'use strict';
// VoLamChiMong v2 modular enhancements layered cleanly atop mongchiton-runtime.
// Adds missing capabilities from 42.96.16.138 & play.kyucvlcm.click without touching client/ or client-readable/:
//   1. Safe GET /api/info (omits GM flags)
//   2. Multi-channel directory (Kênh 1..4) with live online counters
//   3. Character soft-delete & restore (/api/role/delete, /api/role/deleted, /api/role/restore)
//   4. Native Node zstd/gzip JSON compression + strict security headers
//   5. Append-only double-entry EconomyLedger & secret-redacting AuditLogger
//   6. Pluggable HMAC Proof-of-Work CAPTCHA (/api/captcha/challenge, active when CAPTCHA_PROVIDER=pow)
//   7. DeathRecap ("Nguyên nhân tử trận") recorder & endpoint (/api/role/death-recap)
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');

function detectBootDataVersion() {
  try {
    const bootPath = path.resolve(__dirname, '../../../client/cdn-mct.tepaylink.vn/h5/v/7c1bebf98598/data/2780df8cf61327e1638e077c.vdat');
    if (fs.existsSync(bootPath)) {
      const boot = JSON.parse(fs.readFileSync(bootPath, 'utf8'));
      if (typeof boot.dataVersion === 'string' && boot.dataVersion) return boot.dataVersion;
    }
  } catch {}
  return 'bc7d1560ae133a5c';
}

const DATA_VERSION = process.env.DATA_VERSION || detectBootDataVersion();
const PROTO_VERSION = 3;
const CHANNEL_COUNT = Math.max(1, Math.min(8, Number(process.env.CHANNEL_COUNT || 4)));
const CHANNEL_CAPACITY = Math.max(50, Number(process.env.CHANNEL_CAPACITY || 1000));
const SENSITIVE_RE = /(pass(word)?|token|secret|authorization|ticket|privatekey|masterkey|cookie|apikey)/i;

function redact(value, depth = 0) {
  if (depth > 6 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SENSITIVE_RE.test(k) ? '[REDACTED]' : redact(v, depth + 1);
  }
  return out;
}

class AuditLog {
  constructor(max = 500) {
    this.max = max;
    this.events = [];
  }
  log(action, actor, details = {}, ip = '', level = 'info') {
    const ev = { ts: new Date().toISOString(), level, action, actor, ip, details: redact(details) };
    this.events.push(ev);
    if (this.events.length > this.max) this.events.shift();
    return ev;
  }
  recent(limit = 100) {
    return this.events.slice(-Math.max(1, Math.min(limit, this.max)));
  }
}

class EconomyLedger {
  constructor() {
    this.entries = [];
    this.byKey = new Map();
    this.locks = new Map();
  }
  async withLock(key, fn) {
    const prev = this.locks.get(key) || Promise.resolve();
    let release;
    const next = new Promise((r) => { release = r; });
    this.locks.set(key, prev.then(() => next));
    await prev;
    try { return await fn(); } finally {
      release();
      if (this.locks.get(key) === next) this.locks.delete(key);
    }
  }
  async record({ idempotencyKey, roleId, currency, delta, balanceBefore, balanceAfter, reason }) {
    return this.withLock(`role:${roleId}`, async () => {
      if (idempotencyKey && this.byKey.has(idempotencyKey)) {
        return { duplicate: true, entry: this.byKey.get(idempotencyKey) };
      }
      const entry = {
        txId: crypto.randomUUID(),
        idempotencyKey: idempotencyKey || crypto.randomUUID(),
        roleId,
        currency,
        delta,
        balanceBefore,
        balanceAfter,
        reason,
        ts: Date.now(),
      };
      this.byKey.set(entry.idempotencyKey, entry);
      this.entries.push(entry);
      if (this.entries.length > 5000) this.entries.shift();
      return { duplicate: false, entry };
    });
  }
  recent(limit = 100) {
    return this.entries.slice(-Math.max(1, Math.min(limit, 500)));
  }
}

function leadingZeroBits(buf) {
  let bits = 0;
  for (const b of buf) {
    if (b === 0) { bits += 8; continue; }
    for (let i = 7; i >= 0; i--) {
      if ((b & (1 << i)) === 0) bits++;
      else return bits;
    }
  }
  return bits;
}

class PowCaptcha {
  constructor(secret, difficulty = 10, ttlMs = 300000) {
    this.secret = secret || crypto.randomBytes(24).toString('hex');
    this.difficulty = Math.max(4, Math.min(18, Number(difficulty) || 10));
    this.ttlMs = ttlMs;
    this.used = new Map();
  }
  issue(now = Date.now()) {
    const nonce = crypto.randomBytes(16).toString('hex');
    const exp = now + this.ttlMs;
    const sig = crypto.createHmac('sha256', this.secret).update(`${nonce}.${this.difficulty}.${exp}`).digest('hex');
    return { provider: 'pow', nonce, difficulty: this.difficulty, exp, sig };
  }
  verify(token, now = Date.now()) {
    if (typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 4) return false;
    const [nonce, expStr, sig, sol] = parts;
    const exp = Number(expStr);
    if (!nonce || !sig || sol === undefined || !Number.isSafeInteger(exp) || exp <= now) return false;
    if (this.used.has(nonce)) return false;
    const expected = crypto.createHmac('sha256', this.secret).update(`${nonce}.${this.difficulty}.${exp}`).digest('hex');
    const a = Buffer.from(sig, 'utf8'), b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const digest = crypto.createHash('sha256').update(`${nonce}:${sol}`).digest();
    if (leadingZeroBits(digest) < this.difficulty) return false;
    if (this.used.size > 10000) {
      for (const [k, v] of this.used) if (v <= now) this.used.delete(k);
    }
    this.used.set(nonce, exp);
    return true;
  }
}

const OVERLAY_SCRIPT_PATH = path.join(__dirname, '../../public/vlcm-v2-overlay.js');
const KYNGO_SCRIPT_PATH = path.join(__dirname, '../../public/vlcm-kyngo.js');
const KYNGO_STYLE_PATH = path.join(__dirname, '../../public/vlcm-kyngo.css');
const MANIFEST_PATH = path.join(__dirname, '../../public/manifest.webmanifest');

function sendCompressedJson(req, res, payload, status = 200) {
  const raw = Buffer.from(JSON.stringify(payload), 'utf8');
  const accept = String(req?.headers?.['accept-encoding'] || '');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'SAMEORIGIN',
    'Vary': 'Accept-Encoding',
  };
  if (raw.length >= 256) {
    if (typeof zlib.zstdCompressSync === 'function' && accept.includes('zstd')) {
      const comp = zlib.zstdCompressSync(raw);
      headers['Content-Encoding'] = 'zstd';
      headers['Content-Length'] = comp.length;
      res.writeHead(status, headers);
      res.end(comp);
      return;
    }
    if (accept.includes('gzip')) {
      const comp = zlib.gzipSync(raw);
      headers['Content-Encoding'] = 'gzip';
      headers['Content-Length'] = comp.length;
      res.writeHead(status, headers);
      res.end(comp);
      return;
    }
  }
  headers['Content-Length'] = raw.length;
  res.writeHead(status, headers);
  res.end(raw);
}

function createV2Enhancements({ save, flush, roles, baseServer }) {
  const audit = new AuditLog();
  const ledger = new EconomyLedger();
  const captchaMode = process.env.CAPTCHA_PROVIDER === 'pow' ? 'pow' : 'noop';
  const pow = new PowCaptcha(process.env.TICKET_HMAC_SECRET, process.env.CAPTCHA_POW_DIFFICULTY || 10);
  const roleChannels = new Map(); // roleId -> channelId (1..CHANNEL_COUNT)
  const channelOnline = new Map(); // channelId -> count

  for (let i = 1; i <= CHANNEL_COUNT; i++) channelOnline.set(i, 0);

  function setRoleChannel(roleId, ch) {
    const num = Number(ch);
    const id = Number.isInteger(num) && num >= 1 && num <= CHANNEL_COUNT ? num : 1;
    const prev = roleChannels.get(roleId);
    if (prev && prev !== id) {
      channelOnline.set(prev, Math.max(0, (channelOnline.get(prev) || 0) - 1));
    }
    if (prev !== id) {
      roleChannels.set(roleId, id);
      channelOnline.set(id, (channelOnline.get(id) || 0) + 1);
    }
    return id;
  }

  function clearRoleChannel(roleId) {
    const prev = roleChannels.get(roleId);
    if (prev) {
      channelOnline.set(prev, Math.max(0, (channelOnline.get(prev) || 0) - 1));
      roleChannels.delete(roleId);
    }
  }

  function channels() {
    const list = [];
    for (let i = 1; i <= CHANNEL_COUNT; i++) {
      const online = channelOnline.get(i) || 0;
      list.push({
        id: i,
        name: `Kênh ${i}`,
        label: `CH${i}`,
        capacity: CHANNEL_CAPACITY,
        online,
        status: online / CHANNEL_CAPACITY >= 0.8 ? 2 : 1,
        ws: `/ws?ch=${i}`,
      });
    }
    return list;
  }

  function activeRoles(list) {
    return list.filter((r) => !r.deletedAt);
  }

  function stripThirdPartyHtml(htmlBuffer) {
    let html = htmlBuffer.toString('utf8');
    // Strip GTM loader, gtag bootstrap, and GTM click-wrapper scripts from served HTML.
    html = html
      .replace(/<script[^>]*googletagmanager\.com[^>]*><\/script>\s*/gi, '')
      .replace(/<script[^>]*>[\s\S]*?function\s+gtag\s*\([\s\S]*?<\/script>\s*/gi, '')
      .replace(/<script[^>]*>[\s\S]*?googletagmanager\\\.com[\s\S]*?<\/script>\s*/gi, '');
    if (!html.includes('__vlcmDevNotice')) {
      const helper = '<script>(function(){var t=null;window.__vlcmDevNotice=function(l){var m="Tính năng đang được phát triển"+(l?" ("+l+")":"");var e=document.getElementById("vlcm-dev-toast");if(!e){e=document.createElement("div");e.id="vlcm-dev-toast";e.setAttribute("role","status");e.style.cssText="position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:2147483647;background:rgba(15,23,42,.95);color:#ffe6b0;border:1px solid #d9a95b;border-radius:10px;padding:10px 20px;font:600 14px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.55);pointer-events:none;transition:opacity .2s";document.body.appendChild(e)}e.textContent=m;e.style.opacity="1";e.style.display="block";clearTimeout(t);t=setTimeout(function(){e.style.opacity="0";setTimeout(function(){e.style.display="none"},220)},2600)};})();</script>';
      if (html.includes('</head>')) html = html.replace('</head>', helper + '</head>');
      else html = helper + html;
    }
    return Buffer.from(html, 'utf8');
  }

  function injectOverlay(htmlBuffer) {
    if (process.env.VLCM_V2_OVERLAY === '0') return htmlBuffer;
    let html = htmlBuffer.toString('utf8');
    if (html.includes('vlcm-v2-overlay.js')) return htmlBuffer;
    const injectHead = '<link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="/vlcm-kyngo.css"><meta name="referrer" content="no-referrer">';
    const injectBody = '<script defer src="/vlcm-kyngo.js"></script><script defer src="/vlcm-v2-overlay.js"></script>';
    if (html.includes('</head>')) html = html.replace('</head>', injectHead + '</head>');
    if (html.includes('</body>')) html = html.replace('</body>', injectBody + '</body>');
    else html += injectBody;
    return Buffer.from(html, 'utf8');
  }

  function recordDeath(role, killer, dmg) {
    if (!role) return;
    role.lastDeathRecap = {
      killerId: killer?.id || 0,
      killerName: String(killer?.name || 'Quái vật'),
      damage: Number(dmg || 0),
      scene: role.scene,
      x: role.x,
      y: role.y,
      ts: Date.now(),
    };
  }

  function serveStatic(p, res) {
    if (p === '/vlcm-v2-overlay.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(fs.readFileSync(OVERLAY_SCRIPT_PATH));
      return true;
    }
    if (p === '/vlcm-kyngo.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(fs.readFileSync(KYNGO_SCRIPT_PATH));
      return true;
    }
    if (p === '/vlcm-kyngo.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(fs.readFileSync(KYNGO_STYLE_PATH));
      return true;
    }
    if (p === '/manifest.webmanifest') {
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(fs.readFileSync(MANIFEST_PATH));
      return true;
    }
    return false;
  }

  function handleGet(req, res, p) {
    if (p === '/api/info') {
      // Security fix vs 42.96.16.138: deliberately omit GM flags (gm, gmAll, gmTools)
      sendCompressedJson(req, res, {
        ok: true,
        now: Date.now(),
        dataVersion: DATA_VERSION,
        protoVersion: PROTO_VERSION,
      });
      return true;
    }
    if (p === '/api/channels') {
      sendCompressedJson(req, res, { ok: true, server: baseServer?.id || 1000, channels: channels() });
      return true;
    }
    if (p === '/api/captcha/challenge') {
      const challenge = captchaMode === 'pow' ? pow.issue() : { provider: 'noop' };
      sendCompressedJson(req, res, { ok: true, challenge });
      return true;
    }
    return false;
  }

  function checkRegisterCaptcha(body) {
    if (captchaMode !== 'pow') return true;
    return pow.verify(body?.captchaToken);
  }

  async function handleRoleExt(req, res, p, b, account, ip) {
    if (p.endsWith('/role/delete')) {
      const rid = Number(b.roleId ?? b.id);
      const r = roles().find((x) => x.id === rid && x.account === account && !x.deletedAt);
      if (!r) { sendCompressedJson(req, res, { ok: false, error: 'Không tìm thấy nhân vật.' }, 404); return true; }
      r.deletedAt = Date.now();
      clearRoleChannel(r.id);
      save();
      await flush();
      audit.log('role_soft_delete', account, { roleId: r.id, name: r.name }, ip);
      sendCompressedJson(req, res, { ok: true, role: { id: r.id, name: r.name, deletedAt: r.deletedAt }, roles: activeRoles(roles().filter((x) => x.account === account)) });
      return true;
    }
    if (p.endsWith('/role/deleted')) {
      const deleted = roles().filter((x) => x.account === account && x.deletedAt);
      sendCompressedJson(req, res, { ok: true, roles: deleted });
      return true;
    }
    if (p.endsWith('/role/restore')) {
      const rid = Number(b.roleId ?? b.id);
      const active = activeRoles(roles().filter((x) => x.account === account));
      if (active.length >= 4) { sendCompressedJson(req, res, { ok: false, error: 'Hết ô trống để khôi phục nhân vật.' }, 400); return true; }
      const r = roles().find((x) => x.id === rid && x.account === account && x.deletedAt);
      if (!r) { sendCompressedJson(req, res, { ok: false, error: 'Không tìm thấy nhân vật đã xóa.' }, 404); return true; }
      delete r.deletedAt;
      save();
      await flush();
      audit.log('role_restore', account, { roleId: r.id, name: r.name }, ip);
      sendCompressedJson(req, res, { ok: true, role: r, roles: activeRoles(roles().filter((x) => x.account === account)) });
      return true;
    }
    if (p.endsWith('/role/death-recap')) {
      const rid = Number(b.roleId ?? b.id);
      const r = roles().find((x) => x.id === rid && x.account === account);
      sendCompressedJson(req, res, { ok: true, recap: r?.lastDeathRecap || null });
      return true;
    }
    return false;
  }

  return {
    audit,
    ledger,
    pow,
    captchaMode,
    channels,
    activeRoles,
    setRoleChannel,
    clearRoleChannel,
    injectOverlay,
    stripThirdPartyHtml,
    recordDeath,
    serveStatic,
    handleGet,
    checkRegisterCaptcha,
    handleRoleExt,
    sendCompressedJson,
    dataVersion: DATA_VERSION,
    protoVersion: PROTO_VERSION,
  };
}

module.exports = { createV2Enhancements, sendCompressedJson, AuditLog, EconomyLedger, PowCaptcha };
