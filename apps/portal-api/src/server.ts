import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import {
  PLAYABLE_SECTS,
  SECT_NAMES,
  type ApiInfo,
  type ChannelInfo,
  type RoleRecord,
  type ServerInfo,
} from '@vlcm/protocol';
import {
  AuditLogger,
  DevNoopCaptchaVerifier,
  HmacPowCaptchaVerifier,
  MemoryRateLimitStore,
  SlidingWindowRateLimiter,
  TurnstileCaptchaVerifier,
  createEcdhKeyPair,
  deriveSessionAssetKey,
  generateOpaqueToken,
  hashPassword,
  issueTicketV1,
  validatePassword,
  validateUsername,
  verifyPassword,
  verifyTicketV1,
  type CaptchaVerifier,
} from '@vlcm/security';
import type { PortalConfig } from './config.js';
import { sendJson } from './compression.js';
import { createDefaultRoleStats, type PortalStore, type SessionStore } from './store.js';

const MAX_BODY_BYTES = 64 * 1024;
const REGISTER_LIMIT_PER_HOUR = 5;
const LOGIN_LIMIT_PER_ACCT_IP = 10;
const LOGIN_LIMIT_PER_IP = 60;
const FIFTEEN_MIN_MS = 15 * 60_000;
const ONE_HOUR_MS = 60 * 60_000;

export function getClientIp(req: IncomingMessage): string {
  const remote = req.socket.remoteAddress ?? 'unknown';
  const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (isLoopback) {
    const xRealIp = req.headers['x-real-ip'];
    if (typeof xRealIp === 'string' && xRealIp.length > 0 && xRealIp.length <= 64) {
      return xRealIp.trim();
    }
  }
  return remote;
}

export async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += b.byteLength;
    if (total > MAX_BODY_BYTES) {
      throw new Error('BODY_TOO_LARGE');
    }
    chunks.push(b);
  }
  if (total === 0) return {};
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('BODY_NOT_OBJECT');
  }
  return parsed as Record<string, unknown>;
}

function extractBearer(req: IncomingMessage, body: Record<string, unknown>): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const tok = auth.slice(7).trim();
    if (tok.length > 0) return tok;
  }
  if (typeof body.token === 'string' && body.token.length > 0) {
    return body.token;
  }
  return null;
}

function sanitizeRoleName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'Tên nhân vật không hợp lệ.' };
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 18) {
    return { ok: false, error: 'Tên nhân vật phải dài 3–18 ký tự.' };
  }
  if (/[<>'"`\\]/.test(name)) {
    return { ok: false, error: 'Tên nhân vật chứa ký tự không được phép.' };
  }
  return { ok: true, name };
}

function sectStarterSkill(sect: number): number {
  switch (sect) {
    case 1: return 1001; // Thiếu Lâm: La Hán Quyền
    case 2: return 2001; // Toàn Chân: Nhất Khí Hóa Tam Thanh
    case 3: return 3001; // Cổ Mộ: Ngọc Nữ Tâm Kinh
    case 4: return 4001; // Đào Hoa: Phân Hoa Phất Liễu
    default: return 1001;
  }
}

export interface PortalDeps {
  config: PortalConfig;
  store: PortalStore;
  sessions: SessionStore;
  audit?: AuditLogger;
  rateLimiter?: SlidingWindowRateLimiter;
  captcha?: CaptchaVerifier;
  isDraining?: () => boolean;
}

export class PortalHandler {
  readonly config: PortalConfig;
  readonly store: PortalStore;
  readonly sessions: SessionStore;
  readonly audit: AuditLogger;
  readonly rateLimiter: SlidingWindowRateLimiter;
  readonly captcha: CaptchaVerifier;
  private readonly isDraining: () => boolean;
  private readonly serverEcdh = createEcdhKeyPair();
  private readonly sessionAssetKeys = new Map<string, Buffer>();

  constructor(deps: PortalDeps) {
    this.config = deps.config;
    this.store = deps.store;
    this.sessions = deps.sessions;
    this.audit = deps.audit ?? new AuditLogger();
    this.rateLimiter = deps.rateLimiter ?? new SlidingWindowRateLimiter(new MemoryRateLimitStore());
    this.captcha =
      deps.captcha ??
      (this.config.captchaProvider === 'turnstile'
        ? new TurnstileCaptchaVerifier(this.config.turnstileSecret)
        : this.config.captchaProvider === 'pow'
          ? new HmacPowCaptchaVerifier(this.config.ticketHmacSecret, this.config.powDifficulty)
          : new DevNoopCaptchaVerifier());
    this.isDraining = deps.isDraining ?? (() => false);
  }

  getSessionAssetKey(token: string): Buffer | undefined {
    return this.sessionAssetKeys.get(token);
  }

  private async buildChannels(): Promise<ChannelInfo[]> {
    const out: ChannelInfo[] = [];
    for (let i = 1; i <= this.config.channelCount; i++) {
      const online = await this.sessions.getChannelOnline(i);
      const ratio = online / this.config.channelCapacity;
      const status = ratio >= 0.85 ? 3 : ratio >= 0.5 ? 2 : 1;
      out.push({
        id: i,
        name: `Kênh ${i}`,
        capacity: this.config.channelCapacity,
        online,
        status,
        ws: `/server/${this.config.serverId}/ws?ch=${i}`,
      });
    }
    return out;
  }

  private async buildServers(): Promise<ServerInfo[]> {
    const channels = await this.buildChannels();
    const online = channels.reduce((sum, c) => sum + c.online, 0);
    return [
      {
        id: this.config.serverId,
        no: 1,
        name: this.config.serverName,
        status: 1,
        capacity: this.config.channelCapacity * this.config.channelCount,
        online,
        http: `/server/${this.config.serverId}`,
        ws: `/server/${this.config.serverId}/ws`,
        game: '/choi/',
        channels,
      },
    ];
  }

  private serializeRoleSummary(role: RoleRecord) {
    return {
      id: role.id,
      name: role.name,
      sect: role.sect,
      sectName: SECT_NAMES[role.sect] ?? 'Thiếu Lâm',
      head: role.head,
      sex: role.sex,
      level: role.level,
      scene: role.scene,
      x: role.x,
      y: role.y,
      copper: role.copper,
      gold: role.gold,
      boundGold: role.boundGold,
      deletedAt: role.deletedAt,
      updatedAt: role.updatedAt,
    };
  }

  /**
   * Handles /lapi/*, /api/*, /server/:id/api/* and /healthz.
   * Returns true if the request was handled.
   */
  async handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname;
    const method = (req.method ?? 'GET').toUpperCase();

    if (this.config.allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', this.config.allowedOrigin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-VLCM-Admin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }

    // Security header baseline
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');

    if (path === '/healthz') {
      const ip = req.socket.remoteAddress ?? '';
      const isLoopback = ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
      if (!isLoopback && this.config.nodeEnv === 'production') {
        await sendJson(req, res, 403, { ok: false, error: 'Forbidden' });
        return true;
      }
      const healthy = !this.isDraining() && this.store.stateInfo.error === null;
      await sendJson(req, res, healthy ? 200 : 503, {
        ok: healthy,
        draining: this.isDraining(),
        storage: this.store.storageKind,
        persistence: this.store.stateInfo,
      });
      return true;
    }

    // Normalize /server/:id/api/* -> /api/*
    const serverApiMatch = path.match(/^\/server\/\d+\/api(\/.*)$/);
    const normPath = serverApiMatch ? `/api${serverApiMatch[1]}` : path;

    if (!normPath.startsWith('/api/') && !normPath.startsWith('/lapi/')) {
      return false;
    }

    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return true;
    }

    if (this.isDraining()) {
      await sendJson(req, res, 503, { ok: false, error: 'Máy chủ đang bảo trì.' });
      return true;
    }

    const ip = getClientIp(req);

    // Public info endpoint — deliberately omits GM flags (fixing 42.96.16.138 leak)
    if (normPath === '/api/info' && method === 'GET') {
      const info: ApiInfo = {
        ok: true,
        now: Date.now(),
        dataVersion: this.config.dataVersion,
        protoVersion: this.config.protoVersion,
      };
      await sendJson(req, res, 200, info);
      return true;
    }

    if (normPath === '/api/captcha/challenge' && method === 'GET') {
      const challenge = this.captcha.issueChallenge?.() ?? { provider: this.captcha.provider };
      await sendJson(req, res, 200, { ok: true, challenge });
      return true;
    }

    if ((normPath === '/lapi/servers' || normPath === '/api/servers') && method === 'GET') {
      const servers = await this.buildServers();
      await sendJson(req, res, 200, { ok: true, servers, last: servers[0]?.id ?? this.config.serverId });
      return true;
    }

    if (method !== 'POST') {
      await sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return true;
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'BAD_JSON';
      await sendJson(req, res, msg === 'BODY_TOO_LARGE' ? 413 : 400, { ok: false, error: msg });
      return true;
    }

    // Register
    if (normPath === '/lapi/register' || normPath === '/api/register') {
      const rl = await this.rateLimiter.consume(`reg:ip:${ip}`, ONE_HOUR_MS, REGISTER_LIMIT_PER_HOUR);
      if (!rl.allowed) {
        await sendJson(req, res, 429, { ok: false, error: 'Quá nhiều lượt đăng ký, vui lòng thử lại sau.' }, {
          'Retry-After': String(rl.retryAfterSec),
        });
        return true;
      }

      const captchaOk = await this.captcha.verify(
        typeof body.captchaToken === 'string' ? body.captchaToken : undefined,
        ip,
      );
      if (!captchaOk) {
        await sendJson(req, res, 400, { ok: false, error: 'Xác thực chống bot không hợp lệ.' });
        return true;
      }

      const userCheck = validateUsername(String(body.account ?? body.username ?? ''));
      if (!userCheck.ok) {
        await sendJson(req, res, 400, { ok: false, error: userCheck.error });
        return true;
      }
      const passCheck = validatePassword(String(body.password ?? ''), userCheck.username);
      if (!passCheck.ok) {
        await sendJson(req, res, 400, { ok: false, error: passCheck.error });
        return true;
      }
      if (this.store.getAccountByUsername(userCheck.username)) {
        await sendJson(req, res, 409, { ok: false, error: 'Tên tài khoản đã tồn tại.' });
        return true;
      }
      const hash = await hashPassword(String(body.password));
      const acc = await this.store.createAccount(userCheck.username, hash);
      this.audit.log('register', acc.username, { accountId: acc.id }, { ip });
      await sendJson(req, res, 201, { ok: true, account: acc.username, accountId: acc.id });
      return true;
    }

    // Portal login (password or remember token)
    if (normPath === '/lapi/login') {
      const ipRl = await this.rateLimiter.consume(`login:ip:${ip}`, FIFTEEN_MIN_MS, LOGIN_LIMIT_PER_IP);
      if (!ipRl.allowed) {
        await sendJson(req, res, 429, { ok: false, error: 'Quá nhiều lần đăng nhập, vui lòng đợi.' }, {
          'Retry-After': String(ipRl.retryAfterSec),
        });
        return true;
      }

      if (typeof body.remember === 'string' && body.remember.length === 64) {
        const rem = await this.sessions.get(body.remember);
        if (!rem || rem.kind !== 'remember') {
          await sendJson(req, res, 401, { ok: false, error: 'Token ghi nhớ không hợp lệ.' });
          return true;
        }
        const acc = this.store.getAccountById(rem.accountId);
        if (!acc || acc.lockedAt !== null) {
          await sendJson(req, res, 403, { ok: false, error: 'Tài khoản đã bị khoá hoặc không tồn tại.' });
          return true;
        }
        const portalToken = generateOpaqueToken(16); // 32 hex
        await this.sessions.set(portalToken, {
          kind: 'portal',
          accountId: acc.id,
          account: acc.username,
          expiresAt: Date.now() + this.config.sessionTtlMs,
        });
        const servers = await this.buildServers();
        await sendJson(req, res, 200, { ok: true, token: portalToken, account: acc.username, servers });
        return true;
      }

      const username = String(body.account ?? body.username ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      const acctRl = await this.rateLimiter.consume(`login:${username}:${ip}`, FIFTEEN_MIN_MS, LOGIN_LIMIT_PER_ACCT_IP);
      if (!acctRl.allowed) {
        await sendJson(req, res, 429, { ok: false, error: 'Tạm khoá đăng nhập do thử sai quá nhiều lần.' }, {
          'Retry-After': String(acctRl.retryAfterSec),
        });
        return true;
      }

      const acc = this.store.getAccountByUsername(username);
      const valid = acc ? await verifyPassword(password, acc.passwordHash) : false;
      if (!acc || !valid) {
        this.audit.log('login_failed', username || 'unknown', {}, { level: 'security', ip });
        await sendJson(req, res, 401, { ok: false, error: 'Sai tài khoản hoặc mật khẩu.' });
        return true;
      }
      if (acc.lockedAt !== null) {
        this.audit.log('login_blocked_locked', acc.username, {}, { level: 'security', ip });
        await sendJson(req, res, 403, { ok: false, error: 'Tài khoản đã bị khoá.' });
        return true;
      }

      const portalToken = generateOpaqueToken(16); // 32 hex
      await this.sessions.set(portalToken, {
        kind: 'portal',
        accountId: acc.id,
        account: acc.username,
        expiresAt: Date.now() + this.config.sessionTtlMs,
      });

      let rememberToken: string | undefined;
      if (body.remember === true) {
        rememberToken = generateOpaqueToken(32); // 64 hex
        await this.sessions.set(rememberToken, {
          kind: 'remember',
          accountId: acc.id,
          account: acc.username,
          expiresAt: Date.now() + this.config.rememberTtlMs,
        });
      }
      this.audit.log('login_ok', acc.username, { accountId: acc.id }, { ip });
      const servers = await this.buildServers();
      await sendJson(req, res, 200, {
        ok: true,
        token: portalToken,
        remember: rememberToken,
        account: acc.username,
        servers,
      });
      return true;
    }

    if (normPath === '/lapi/forget' || normPath === '/lapi/logout' || normPath === '/api/logout') {
      const tok = extractBearer(req, body);
      if (tok) {
        await this.sessions.del(tok);
        this.sessionAssetKeys.delete(tok);
      }
      await sendJson(req, res, 200, { ok: true });
      return true;
    }

    // Issue single-use v1 ticket
    if (normPath === '/lapi/ticket' || normPath === '/api/ticket') {
      const tok = extractBearer(req, body);
      const sess = tok ? await this.sessions.get(tok) : null;
      if (!sess || (sess.kind !== 'portal' && sess.kind !== 'game')) {
        await sendJson(req, res, 401, { ok: false, error: 'Chưa đăng nhập portal.' });
        return true;
      }
      const acc = this.store.getAccountById(sess.accountId);
      if (!acc || acc.lockedAt !== null) {
        await sendJson(req, res, 403, { ok: false, error: 'Tài khoản bị khoá.' });
        return true;
      }
      const serverId = Number(body.server ?? this.config.serverId);
      const { ticket } = issueTicketV1(
        { accountId: acc.id, account: acc.username, serverId },
        this.config.ticketHmacSecret,
        this.config.ticketTtlMs,
      );
      const servers = await this.buildServers();
      await sendJson(req, res, 200, { ok: true, ticket, server: servers[0] });
      return true;
    }

    if (normPath === '/lapi/resolve') {
      const ticket = typeof body.ticket === 'string' ? body.ticket : '';
      const payload = verifyTicketV1(ticket, this.config.ticketHmacSecret);
      if (!payload) {
        await sendJson(req, res, 401, { ok: false, error: 'Ticket không hợp lệ hoặc đã hết hạn.' });
        return true;
      }
      await sendJson(req, res, 200, { ok: true, account: payload.account, serverId: payload.serverId, exp: payload.exp });
      return true;
    }

    // Game login: redeem single-use ticket (or OPEN_LOGIN=1 in dev/test only)
    if (normPath === '/api/login') {
      let accountId: number;
      let account: string;

      if (typeof body.ticket === 'string' && body.ticket.length > 0) {
        const payload = verifyTicketV1(body.ticket, this.config.ticketHmacSecret);
        if (!payload) {
          await sendJson(req, res, 401, { ok: false, error: 'Ticket không hợp lệ hoặc đã hết hạn.' });
          return true;
        }
        const firstUse = await this.sessions.consumeTicket(payload.id, this.config.ticketTtlMs);
        if (!firstUse) {
          this.audit.log('ticket_replay_blocked', payload.account, { ticketId: payload.id }, { level: 'security', ip });
          await sendJson(req, res, 401, { ok: false, error: 'Ticket đã được sử dụng.' });
          return true;
        }
        const acc = this.store.getAccountById(payload.accountId);
        if (!acc || acc.lockedAt !== null) {
          await sendJson(req, res, 403, { ok: false, error: 'Tài khoản bị khoá.' });
          return true;
        }
        accountId = acc.id;
        account = acc.username;
      } else if (this.config.openLogin && typeof body.account === 'string') {
        const userCheck = validateUsername(body.account);
        if (!userCheck.ok) {
          await sendJson(req, res, 400, { ok: false, error: userCheck.error });
          return true;
        }
        let acc = this.store.getAccountByUsername(userCheck.username);
        if (!acc) {
          acc = await this.store.createAccount(userCheck.username, 'scrypt$openlogin');
        }
        accountId = acc.id;
        account = acc.username;
      } else {
        await sendJson(req, res, 401, { ok: false, error: 'Yêu cầu ticket đăng nhập hợp lệ.' });
        return true;
      }

      const gameToken = generateOpaqueToken(24); // 48 hex
      const channelId = 1;
      await this.sessions.set(gameToken, {
        kind: 'game',
        accountId,
        account,
        serverId: this.config.serverId,
        channelId,
        expiresAt: Date.now() + this.config.sessionTtlMs,
      });

      const channels = await this.buildChannels();
      const roles = this.store.listRolesByAccount(accountId, false).map((r) => this.serializeRoleSummary(r));
      const resConfig = this.config.legacyResKey
        ? { g: 1, k: this.config.legacyResKey, t: ['avatar', 'map', 'bgm', 'data'] }
        : { g: 2, keyExchange: '/api/v2/data-key', t: ['avatar', 'map', 'bgm', 'data'] };

      await sendJson(req, res, 200, {
        ok: true,
        token: gameToken,
        account,
        accountId,
        channel: channelId,
        channels,
        roles,
        res: resConfig,
        dataVersion: this.config.dataVersion,
        protoVersion: this.config.protoVersion,
        ws: `/server/${this.config.serverId}/ws?ch=${channelId}&dv=${encodeURIComponent(this.config.dataVersion)}`,
      });
      return true;
    }

    // All remaining /api/* endpoints require authenticated session
    const token = extractBearer(req, body);
    const session = token ? await this.sessions.get(token) : null;
    if (!token || !session) {
      await sendJson(req, res, 401, { ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
      return true;
    }
    const account = this.store.getAccountById(session.accountId);
    if (!account || account.lockedAt !== null) {
      await sendJson(req, res, 403, { ok: false, error: 'Tài khoản bị khoá.' });
      return true;
    }

    if (normPath === '/api/session/resume') {
      const channels = await this.buildChannels();
      const roles = this.store.listRolesByAccount(account.id, false).map((r) => this.serializeRoleSummary(r));
      await sendJson(req, res, 200, {
        ok: true,
        token,
        account: account.username,
        channel: session.channelId ?? 1,
        channels,
        roles,
      });
      return true;
    }

    if (normPath === '/api/channel/select') {
      const ch = Number(body.channel ?? 1);
      if (!Number.isInteger(ch) || ch < 1 || ch > this.config.channelCount) {
        await sendJson(req, res, 400, { ok: false, error: 'Kênh không hợp lệ.' });
        return true;
      }
      session.channelId = ch;
      await this.sessions.set(token, session);
      await sendJson(req, res, 200, {
        ok: true,
        channel: ch,
        ws: `/server/${this.config.serverId}/ws?ch=${ch}&dv=${encodeURIComponent(this.config.dataVersion)}`,
      });
      return true;
    }

    // ECDH P-256 + HKDF-SHA256 session asset key exchange (v2 security upgrade)
    if (normPath === '/api/v2/data-key') {
      const clientPub = body.clientPublicKeySpkiB64;
      if (typeof clientPub !== 'string' || clientPub.length < 40 || clientPub.length > 512) {
        await sendJson(req, res, 400, { ok: false, error: 'clientPublicKeySpkiB64 không hợp lệ.' });
        return true;
      }
      try {
        const { key, saltB64 } = deriveSessionAssetKey(this.serverEcdh.privateKeyPem, clientPub);
        this.sessionAssetKeys.set(token, key);
        await sendJson(req, res, 200, {
          ok: true,
          curve: 'P-256',
          kdf: 'HKDF-SHA256',
          serverPublicKeySpkiB64: this.serverEcdh.publicKeySpkiB64,
          saltB64,
          info: 'vlcm-v2-session-asset-key',
          dataVersion: this.config.dataVersion,
        });
      } catch {
        await sendJson(req, res, 400, { ok: false, error: 'Không thể tạo khóa phiên ECDH.' });
      }
      return true;
    }

    if (normPath === '/api/role/list') {
      const roles = this.store.listRolesByAccount(account.id, false).map((r) => this.serializeRoleSummary(r));
      await sendJson(req, res, 200, { ok: true, roles });
      return true;
    }

    if (normPath === '/api/role/deleted') {
      const deleted = this.store
        .listRolesByAccount(account.id, true)
        .filter((r) => r.deletedAt !== null)
        .map((r) => this.serializeRoleSummary(r));
      await sendJson(req, res, 200, { ok: true, roles: deleted });
      return true;
    }

    if (normPath === '/api/role/random-name') {
      const prefixes = ['Thiếu Hiệp', 'Kiếm Khách', 'Hiệp Nữ', 'Tiêu Dao', 'Độc Cô', 'Mộng Điệp'];
      const prefix = prefixes[Math.floor(Math.random() * prefixes.length)]!;
      const suffix = this.store.getNextRoleId();
      await sendJson(req, res, 200, { ok: true, name: `${prefix}${suffix}` });
      return true;
    }

    if (normPath === '/api/role/create') {
      const existing = this.store.listRolesByAccount(account.id, false);
      if (existing.length >= 4) {
        await sendJson(req, res, 400, { ok: false, error: 'Đã đạt giới hạn tối đa 4 nhân vật.' });
        return true;
      }
      const nameCheck = sanitizeRoleName(body.name);
      if (!nameCheck.ok) {
        await sendJson(req, res, 400, { ok: false, error: nameCheck.error });
        return true;
      }
      if (this.store.getRoleByName(nameCheck.name)) {
        await sendJson(req, res, 409, { ok: false, error: 'Tên nhân vật đã có người sử dụng.' });
        return true;
      }
      const sect = Number(body.sect ?? 1);
      if (!(PLAYABLE_SECTS as readonly number[]).includes(sect)) {
        await sendJson(req, res, 400, { ok: false, error: 'Môn phái không hợp lệ.' });
        return true;
      }
      const head = Math.max(1, Math.min(20, Math.floor(Number(body.head ?? 1))));
      const sex = Number(body.sex ?? 1) === 0 ? 0 : 1;
      const stats = createDefaultRoleStats({ level: 1, sect, points: [0, 0, 0, 0] });
      const role = await this.store.createRole({
        accountId: account.id,
        account: account.username,
        name: nameCheck.name,
        sect,
        head,
        sex,
        level: 1,
        exp: 0,
        scene: 20001,
        x: 32,
        y: 32,
        hp: stats.maxHp,
        mp: stats.maxMp,
        pp: stats.maxPp,
        chanKhi: 0,
        freePoints: 10,
        points: [0, 0, 0, 0],
        copper: 10_000,
        gold: 1_000,
        boundGold: 500,
        bagCapacity: 30,
        items: [
          { slot: 0, itemId: 101, count: 10, bound: true }, // Kim Sang Dược (HP)
          { slot: 1, itemId: 102, count: 10, bound: true }, // Hoàn Hồn Đan (MP)
        ],
        equipped: {},
        skills: [{ skillId: sectStarterSkill(sect), level: 1, slot: 1 }],
        auto: { enabled: false, hpPct: 75, mpPct: 50, autoLoot: true },
        pveBestCombo: 0,
      });
      this.audit.log('role_create', account.username, { roleId: role.id, sect }, { ip });
      await sendJson(req, res, 201, { ok: true, role: this.serializeRoleSummary(role) });
      return true;
    }

    if (normPath === '/api/role/delete') {
      const roleId = Number(body.roleId);
      const deleted = await this.store.softDeleteRole(roleId, account.id);
      if (!deleted) {
        await sendJson(req, res, 404, { ok: false, error: 'Không tìm thấy nhân vật.' });
        return true;
      }
      this.audit.log('role_soft_delete', account.username, { roleId }, { ip });
      await sendJson(req, res, 200, { ok: true, role: this.serializeRoleSummary(deleted) });
      return true;
    }

    if (normPath === '/api/role/restore') {
      const roleId = Number(body.roleId);
      const existing = this.store.listRolesByAccount(account.id, false);
      if (existing.length >= 4) {
        await sendJson(req, res, 400, { ok: false, error: 'Hết ô trống để khôi phục nhân vật.' });
        return true;
      }
      const restored = await this.store.restoreRole(roleId, account.id);
      if (!restored) {
        await sendJson(req, res, 404, { ok: false, error: 'Không tìm thấy nhân vật đã xoá.' });
        return true;
      }
      this.audit.log('role_restore', account.username, { roleId }, { ip });
      await sendJson(req, res, 200, { ok: true, role: this.serializeRoleSummary(restored) });
      return true;
    }

    await sendJson(req, res, 404, { ok: false, error: 'API route not found' });
    return true;
  }
}

export function startPortalServer(deps: PortalDeps): http.Server {
  const handler = new PortalHandler(deps);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    void handler.handle(req, res, url).then((handled) => {
      if (!handled) {
        void sendJson(req, res, 404, { ok: false, error: 'Not found' });
      }
    }).catch(() => {
      if (!res.headersSent) {
        void sendJson(req, res, 500, { ok: false, error: 'Internal server error' });
      }
    });
  });
  return server;
}
