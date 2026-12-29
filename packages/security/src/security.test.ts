import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  AuditLogger,
  EconomyError,
  EconomyLedger,
  HmacPowCaptchaVerifier,
  MemoryLockManager,
  MemoryRateLimitStore,
  SlidingWindowRateLimiter,
  TokenBucket,
  countLeadingZeroBits,
  createEcdhKeyPair,
  deriveSessionAssetKey,
  generateManifestKeyPair,
  hashPassword,
  issueTicketV1,
  redactSensitive,
  signManifest,
  validatePassword,
  validateUsername,
  verifyManifest,
  verifyPassword,
  verifyTicketV1,
} from './index.js';

test('scrypt password hashing & username/password policy', async () => {
  assert.equal(validateUsername('Hao_2026').ok, true);
  assert.equal(validateUsername('ab').ok, false);
  assert.equal(validateUsername('bad name!').ok, false);
  assert.equal(validatePassword('hao2026@pass', 'hao2026').ok, false);
  assert.equal(validatePassword('StrongPass!2026', 'hao2026').ok, true);

  const hash = await hashPassword('StrongPass!2026');
  assert.ok(hash.startsWith('scrypt$32768$8$1$'));
  assert.equal(await verifyPassword('StrongPass!2026', hash), true);
  assert.equal(await verifyPassword('WrongPass!2026', hash), false);
});

test('v1 HMAC ticket verifies, rejects tamper, and rejects expiry', () => {
  const secret = 'super-secret-ticket-key-at-least-32-chars';
  const now = 1_700_000_000_000;
  const { ticket } = issueTicketV1({ accountId: 42, account: 'hao2026', serverId: 1 }, secret, 60_000, now);
  const ok = verifyTicketV1(ticket, secret, now + 10_000);
  assert.equal(ok?.account, 'hao2026');
  assert.equal(ok?.accountId, 42);
  assert.equal(verifyTicketV1(ticket, secret, now + 61_000), null);
  assert.equal(verifyTicketV1(ticket.slice(0, -1) + (ticket.endsWith('0') ? '1' : '0'), secret, now), null);
});

test('ECDH P-256 + HKDF-SHA256 agrees on identical session key', () => {
  const server = createEcdhKeyPair();
  const client = createEcdhKeyPair();
  const { key: serverKey, saltB64 } = deriveSessionAssetKey(server.privateKeyPem, client.publicKeySpkiB64);
  const { key: clientKey } = deriveSessionAssetKey(
    client.privateKeyPem,
    server.publicKeySpkiB64,
    Buffer.from(saltB64, 'base64'),
  );
  assert.equal(serverKey.length, 32);
  assert.deepEqual(serverKey, clientKey);
});

test('Ed25519 manifest signing detects 1-byte tampering', () => {
  const kp = generateManifestKeyPair();
  const manifest = { version: 'v2', files: [{ path: 'a.vres', sha256: 'abc123' }] };
  const sig = signManifest(manifest, kp.privateKeyPem);
  assert.equal(verifyManifest(manifest, sig, kp.publicKeyPem), true);
  assert.equal(
    verifyManifest({ version: 'v2', files: [{ path: 'a.vres', sha256: 'abc124' }] }, sig, kp.publicKeyPem),
    false,
  );
});

test('sliding window rate limiter & token bucket enforce caps', async () => {
  const limiter = new SlidingWindowRateLimiter(new MemoryRateLimitStore());
  const t0 = 1_000_000;
  assert.equal((await limiter.consume('ip:1', 1000, 2, t0)).allowed, true);
  assert.equal((await limiter.consume('ip:1', 1000, 2, t0 + 100)).allowed, true);
  const blocked = await limiter.consume('ip:1', 1000, 2, t0 + 200);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal((await limiter.consume('ip:1', 1000, 2, t0 + 1100)).allowed, true);

  const tb = new TokenBucket(10, 2, t0);
  assert.equal(tb.allow(1, t0), true);
  assert.equal(tb.allow(1, t0), true);
  assert.equal(tb.allow(1, t0), false);
  assert.equal(tb.allow(1, t0 + 200), true);
});

test('EconomyLedger prevents race conditions, negative balances, and dupes across 20 concurrent debits', async () => {
  const balances = new Map<string, number>([
    ['1:copper', 1000],
    ['2:copper', 0],
  ]);
  const wallet = {
    getBalance: (roleId: number, currency: string) => balances.get(`${roleId}:${currency}`) ?? 0,
    setBalance: (roleId: number, currency: string, next: number) => { balances.set(`${roleId}:${currency}`, next); },
  };
  const ledger = new EconomyLedger(new MemoryLockManager(), wallet, 1);

  // Fire 20 concurrent debits of 100 copper each from a 1000 balance -> exactly 10 succeed!
  const tasks = Array.from({ length: 20 }, (_, i) =>
    ledger
      .mutate({ idempotencyKey: `tx-${i}`, roleId: 1, currency: 'copper', delta: -100, reason: 'shop_buy' })
      .then(() => 'ok')
      .catch((err) => (err instanceof EconomyError ? err.code : 'err')),
  );
  const results = await Promise.all(tasks);
  assert.equal(results.filter((r) => r === 'ok').length, 10);
  assert.equal(results.filter((r) => r === 'INSUFFICIENT_FUNDS').length, 10);
  assert.equal(wallet.getBalance(1, 'copper'), 0);

  // Idempotency replay test on transfer
  wallet.setBalance(1, 'copper', 500);
  const [r1, r2] = await Promise.all([
    ledger.transfer({ idempotencyKey: 'xfer-1', fromRoleId: 1, toRoleId: 2, currency: 'copper', amount: 200, reason: 'trade' }),
    ledger.transfer({ idempotencyKey: 'xfer-1', fromRoleId: 1, toRoleId: 2, currency: 'copper', amount: 200, reason: 'trade' }),
  ]);
  assert.equal(r1.duplicate || r2.duplicate, true);
  assert.equal(wallet.getBalance(1, 'copper'), 300);
  assert.equal(wallet.getBalance(2, 'copper'), 200);
});

test('HmacPowCaptchaVerifier issues, verifies once, and rejects replay', async () => {
  const verifier = new HmacPowCaptchaVerifier('pow-test-secret-0123456789', 8);
  const ch = verifier.issueChallenge();
  assert.ok(ch.nonce && ch.exp && ch.sig);
  let sol = 0;
  while (true) {
    const digest = createHash('sha256').update(`${ch.nonce}:${sol}`).digest();
    if (countLeadingZeroBits(digest) >= (ch.difficulty ?? 8)) break;
    sol++;
  }
  const token = `${ch.nonce}.${ch.exp}.${ch.sig}.${sol}`;
  assert.equal(await verifier.verify(token), true);
  assert.equal(await verifier.verify(token), false); // replay blocked
});

test('AuditLogger redacts sensitive fields recursively', () => {
  const logger = new AuditLogger();
  const ev = logger.log('login', 'hao2026', {
    password: 'secret',
    nested: { authorization: 'Bearer abc', ticket: 'v1.xxx', safe: 'ok' },
  });
  const red = redactSensitive(ev.details) as { password: string; nested: { authorization: string; ticket: string; safe: string } };
  assert.equal(red.password, '[REDACTED]');
  assert.equal(red.nested.authorization, '[REDACTED]');
  assert.equal(red.nested.ticket, '[REDACTED]');
  assert.equal(red.nested.safe, 'ok');
});
