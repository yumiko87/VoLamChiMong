'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const { spawn } = require('node:child_process');
const { WebSocket } = require('ws');
const { createV2Enhancements, PowCaptcha, EconomyLedger } = require('../src/vlcm-v2/enhancements.cjs');
const { Writer, frames } = require('../src/network/codec.cjs');
const tasksMod = require('../src/gameplay/tasks.cjs');
const equipUpgradeMod = require('../src/gameplay/equip-upgrade.cjs');
const feastMod = require('../src/gameplay/feast.cjs');
const rankingMod = require('../src/gameplay/ranking.cjs');
const { decodeEntry } = require('../scripts/verify-readable-client.cjs');

test('PowCaptcha issues, verifies once, and rejects replay', () => {
  const pow = new PowCaptcha('test-secret-0123456789abcdef', 6);
  const ch = pow.issue();
  let sol = 0;
  while (true) {
    const h = crypto.createHash('sha256').update(`${ch.nonce}:${sol}`).digest();
    if ((h[0] & 0xfc) === 0) break;
    sol++;
  }
  const tok = `${ch.nonce}.${ch.exp}.${ch.sig}.${sol}`;
  assert.equal(pow.verify(tok), true);
  assert.equal(pow.verify(tok), false);
});

test('EconomyLedger serializes concurrent writes and deduplicates idempotency keys', async () => {
  const ledger = new EconomyLedger();
  const res = await Promise.all([
    ledger.record({ idempotencyKey: 'dup-1', roleId: 1, currency: 'copper', delta: 50, balanceBefore: 100, balanceAfter: 150, reason: 'test' }),
    ledger.record({ idempotencyKey: 'dup-1', roleId: 1, currency: 'copper', delta: 50, balanceBefore: 100, balanceAfter: 150, reason: 'test' }),
  ]);
  assert.equal(res.filter((x) => !x.duplicate).length, 1);
  assert.equal(res.filter((x) => x.duplicate).length, 1);
  assert.equal(ledger.recent(10).length, 1);
});

test('spawned real server exposes safe /api/info, 4 channels, soft-delete/restore, overlay, manifest, and admin ledger/audit', async () => {
  const port = 34210;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vlcm-v2-'));
  const stateFile = path.join(tmpDir, 'state.json');
  const missLog = path.join(tmpDir, 'misses.json');
  const child = spawn(process.execPath, ['server/index.cjs'], {
    cwd: path.resolve(__dirname, '../..'),
    env: {
      ...process.env,
      PORT: String(port),
      STATE_FILE: stateFile,
      CDN_MISS_LOG: missLog,
      OFFLINE: '1',
      OPEN_LOGIN: '1',
      ADMIN_LOCAL: '1',
      MYSQL_URL: '',
      REDIS_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const base = `http://127.0.0.1:${port}`;
  try {
    // Wait until /healthz responds
    let ready = false;
    for (let i = 0; i < 60; i++) {
      try {
        const r = await fetch(`${base}/healthz`);
        if (r.ok) { ready = true; break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(ready, true, 'server failed to start');

    // 1. Safe /api/info (no GM flags)
    const info = await (await fetch(`${base}/api/info`)).json();
    assert.equal(info.ok, true);
    assert.equal(info.protoVersion, 3);
    assert.equal('gm' in info, false);
    assert.equal('gmAll' in info, false);
    assert.equal('gmTools' in info, false);

    // 2. 4 channels directory
    const chRes = await (await fetch(`${base}/api/channels`)).json();
    assert.equal(chRes.ok, true);
    assert.equal(chRes.channels.length, 4);

    // 3. Overlay injection in /choi/ & PWA manifest
    const choiHtml = await (await fetch(`${base}/choi/`)).text();
    assert.ok(choiHtml.includes('vlcm-v2-overlay.js'));
    assert.ok(choiHtml.includes('manifest.webmanifest'));
    const overlayRes = await fetch(`${base}/vlcm-v2-overlay.js`);
    assert.equal(overlayRes.status, 200);
    const manifestRes = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(manifestRes.status, 200);

    // 4. Login + create role + soft-delete + deleted list + restore
    const login = await (await fetch(`${base}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: 'v2test' }),
    })).json();
    assert.equal(login.ok, true);
    assert.equal(login.v2Channels.length, 4);

    const created = await (await fetch(`${base}/api/role/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
      body: JSON.stringify({ name: 'TestV2Char', party: 4, head: 10, sex: 1 }),
    })).json();
    assert.equal(created.ok, true);
    const rid = created.role.id;

    const del = await (await fetch(`${base}/api/role/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
      body: JSON.stringify({ roleId: rid }),
    })).json();
    assert.equal(del.ok, true);
    assert.equal(del.roles.length, 0);

    const delList = await (await fetch(`${base}/api/role/deleted`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
      body: '{}',
    })).json();
    assert.equal(delList.roles.length, 1);

    const rest = await (await fetch(`${base}/api/role/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
      body: JSON.stringify({ roleId: rid }),
    })).json();
    assert.equal(rest.ok, true);
    assert.equal(rest.roles.length, 1);

    // 5. Death recap endpoint & Admin audit/ledger
    const recap = await (await fetch(`${base}/api/role/death-recap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
      body: JSON.stringify({ roleId: rid }),
    })).json();
    assert.equal(recap.ok, true);

    const audit = await (await fetch(`${base}/admin-api/audit`, {
      headers: { 'X-VLCM-Admin': '1' },
    })).json();
    assert.equal(audit.ok, true);
    assert.ok(audit.events.length >= 2);

    const ledger = await (await fetch(`${base}/admin-api/ledger`, {
      headers: { 'X-VLCM-Admin': '1' },
    })).json();
    assert.equal(ledger.ok, true);
  } finally {
    child.kill();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('createV2Enhancements injects overlay and records death recap', () => {
  const v2 = createV2Enhancements({ save: () => {}, flush: async () => {}, roles: () => [], baseServer: { id: 1000 } });
  const injected = v2.injectOverlay(Buffer.from('<html><head></head><body>ok</body></html>')).toString('utf8');
  assert.ok(injected.includes('manifest.webmanifest'));
  assert.ok(injected.includes('vlcm-v2-overlay.js'));
  const role = { scene: 20001, x: 50, y: 60 };
  v2.recordDeath(role, { id: 501, name: 'Sơn Tặc' }, 99);
  assert.equal(role.lastDeathRecap.killerName, 'Sơn Tặc');
  assert.equal(role.lastDeathRecap.damage, 99);
});

function rawGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
  });
}

test('v0.3.0: gender/body mapping, legacy migration, zero 3rd-party URLs (readable & original), compression, immutable chunks, Group A/B WS', { timeout: 60000 }, async () => {
  const THIRD_PARTY = ['googletagmanager.com', 'pay.tpl.vn', 'ctv.tepaylink.vn', 'VLCM-Launcher', '151.158.65.42'];
  const CHECK_JS = ['portal-main.js', 'chunk-PDHAXXNK.js', 'chunk-VX66INII.js', 'm-nap-USJ6CZZV.js'];
  const BUILD = '/cdn/v/7c1bebf98598/src/';

  for (const readable of ['0', '1']) {
    const port = readable === '0' ? 34211 : 34212;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `vlcm-v3-${readable}-`));
    const stateFile = path.join(tmpDir, 'state.json');
    // Seed a legacy Đào Hoa role with male body 158 to verify WS Hello auto-migration.
    fs.writeFileSync(stateFile, JSON.stringify({
      next: 100005,
      roles: [{ id: 100001, name: 'LegacyDaoHoa', party: 4, head: 10, sex: 0, body: 158, level: 1, scene: 20001, x: 85, y: 92, account: 'legacy' }],
    }));
    const child = spawn(process.execPath, ['server/index.cjs'], {
      cwd: path.resolve(__dirname, '../..'),
      env: {
        ...process.env,
        PORT: String(port),
        STATE_FILE: stateFile,
        CDN_MISS_LOG: path.join(tmpDir, 'misses.json'),
        OFFLINE: '1',
        OPEN_LOGIN: '1',
        ADMIN_LOCAL: '1',
        CLIENT_READABLE: readable,
        MYSQL_URL: '',
        REDIS_URL: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const base = `http://127.0.0.1:${port}`;
    try {
      let ready = false;
      for (let i = 0; i < 60; i++) {
        try { if ((await fetch(`${base}/healthz`)).ok) { ready = true; break; } } catch {}
        await new Promise((r) => setTimeout(r, 120));
      }
      assert.equal(ready, true, `server readable=${readable} failed to start`);

      // 1. HTML pages: zero GTM/3rd-party scripts, dev notice helper injected
      for (const route of ['/', '/choi/', '/auto/']) {
        const html = await (await fetch(`${base}${route}`)).text();
        assert.ok(!html.includes('googletagmanager.com'), `${route} readable=${readable} leaked GTM`);
        assert.ok(!/function\s+gtag\s*\(/.test(html), `${route} readable=${readable} leaked gtag`);
        assert.ok(html.includes('__vlcmDevNotice'), `${route} readable=${readable} missing dev notice helper`);
      }

      // 2. Patched JS chunks: zero 3rd-party URLs in raw text (and decoded original string tables) + same-tab S1
      for (const f of CHECK_JS) {
        const text = await (await fetch(`${base}${BUILD}${f}`)).text();
        for (const bad of THIRD_PARTY) {
          assert.ok(!text.includes(bad), `${f} readable=${readable} contains ${bad}`);
        }
        if (readable === '0') {
          for (const m of text.matchAll(/'([A-Za-z0-9+/=]{12,})'/g)) {
            try {
              const dec = decodeEntry(m[1]);
              for (const bad of THIRD_PARTY) assert.ok(!dec.includes(bad), `${f} encoded string contains ${bad}`);
            } catch {}
          }
        }
        if (f === 'portal-main.js') {
          assert.ok(!text.includes('window.open("", "_blank")'), `portal-main readable=${readable} still opens new tab`);
          assert.ok(!text.includes("window[b(0x41b)]('',b(0x1ea))"), `portal-main readable=${readable} still opens new tab (obf)`);
        }
      }

      // 3. Compression (gzip & zstd) + immutable cache header + 304 ETag
      const gz = await rawGet(`${base}${BUILD}portal-main.js`, { 'Accept-Encoding': 'gzip' });
      assert.equal(gz.status, 200);
      assert.equal(gz.headers['content-encoding'], 'gzip');
      assert.match(String(gz.headers['vary'] || ''), /Accept-Encoding/i);
      const gzPlain = zlib.gunzipSync(gz.body).toString('utf8');
      assert.ok(gzPlain.length > gz.body.length);

      if (typeof zlib.zstdCompressSync === 'function') {
        const zs = await rawGet(`${base}${BUILD}portal-main.js`, { 'Accept-Encoding': 'zstd, gzip' });
        assert.equal(zs.status, 200);
        assert.equal(zs.headers['content-encoding'], 'zstd');
        assert.ok(zlib.zstdDecompressSync(zs.body).toString('utf8').length > zs.body.length);
      }

      const chunkRes = await rawGet(`${base}${BUILD}chunk-PDHAXXNK.js`, { 'Accept-Encoding': 'gzip' });
      assert.equal(chunkRes.status, 200);
      assert.equal(chunkRes.headers['cache-control'], 'public, max-age=31536000, immutable');
      assert.ok(chunkRes.headers.etag);
      const notMod = await rawGet(`${base}${BUILD}chunk-PDHAXXNK.js`, { 'If-None-Match': chunkRes.headers.etag });
      assert.equal(notMod.status, 304);

      // 4. Only run full WS & role tests once (on readable=0 default mode)
      if (readable === '0') {
        const login = await (await fetch(`${base}/api/login`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account: 'secttest' }),
        })).json();
        const cases = [
          [1, undefined, 0, 152],
          [2, undefined, 0, 148],
          [3, 0, 1, 150], // Cổ Mộ forces female
          [4, 0, 1, 156], // Đào Hoa forces female
        ];
        for (const [party, sentSex, expSex, expBody] of cases) {
          const r = await (await fetch(`${base}/api/role/create`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
            body: JSON.stringify({ name: `Sect${party}`, party, head: 10, sex: sentSex }),
          })).json();
          assert.equal(r.ok, true);
          assert.equal(r.role.sex, expSex, `party ${party} sex`);
          assert.equal(r.role.body, expBody, `party ${party} body`);
        }

        // Legacy WS migration + C2700 -> S2705 + Group B 1108 -> S112 + C713 -> S722
        const legLogin = await (await fetch(`${base}/api/login`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account: 'legacy' }),
        })).json();
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
        const inbox = [];
        ws.on('message', (data) => { for (const f of frames(Buffer.from(data))) inbox.push(f); });
        await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
        const sendF = (id, fn = () => {}) => {
          const w = new Writer(); w.u16(0).i32(id); fn(w);
          const b = w.bytes(); b.writeUInt16BE(b.length); ws.send(b);
        };
        const waitFor = async (id, pred = () => true) => {
          for (let i = 0; i < 60; i++) {
            const hit = inbox.find((f) => f.id === id && pred(f.body));
            if (hit) return hit.body;
            await new Promise((r) => setTimeout(r, 50));
          }
          throw new Error(`timeout waiting for S${id}`);
        };
        sendF(1, (w) => w.u16(0).str(legLogin.token).i32(100001));
        const s101 = await waitFor(101);
        const nameLen = s101.readUInt16BE(4);
        assert.equal(s101.readUInt8(6 + nameLen), 1, 'legacy Đào Hoa migrated to sex=1');
        assert.equal(s101.readInt32BE(7 + nameLen), 156, 'legacy Đào Hoa migrated to body=156');
        sendF(2, (w) => w.i32(20001));
        await waitFor(325);
        // C2700 Đua Top -> S2705
        sendF(2700, (w) => w.u8(2).u16(1));
        const s2705 = await waitFor(2705);
        assert.equal(s2705.readUInt8(0), 2);
        // C713 Synth -> S722 (op 5)
        sendF(713, (w) => w.i16(100).i32(101141).u8(0).u8(0));
        const s722 = await waitFor(722, (b) => b.readUInt8(0) === 5);
        assert.equal(s722.readUInt8(1), 0);
        // Group B 1108 -> S112 dev notice
        inbox.length = 0;
        sendF(1108, (w) => w.i32(1));
        const s112 = await waitFor(112, (b) => b.toString('utf8').includes('Tính năng đang được phát triển'));
        assert.ok(s112);
        ws.close();
      }
    } finally {
      child.kill();
      await new Promise((r) => setTimeout(r, 200));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});

test('v0.3.0 unit: GemMerge C709->S724, Hồng Bao C1165, Đua Top C2700->S2705, Quest 4010->4020', () => {
  // 1. Quest 4010 round-trip & chain 4010 -> 4020
  const defs = require('../data/tasks.json');
  const q4010 = defs.find((d) => d.id === 4010);
  const infoW = new Writer();
  tasksMod.writeInfo(infoW, q4010);
  assert.equal(infoW.bytes().readInt32BE(0), 4010);

  const s20001 = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../resolved-data/scene/20001.json'), 'utf8'));
  const tSent = [];
  const tMod = tasksMod({
    definitions: defs,
    send: (_, id, fn) => { const w = new Writer(); fn(w); tSent.push({ id, b: w.bytes() }); },
    save: () => {},
    scenes: new Map([[20001, s20001]]),
    reward: (r, e, c) => { r.exp = (r.exp || 0) + e; r.copper = (r.copper || 0) + c; },
    onChange: () => {},
    inventory: { grant: () => true, snapshot: () => {} },
  });
  const qr = { id: 1, name: 'Hao', party: 4, level: 1, scene: 20001, x: 85, y: 92, copper: 0, exp: 0 };
  const qws = { role: qr, ready: true };
  assert.equal(tMod.handle(qws, 302, new Writer().i32(1000).i32(4010).bytes()), true);
  assert.equal(tMod.handle(qws, 303, new Writer().i32(1000).i32(4010).bytes()), true);
  assert.equal(tMod.handle(qws, 304, new Writer().i32(1000).i32(4010).bytes()), true);
  assert.ok(qr.tasks.completed[4010], '4010 should be completed');
  assert.ok(tSent.some((p) => p.id === 321 && p.b.readInt32BE(0) === 4020), '4020 should unlock after 4010');

  // 2. GemMerge C709 -> S724 (3 -> 1)
  const gemIds = Object.keys(equipUpgradeMod.cfg.gems.catalog).map(Number).sort((a, b) => a - b);
  const gBase = gemIds.find((id) => equipUpgradeMod.cfg.gems.catalog[id + 1]);
  assert.ok(gBase, 'gem catalog should contain an upgradable gem pair');
  const eSent = [];
  const inv = {
    grant: (r, id, n) => {
      r.inventory.slots.push({ id, slot: 100 + r.inventory.slots.length, count: n });
      return true;
    },
    snapshot: () => {},
  };
  const eq = equipUpgradeMod({
    send: (_, id, fn) => { const w = new Writer(); fn(w); eSent.push({ id, b: w.bytes() }); },
    save: () => {}, refresh: () => {}, inventory: inv,
  });
  const gr = { id: 2, copper: 100000, inventory: { slots: [{ id: gBase, slot: 100, count: 4 }] } };
  eq.handle({ role: gr, ready: true }, 709, new Writer().i16(100).i32(gBase).u8(0).bytes());
  const s724 = eSent.find((p) => p.id === 724)?.b;
  assert.ok(s724, 'C709 should emit S724');
  assert.equal(s724.readUInt8(0), 1);
  assert.equal(s724.readInt32BE(1), gBase + 1);
  assert.equal(s724.readInt16BE(5), 1);
  assert.equal(s724.readInt16BE(13), 1, '1 gem remains from 4');

  // 3. Hồng Bao C1165 claim
  const fSent = [];
  const fr = { id: 3, name: 'Bride', copper: 100, feast: { day: '2026-12-29', dineExp: 0, dineZhenqi: 0, servings: 0, gifts: [{ id: 1, fromName: 'G', level: 1, online: true, copper: 5000 }], cooldowns: {} } };
  const feast = feastMod({
    send: (_, id, fn) => { const w = new Writer(); fn(w); fSent.push({ id, b: w.bytes() }); },
    save: () => {}, roles: () => [fr], reward: (r, _, c) => { r.copper += c; },
  });
  feast.handle({ role: fr, ready: true }, 1165, Buffer.alloc(0));
  assert.equal(fr.copper, 5100);
  assert.equal(fr.feast.gifts[0].claimed, true);
  assert.ok(fSent.some((p) => p.id === 1176));

  // 4. Đua Top ranking handle skips soft-deleted roles
  const rSent = [];
  const rRoles = [
    { id: 10, name: 'AliveHigh', level: 50, copper: 0 },
    { id: 11, name: 'DeletedTop', level: 99, copper: 0, deletedAt: 1234 },
  ];
  const rank = rankingMod({ send: (_, id, fn) => { const w = new Writer(); fn(w); rSent.push({ id, b: w.bytes() }); }, roles: () => rRoles, clients: new Set(), writeItem: () => {}, power: (r) => r.level * 10 });
  assert.equal(rank({ role: rRoles[0] }, 2700, new Writer().u8(1).u16(1).bytes()), true);
  const s2705 = rSent[0].b;
  assert.equal(s2705.readUInt8(16), 1, 'deleted role excluded from Đua Top');
});

test('v0.4.0: Tiền Trang 154 items & icons, Kỳ Ngộ API, cumulative gifts WS, expanded Mall & item effects', { timeout: 30000 }, async () => {
  // 1. Verify catalog integrity: 7 tabs, 154 items, 6 maxLimit=1, 100% local ico_big PNGs & itemDefs
  const ttCat = require('../data/tientrang-catalog.json');
  const invMod = require('../src/gameplay/inventory.cjs');
  const defsById = new Map(invMod.itemDefinitions.map((d) => [d.id, d]));
  const icoDir = path.resolve(__dirname, '../../client/cdn-mct.tepaylink.vn/h5/res/data/ico_big');
  assert.equal(ttCat.tabs.length, 7);
  let total = 0, lim1 = 0;
  for (const tab of ttCat.tabs) {
    for (const it of tab.items) {
      total++;
      if (it.maxLimit === 1) lim1++;
      assert.ok(defsById.has(it.itemId), `TT item ${it.name} (${it.itemId}) missing from defs`);
      assert.ok(fs.existsSync(path.join(icoDir, `ico${it.iconBig}.png`)), `Missing local icon ico${it.iconBig}.png for ${it.name}`);
    }
  }
  assert.equal(total, 154);
  assert.equal(lim1, 6);

  // 2. Unit test item-effects-v2 directly
  const { createItemEffectsV2 } = require('../src/gameplay/item-effects-v2.cjs');
  const addBag = (r, d, n) => {
    r.inventory ||= { pages: 5, slots: [] };
    const ex = r.inventory.slots.find((s) => s.id === d.id && s.slot >= 100);
    if (ex) ex.count += n;
    else r.inventory.slots.push({ slot: 100 + r.inventory.slots.length, id: d.id, count: n });
    return true;
  };
  const notices = [];
  const fx = createItemEffectsV2({
    defById: defsById, add: addBag, send: () => {}, save: () => {},
    stats: () => ({ hp: 1000, mp: 500, atk: 100, def: 50, crit: 10, dodge: 10 }),
    self: () => {}, sheet: () => {}, resources: () => {}, state: () => {},
    rewardFn: (r, e) => { r.exp = (r.exp || 0) + e; },
    onZhenqi: () => {}, random: () => 0,
  });
  const role = { id: 9, level: 60, copper: 0, free: 0, zhenqi: { now: 0, max: 1000000 }, inventory: { pages: 5, slots: [] } };
  const wsStub = { role, ready: true };
  // Đĩnh Sắt (9318) -> +880,000 đồng
  let it = { id: 9318, count: 1 };
  assert.equal(fx.use(wsStub, it, defsById.get(9318), 1, (m) => notices.push(m)), true);
  assert.equal(role.copper, 880000);
  // Chân Khí Đơn-Sử Thi (2082) -> +20,000 chân khí
  it = { id: 2082, count: 1 };
  assert.equal(fx.use(wsStub, it, defsById.get(2082), 1, (m) => notices.push(m)), true);
  assert.equal(role.zhenqi.now, 20000);
  // Đào Thực Tinh Túy (9114) -> +5 tiềm năng
  it = { id: 9114, count: 2 };
  assert.equal(fx.use(wsStub, it, defsById.get(9114), 2, (m) => notices.push(m)), true);
  assert.equal(role.free, 10);
  // Bó Hoa Hồng (7003) -> 60 Hoa Hồng Đỏ (1201)
  it = { id: 7003, count: 1 };
  assert.equal(fx.use(wsStub, it, defsById.get(7003), 1, (m) => notices.push(m)), true);
  assert.equal(role.inventory.slots.find((s) => s.id === 1201)?.count, 60);
  // Túi Đá Quý Loại 6 (707766) & Thông Cam (3400) & Hạt Đơn (30508)
  it = { id: 707766, count: 1 };
  assert.equal(fx.use(wsStub, it, defsById.get(707766), 1, (m) => notices.push(m)), true);
  it = { id: 3400, count: 1 };
  assert.equal(fx.use(wsStub, it, defsById.get(3400), 1, (m) => notices.push(m)), true);
  it = { id: 30508, count: 1 };
  assert.equal(fx.use(wsStub, it, defsById.get(30508), 1, (m) => notices.push(m)), true);
  assert.equal(role.v2Bonuses.hp, 100);

  // 3. Live server integration: Kỳ Ngộ HTTP + Native WS C2642/C2645/C1242 + expanded Mall C840
  const port = 34215;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vlcm-v4-'));
  const child = spawn(process.execPath, ['server/index.cjs'], {
    cwd: path.resolve(__dirname, '../..'),
    env: {
      ...process.env, PORT: String(port),
      STATE_FILE: path.join(tmpDir, 'state.json'),
      CDN_MISS_LOG: path.join(tmpDir, 'misses.json'),
      OFFLINE: '1', OPEN_LOGIN: '1', ADMIN_LOCAL: '1', CLIENT_READABLE: '0',
      MYSQL_URL: '', REDIS_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    let ready = false;
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${base}/healthz`)).ok) { ready = true; break; } } catch {}
      await new Promise((r) => setTimeout(r, 120));
    }
    assert.equal(ready, true, 'v0.4.0 server failed to start');

    // Static assets injected into /choi/
    const choiHtml = await (await fetch(`${base}/choi/`)).text();
    assert.ok(choiHtml.includes('vlcm-kyngo.js'));
    assert.ok(choiHtml.includes('vlcm-kyngo.css'));
    assert.equal((await fetch(`${base}/vlcm-kyngo.js`)).status, 200);
    assert.equal((await fetch(`${base}/vlcm-kyngo.css`)).status, 200);

    // Login + create role + WS connect
    const login = await (await fetch(`${base}/api/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: 'kyngotest' }),
    })).json();
    const created = await (await fetch(`${base}/api/role/create`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
      body: JSON.stringify({ name: 'KyNgoHero', party: 4, head: 30 }),
    })).json();
    const rid = created.role.id;
    const hdr = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` };

    // Redeem VLCM1 (grants +50k gold, +5k locked, +5M copper, +500k exp)
    const gc1 = await (await fetch(`${base}/api/kyngo/gift/code`, { method: 'POST', headers: hdr, body: JSON.stringify({ code: 'VLCM1' }) })).json();
    assert.equal(gc1.ok, true);
    assert.ok(gc1.wallet.gold >= 50000);
    assert.ok(gc1.wallet.locked >= 5000);
    assert.ok(gc1.wallet.copper >= 5000000);
    // Replay blocked
    const gc2 = await fetch(`${base}/api/kyngo/gift/code`, { method: 'POST', headers: hdr, body: JSON.stringify({ code: 'VLCM1' }) });
    assert.equal(gc2.status, 400);

    // Tiền Trang buy: deducts Vé Vàng (locked) FIRST, then Vàng; limit=1 enforced on Hổ Dực (rowId 401)
    const beforeLocked = gc1.wallet.locked;
    const b1 = await (await fetch(`${base}/api/kyngo/tientrang/buy`, { method: 'POST', headers: hdr, body: JSON.stringify({ rowId: 401, count: 1 }) })).json();
    assert.equal(b1.ok, true);
    assert.equal(b1.wallet.locked, beforeLocked - 50, 'should deduct Vé Vàng first');
    const b2 = await fetch(`${base}/api/kyngo/tientrang/buy`, { method: 'POST', headers: hdr, body: JSON.stringify({ rowId: 401, count: 1 }) });
    assert.equal(b2.status, 400, 'maxLimit=1 enforced on Hổ Dực');

    // Buy 10 × Đĩnh Sắt (500 Vàng) to cross Tiêu ngày tier 1 (need 500)
    const b3 = await (await fetch(`${base}/api/kyngo/tientrang/buy`, { method: 'POST', headers: hdr, body: JSON.stringify({ rowId: 915, count: 10 }) })).json();
    assert.equal(b3.ok, true);
    assert.ok(b3.cumulative.spentDay >= 550);

    // Bank deposit & withdraw
    const dep = await (await fetch(`${base}/api/kyngo/bank`, { method: 'POST', headers: hdr, body: JSON.stringify({ action: 'deposit', currency: 'gold', amount: 1000 }) })).json();
    assert.equal(dep.ok, true);
    assert.equal(dep.wallet.bankGold, 1000);
    const wd = await (await fetch(`${base}/api/kyngo/bank`, { method: 'POST', headers: hdr, body: JSON.stringify({ action: 'withdraw', currency: 'gold', amount: 400 }) })).json();
    assert.equal(wd.ok, true);
    assert.equal(wd.wallet.bankGold, 600);

    // Mỗi ngày tích lũy: check-in then claim day 1 milestone
    const sc = await (await fetch(`${base}/api/kyngo/cumulative/sign-check`, { method: 'POST', headers: hdr, body: '{}' })).json();
    assert.equal(sc.ok, true);
    assert.equal(sc.cumulative.signDays, 1);
    const sm1 = await (await fetch(`${base}/api/kyngo/cumulative/sign-claim`, { method: 'POST', headers: hdr, body: JSON.stringify({ day: 1 }) })).json();
    assert.equal(sm1.ok, true);
    assert.equal(sm1.cumulative.signMilestones[0].claimed, true);

    // Native WS checks: S2644/S2647 on C2, C2642->S2643, C2645->S2646, C1242 claim, C840 expanded Mall
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const inbox = [];
    ws.on('message', (data) => { for (const f of frames(Buffer.from(data))) inbox.push(f); });
    await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
    const sendF = (id, fn = () => {}) => {
      const w = new Writer(); w.u16(0).i32(id); fn(w);
      const b = w.bytes(); b.writeUInt16BE(b.length); ws.send(b);
    };
    const waitFor = async (id, pred = () => true) => {
      for (let i = 0; i < 60; i++) {
        const hit = inbox.find((f) => f.id === id && pred(f.body));
        if (hit) return hit.body;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`timeout waiting for S${id}`);
    };
    sendF(1, (w) => w.u16(0).str(login.token).i32(rid));
    await waitFor(102);
    sendF(2, (w) => w.i32(20001));
    const s2644 = await waitFor(2644);
    assert.equal(s2644[0], 1, 'Nạp tích luỹ open');
    const s2647 = await waitFor(2647);
    assert.equal(s2647[0], 1, 'Tích tiêu open');
    assert.equal(s2647[1], 1, 'Tích tiêu red dot on after spending >= 500');
    sendF(2642);
    assert.ok(await waitFor(2643, (b) => b[0] === 1));
    sendF(2645);
    assert.ok(await waitFor(2646));
    // Claim Tiêu ngày tier 1 (line 201, day 0, order 1) via native C1242
    sendF(1242, (w) => w.i32(201).i32(0).i32(1));
    assert.ok(await waitFor(112, (b) => b.toString('utf8').includes('Nhận thưởng Tiêu ngày')));
    // Expanded Mall C840 tab 1 & tab 4 & tab 5
    sendF(840, (w) => w.u8(1).u32(0));
    const tab1 = await waitFor(851, (b) => b[0] === 1);
    assert.ok(tab1.toString('utf8').includes('Thông Cam'), 'Mall tab 1 includes Thông Cam');
    sendF(840, (w) => w.u8(4).u32(0));
    const tab4 = await waitFor(851, (b) => b[0] === 4);
    assert.ok(tab4.toString('utf8').includes('Hạt Đơn'), 'Mall tab 4 includes Hạt Đơn');
    sendF(840, (w) => w.u8(5).u32(0));
    const tab5 = await waitFor(851, (b) => b[0] === 5);
    assert.ok(tab5.toString('utf8').includes('Bùa Đổi Môn Phái'), 'Mall tab 5 includes Bùa Đổi Môn Phái');
    ws.close();
  } finally {
    child.kill();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v0.5.0: 13-tab Kỳ ngộ endpoints, real kyngoBonuses stats, and all 15 merchant NPCs trade properly', { timeout: 60000 }, async () => {
  const itemBuffs = require('../src/gameplay/item-buffs.cjs');
  const invMod = require('../src/gameplay/inventory.cjs');
  const tasksMod = require('../src/gameplay/tasks.cjs');
  const shopsMod = require('../src/data/shops.cjs');

  // 1. Unit check: kyngoBonuses adds real combat stats
  const fakeRole = {
    honhoan: { lv: 10, skill: 80003197, broken: [10], cells: {} },
    luclong: { long: true, dieu: true },
    thienphu: { inlay: [{ he: 1, loai: 2 }, { he: 5, loai: 1 }] },
    kyngo: { honCotInlaid: { 1: true }, hiddenSets: { thancung: true } },
  };
  const kb = itemBuffs.kyngoBonuses(fakeRole);
  assert.equal(kb.atk, 20 + 80 + 20 + 120 + 40 + 128);
  assert.equal(kb.def, 20 + 90 + 128);
  assert.equal(kb.hp, 200 + 150 + 800 + 200 + 1288);
  assert.equal(kb.crit, 10 + 60);

  // 2. Unit check: ALL 15 merchant NPCs across 20001, 20002, 20030 have shopType>0, Giao dịch (kind=1), non-empty goods, and C267 buy
  const allMerchants = [
    [20001, 1010], [20001, 1020], [20001, 1030], [20001, 1040], [20001, 1050],
    [20002, 1090], [20002, 1638], [20002, 1639], [20002, 1640], [20002, 1642],
    [20002, 1647], [20002, 1650], [20002, 1680], [20002, 1739],
    [20030, 1723],
  ];
  const sceneCache = new Map();
  for (const sid of [20001, 20002, 20030]) {
    sceneCache.set(sid, JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../resolved-data/scene/${sid}.json`), 'utf8')));
  }
  const readS320 = (b) => {
    let o = 0;
    const npcId = b.readInt32BE(o); o += 4;
    const icon = b.readInt32BE(o); o += 4;
    const shopType = b.readInt32BE(o); o += 4;
    const fc = b.readUInt8(o); o += 1;
    const funcs = [];
    for (let i = 0; i < fc; i++) {
      const id = b.readInt32BE(o); o += 4;
      const len = b.readUInt16BE(o); o += 2;
      const name = b.toString('utf8', o, o + len); o += len;
      const kind = b.readUInt8(o); o += 1;
      funcs.push({ id, name, kind });
    }
    const tc = b.readUInt8(o); o += 1;
    return { npcId, icon, shopType, funcs, taskCount: tc };
  };
  for (const [sid, npcId] of allMerchants) {
    const npc = sceneCache.get(sid).npcs.find((n) => n.id === npcId);
    assert.ok(npc, `NPC ${npcId} exists in scene ${sid}`);
    const out = [];
    const sendStub = (_, id, fn) => { const w = new Writer(); fn(w); out.push({ id, b: w.bytes() }); };
    const ws = { ready: true, role: { scene: sid, x: npc.x, y: npc.y, level: 100, party: 1, copper: 5000000, inventory: { pages: 4, slots: [] } } };
    const inv = invMod({ send: sendStub, save: () => {}, stats: () => ({}), mana: () => 0, self: () => {}, sheet: () => {}, publisherShops: shopsMod.shops });
    const tks = tasksMod({ send: sendStub, save: () => {}, scenes: sceneCache, reward: () => {}, inventory: inv, onChange: () => {} });
    // C300 via tasks.cjs (must include shopType > 0 AND Giao dịch kind=1 even if quests present)
    const handled = tks.handle(ws, 300, new Writer().i32(npcId).bytes());
    assert.equal(handled, true, `tasks.handle C300 handled merchant ${npcId}`);
    const m320 = readS320(out.find((p) => p.id === 320).b);
    assert.ok(m320.shopType > 0, `NPC ${npcId} shopType > 0`);
    assert.ok(m320.funcs.some((f) => f.kind === 1 && f.name === 'Giao dịch'), `NPC ${npcId} has Giao dịch kind=1`);
    // C266 open shop -> S246 non-empty
    out.length = 0;
    inv.handle(ws, 266, new Writer().i32(npcId).bytes());
    const idx246 = out.findIndex((p) => p.id === 246);
    assert.ok(idx246 >= 0, `NPC ${npcId} sent S246`);
    const s246 = out[idx246].b;
    const count = s246.readUInt16BE(5);
    assert.ok(count > 0, `NPC ${npcId} (${npc.name} [${npc.nickname}]) returned ${count} goods`);
    const goodsIds = [];
    for (let gi = 0; gi < count; gi++) goodsIds.push(s246.readInt32BE(7 + gi * 8));
    if (npcId === 1030) {
      assert.ok(goodsIds.includes(30301), 'Lưu Thủ Nghĩa (1030) MUST sell 30301 Linh Lộ (Quest 4061)');
      assert.ok(out.slice(0, idx246).some((p) => p.id === 240 && p.b.includes(Buffer.from([0, 0, 0x76, 0x5d]))), 'S240 carrying 30301 Linh Lộ emitted BEFORE S246');
    }
    if (npcId === 1090) assert.ok(goodsIds.includes(20005), 'Giả Ý Bính (1090) MUST sell 20005 Đùi Gà Thơm Phức (Quest 5400)');
    if (npcId === 1650) {
      assert.ok(goodsIds.includes(52006), 'Nhiễm Tư Vực (1650) MUST sell real publisher skill book 52006');
      assert.ok(out.slice(0, idx246).some((p) => p.id === 240), 'S240 preloaded before S246 for 1650');
    }
    const firstItemId = s246.readInt32BE(7);
    const firstPrice = s246.readInt32BE(11);
    // C267 buy 1 item -> S247 act=1 & copper deducted
    out.length = 0;
    inv.handle(ws, 267, new Writer().i32(npcId).i32(firstItemId).i32(1).bytes());
    const s247 = out.find((p) => p.id === 247);
    assert.ok(s247, `NPC ${npcId} buy succeeded for item ${firstItemId}`);
    assert.equal(s247.b[0], 1);
    assert.equal(ws.role.copper, 5000000 - firstPrice);
  }

  // 3. Live HTTP server test for all 13 Kỳ ngộ tabs + top-bar icon overlay contract
  const port = 34216;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vlcm-v5-'));
  const child = spawn(process.execPath, ['server/index.cjs'], {
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, PORT: String(port), STATE_FILE: path.join(tmpDir, 'state.json'), CDN_MISS_LOG: path.join(tmpDir, 'misses.json'), OFFLINE: '1', OPEN_LOGIN: '1', ADMIN_LOCAL: '1', MYSQL_URL: '', REDIS_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    let ready = false;
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${base}/healthz`)).ok) { ready = true; break; } } catch {}
      await new Promise((r) => setTimeout(r, 120));
    }
    assert.equal(ready, true);
    // Overlay places Kỳ ngộ in .ev-tai-launcher and does NOT override .ev-nap
    const ov = await (await fetch(`${base}/vlcm-v2-overlay.js`)).text();
    assert.ok(ov.includes('.ev-tai-launcher') && ov.includes('vlcm-kyngo-orb'));
    assert.ok(!ov.includes("document.querySelectorAll('.ev-nap')"));

    const login = await (await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account: 'v5test' }) })).json();
    const hdr = { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` };
    const created = await (await fetch(`${base}/api/role/create`, { method: 'POST', headers: hdr, body: JSON.stringify({ name: 'KyNgoV5', party: 1, head: 10, sex: 0 }) })).json();
    const rid = created.role.id;
    const post = async (p, b = {}) => (await fetch(`${base}${p}`, { method: 'POST', headers: hdr, body: JSON.stringify({ roleId: rid, ...b }) })).json();

    // Seed gold/locked via VLCM1
    const gc = await post('/api/kyngo/gift/code', { code: 'VLCM1' });
    assert.equal(gc.ok, true);
    // Exchange materials (Hồn Nguyên Đơn x2, Ấn Linh Thú x3, Giám Bảo Lệnh x2, Bùa Đổi Môn Phái x1, Mảnh Bí Kíp x1)
    assert.equal((await post('/api/kyngo/exchange', { id: 910066, count: 2 })).ok, true);
    assert.equal((await post('/api/kyngo/exchange', { id: 910071, count: 3 })).ok, true);
    assert.equal((await post('/api/kyngo/exchange', { id: 732267, count: 2 })).ok, true);
    assert.equal((await post('/api/kyngo/exchange', { id: 910065, count: 1 })).ok, true);
    assert.equal((await post('/api/kyngo/exchange', { id: 910076, count: 1 })).ok, true);
    // Ngoại hình (weapon skin)
    const nh = await post('/api/kyngo/ngoaihinh', { kind: 'weapon', value: 102602 });
    assert.equal(nh.ok, true);
    assert.equal(nh.ngoaihinh.weaponSkin, 102602);
    // Đoạn Chiến Thương
    assert.equal((await post('/api/kyngo/dct/join', { side: 'blue' })).ok, true);
    assert.equal((await post('/api/kyngo/dct/action', { move: 'attack' })).ok, true);
    // Điểm danh & Quà online check
    assert.equal((await post('/api/kyngo/cumulative/sign-check')).ok, true);
    assert.equal((await post('/api/kyngo/gift/online-check')).ok, true);
    // Bí kíp exchange
    assert.equal((await post('/api/kyngo/bikip/exchange', { target: 58001 })).ok, true);
    // Hồn Hoàn upgrade +1 -> bonuses.atk > 0
    const hh = await post('/api/kyngo/honhoan/action', { op: 'up' });
    assert.equal(hh.ok, true);
    assert.equal(hh.honhoan.lv, 1);
    assert.ok(hh.bonuses.atk >= 2);
    // Lục Long activate -> +120 atk, +60 crit
    const ll = await post('/api/kyngo/luclong/activate', { kind: 'long' });
    assert.equal(ll.ok, true);
    assert.equal(ll.luclong.long, true);
    assert.ok(ll.bonuses.atk >= 122);
    // Thiên Phú guess -> claim -> inlay
    const tp1 = await post('/api/kyngo/thienphu/action', { op: 'guess' });
    assert.equal(tp1.ok, true);
    const tp2 = await post('/api/kyngo/thienphu/action', { op: 'claim' });
    assert.equal(tp2.ok, true);
    const uid = tp2.thienphu.talents[0].uid;
    assert.equal((await post('/api/kyngo/thienphu/action', { op: 'inlay', uid })).ok, true);
    // Vạn Bảo Các bet & roll
    assert.equal((await post('/api/kyngo/vanbao/bet', { group: 0, amount: 1 })).ok, true);
    const vb = await post('/api/kyngo/vanbao/roll');
    assert.equal(vb.ok, true);
    assert.ok(vb.vanbao.lastResult.gem >= 1 && vb.vanbao.lastResult.gem <= 7);
    // Đổi môn phái (Thiếu Lâm -> Đào Hoa)
    const dp = await post('/api/kyngo/doiphai/change', { party: 4 });
    assert.equal(dp.ok, true);
    assert.equal(dp.role.party, 4);
    assert.equal(dp.role.sex, 1);
    // Thu mua đồ Thần (grant Hổ Dực 119201 via admin API, sell for +200.000 Vàng)
    const adminItem = await (await fetch(`${base}/admin-api/roles/${rid}/item-add`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-VLCM-Admin': '1' }, body: JSON.stringify({ itemId: 119201, count: 1 }) })).json();
    assert.equal(adminItem.ok, true);
    const stBefore = await (await fetch(`${base}/api/kyngo/state?roleId=${rid}`, { headers: hdr })).json();
    assert.ok(stBefore.thumua.eligible.length >= 1);
    const slot = stBefore.thumua.eligible[0].slot;
    const goldBefore = stBefore.wallet.gold;
    const tm = await post('/api/kyngo/thumua/sell', { slot });
    assert.equal(tm.ok, true);
    assert.equal(tm.wallet.gold, goldBefore + 200000);
  } finally {
    child.kill();
    await new Promise((r) => setTimeout(r, 200));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
