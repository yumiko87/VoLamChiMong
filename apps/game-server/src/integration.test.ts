import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import WebSocket from 'ws';
import {
  AttackFlags,
  C2S,
  KickReason,
  PacketReader,
  S2C,
  decodeFrames,
  encodeFrame,
} from '@vlcm/protocol';
import { countLeadingZeroBits, createEcdhKeyPair, deriveSessionAssetKey } from '@vlcm/security';
import { startUnifiedServer } from './dev-all.js';

function solvePow(nonce: string, difficulty: number): number {
  let sol = 0;
  while (true) {
    const d = createHash('sha256').update(`${nonce}:${sol}`).digest();
    if (countLeadingZeroBits(d) >= difficulty) return sol;
    sol++;
  }
}

function connectWs(url: string): Promise<{
  ws: WebSocket;
  frames: Array<{ id: number; body: Uint8Array }>;
  waitFor(id: number, timeoutMs?: number): Promise<{ id: number; body: Uint8Array }>;
  waitClose(timeoutMs?: number): Promise<{ code: number; reason: string }>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const frames: Array<{ id: number; body: Uint8Array }> = [];
    const waiters: Array<{ id: number; cb: (f: { id: number; body: Uint8Array }) => void }> = [];

    ws.on('message', (data) => {
      const buf = Buffer.isBuffer(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data as ArrayBuffer);
      for (const f of decodeFrames(buf)) {
        frames.push(f);
        const idx = waiters.findIndex((w) => w.id === f.id);
        if (idx >= 0) {
          const w = waiters.splice(idx, 1)[0]!;
          w.cb(f);
        }
      }
    });

    ws.once('open', () => {
      resolve({
        ws,
        frames,
        waitFor(id, timeoutMs = 4000) {
          const existing = frames.find((f) => f.id === id);
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error(`Timed out waiting for S2C ${id}`)), timeoutMs);
            waiters.push({
              id,
              cb: (f) => {
                clearTimeout(t);
                res(f);
              },
            });
          });
        },
        waitClose(timeoutMs = 4000) {
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error('Timed out waiting for close')), timeoutMs);
            ws.once('close', (code, reason) => {
              clearTimeout(t);
              res({ code, reason: reason.toString('utf8') });
            });
          });
        },
      });
    });
    ws.once('error', reject);
  });
}

test('full end-to-end: auth + PoW + 4 channels + single-use ticket + ECDH + soft-delete + WS gameplay + anti-cheat + S114 + admin guard', async () => {
  const srv = await startUnifiedServer({
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: '0',
    STATE_FILE: '',
    CAPTCHA_PROVIDER: 'pow',
    CAPTCHA_POW_DIFFICULTY: '8',
    TICKET_HMAC_SECRET: 'integration-test-hmac-secret-32-chars!!',
    ADMIN_TOKEN: 'admin-super-secret-token-at-least-32-chars!!',
    ADMIN_LOCAL: '0',
    ADMIN_REMOTE: '0',
  });

  const base = `http://127.0.0.1:${srv.port}`;
  try {
    // 1) /api/info hides GM flags
    const infoRes = await fetch(`${base}/api/info`);
    const info = (await infoRes.json()) as Record<string, unknown>;
    assert.equal(info.ok, true);
    assert.equal(info.protoVersion, 3);
    assert.equal('gm' in info, false);
    assert.equal('gmTools' in info, false);

    // 2) PoW CAPTCHA + Register
    const chRes = await fetch(`${base}/api/captcha/challenge`);
    const { challenge } = (await chRes.json()) as { challenge: { nonce: string; difficulty: number; exp: number; sig: string } };
    const sol = solvePow(challenge.nonce, challenge.difficulty);
    const captchaToken = `${challenge.nonce}.${challenge.exp}.${challenge.sig}.${sol}`;

    const regRes = await fetch(`${base}/lapi/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: 'testplayer', password: 'SafePassword!99', captchaToken }),
    });
    assert.equal(regRes.status, 201);

    // 3) Portal login -> 4 channels -> single-use v1 ticket
    const loginRes = await fetch(`${base}/lapi/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: 'testplayer', password: 'SafePassword!99' }),
    });
    const loginData = (await loginRes.json()) as { ok: boolean; token: string; servers: Array<{ channels: unknown[] }> };
    assert.equal(loginData.ok, true);
    assert.equal(loginData.servers[0]!.channels.length, 4);

    const tickRes = await fetch(`${base}/lapi/ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginData.token}` },
      body: JSON.stringify({ server: 1 }),
    });
    const { ticket } = (await tickRes.json()) as { ticket: string };
    assert.ok(ticket.startsWith('v1.'));

    // 4) Redeem ticket on /server/1/api/login & verify replay rejection
    const gameLogin = await fetch(`${base}/server/1/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
    });
    assert.equal(gameLogin.status, 200);
    const gData = (await gameLogin.json()) as { token: string; channels: unknown[]; ws: string };
    assert.equal(gData.channels.length, 4);

    const replay = await fetch(`${base}/server/1/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
    });
    assert.equal(replay.status, 401);

    // 5) ECDH P-256 + HKDF-SHA256 session asset key exchange
    const clientEcdh = createEcdhKeyPair();
    const dkRes = await fetch(`${base}/api/v2/data-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gData.token}` },
      body: JSON.stringify({ clientPublicKeySpkiB64: clientEcdh.publicKeySpkiB64 }),
    });
    const dk = (await dkRes.json()) as { ok: boolean; serverPublicKeySpkiB64: string; saltB64: string };
    assert.equal(dk.ok, true);
    const clientKey = deriveSessionAssetKey(
      clientEcdh.privateKeyPem,
      dk.serverPublicKeySpkiB64,
      Buffer.from(dk.saltB64, 'base64'),
    ).key;
    assert.deepEqual(clientKey, srv.portal.getSessionAssetKey(gData.token));

    // 6) Role create, soft-delete, restore
    const createRes = await fetch(`${base}/api/role/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gData.token}` },
      body: JSON.stringify({ name: 'KiếmVương', sect: 4, head: 3, sex: 1 }),
    });
    const { role } = (await createRes.json()) as { role: { id: number } };
    assert.ok(role.id > 0);

    const delRes = await fetch(`${base}/api/role/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gData.token}` },
      body: JSON.stringify({ roleId: role.id }),
    });
    assert.equal(delRes.status, 200);
    const restoreRes = await fetch(`${base}/api/role/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gData.token}` },
      body: JSON.stringify({ roleId: role.id }),
    });
    assert.equal(restoreRes.status, 200);

    // 7) WS binary connect, Hello, EnterScene, SceneReady
    const c1 = await connectWs(`ws://127.0.0.1:${srv.port}${gData.ws}`);
    c1.ws.send(encodeFrame(C2S.Hello, (w) => w.str(gData.token).u32(role.id)));
    await c1.waitFor(S2C.Welcome);
    await c1.waitFor(S2C.EnterScene);
    c1.ws.send(encodeFrame(C2S.SceneReady, (w) => w.u32(20001)));
    await c1.waitFor(S2C.SelfAttr);

    // 8) Normal Walk & Meditation
    c1.ws.send(encodeFrame(C2S.Walk, (w) => w.i16(32).i16(32).u8(1).u8(3))); // 1 step East
    await c1.waitFor(S2C.EntityWalk);
    c1.ws.send(encodeFrame(C2S.Sit, (w) => w.u8(1)));
    await c1.waitFor(S2C.EntityLook);

    // 9) Chat broadcast
    c1.ws.send(encodeFrame(C2S.Chat, (w) => w.u8(2).str('Xin chào giang hồ!')));
    const chatFrame = await c1.waitFor(S2C.Chat);
    assert.ok(new PacketReader(chatFrame.body).u8() === 2);

    // 10) Shop Buy via EconomyLedger (10000 -> 9920)
    c1.ws.send(encodeFrame(C2S.BuyItem, (w) => w.u32(101).u16(1).str('buy-test-1')));
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(srv.portal.store.getRoleById(role.id)?.copper, 9920);

    // 11) Cast combat skill on a nearby monster
    const mob = [...srv.gateway.ctx.monsters.values()].find((m) => m.alive && m.scene === 20001)!;
    // Place player next to mob server-side for deterministic attack range
    const pState = srv.gateway.ctx.clients.get(role.id)!;
    pState.role.x = mob.x - 1;
    pState.role.y = mob.y;
    pState.walkState.x = mob.x - 1;
    pState.walkState.y = mob.y;
    c1.ws.send(encodeFrame(C2S.Cast, (w) => w.u32(4001).u32(mob.id).i16(mob.x).i16(mob.y)));
    const atkFrame = await c1.waitFor(S2C.Attack);
    const atkReader = new PacketReader(atkFrame.body);
    assert.equal(atkReader.u32(), role.id);
    assert.equal(atkReader.u32(), mob.id);
    atkReader.i32(); // skill
    assert.ok(atkReader.i32() > 0); // dmg
    const flags = atkReader.u8();
    assert.ok((flags & AttackFlags.Miss) === 0);

    // 12) Duplicate login -> old socket receives S114 Kick
    const c2 = await connectWs(`ws://127.0.0.1:${srv.port}${gData.ws}`);
    c2.ws.send(encodeFrame(C2S.Hello, (w) => w.str(gData.token).u32(role.id)));
    const kickFrame = await c1.waitFor(S2C.Kick);
    assert.equal(new PacketReader(kickFrame.body).str(), KickReason.DuplicateLogin);
    const c1Close = await c1.waitClose();
    assert.equal(c1Close.code, 1008);

    // 13) Malformed packet closes socket with 1002
    c2.ws.send(encodeFrame(C2S.Attack, new Uint8Array(2))); // should be 6 bytes
    const c2Close = await c2.waitClose();
    assert.equal(c2Close.code, 1002);

    // 14) Admin API CSRF & Bearer token guards
    const adminNoCsrf = await fetch(`${base}/admin-api/audit`);
    assert.equal(adminNoCsrf.status, 403);
    const adminBadTok = await fetch(`${base}/admin-api/audit`, {
      headers: { 'X-VLCM-Admin': '1', Authorization: 'Bearer wrong' },
    });
    assert.equal(adminBadTok.status, 401);
    const adminOk = await fetch(`${base}/admin-api/audit`, {
      headers: { 'X-VLCM-Admin': '1', Authorization: 'Bearer admin-super-secret-token-at-least-32-chars!!' },
    });
    assert.equal(adminOk.status, 200);
  } finally {
    await srv.close();
  }
});
