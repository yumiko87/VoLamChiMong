import type { IncomingMessage, ServerResponse } from 'node:http';
import { KickReason } from '@vlcm/protocol';
import { constantTimeEqualString, type AuditLogger } from '@vlcm/security';
import { readJsonBody, sendJson, type PortalStore } from '@vlcm/portal-api';
import type { GameContext } from './types.js';

export interface AdminApiOptions {
  token: string;
  allowLocalNoToken: boolean;
  allowRemote: boolean;
  store: PortalStore;
  audit: AuditLogger;
  gameCtx: GameContext;
}

const FAIL_WINDOW_MS = 15 * 60_000;
const MAX_FAILS = 10;

export function createAdminApiHandler(opts: AdminApiOptions) {
  const enabled = opts.allowLocalNoToken || opts.token.length >= 32;
  const failures = new Map<string, { count: number; lockedUntil: number }>();

  return async function handleAdmin(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    if (!url.pathname.startsWith('/admin-api/')) return false;

    if (!enabled) {
      await sendJson(req, res, 404, { ok: false, error: 'Admin API disabled' });
      return true;
    }

    const remote = req.socket.remoteAddress ?? '';
    const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    if (!opts.allowRemote && !isLoopback) {
      await sendJson(req, res, 403, { ok: false, error: 'Loopback only' });
      return true;
    }

    // DNS rebinding guard on local no-token mode
    if (opts.allowLocalNoToken && !opts.allowRemote) {
      const host = String(req.headers.host ?? '').split(':')[0]?.toLowerCase() ?? '';
      if (host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]') {
        await sendJson(req, res, 403, { ok: false, error: 'Invalid Host header' });
        return true;
      }
    }

    // CSRF guard
    if (req.headers['x-vlcm-admin'] !== '1') {
      await sendJson(req, res, 403, { ok: false, error: 'Missing X-VLCM-Admin header' });
      return true;
    }

    const now = Date.now();
    const failState = failures.get(remote);
    if (failState && failState.lockedUntil > now) {
      await sendJson(req, res, 429, { ok: false, error: 'Admin IP temporarily locked' });
      return true;
    }

    if (opts.token.length >= 32) {
      const auth = String(req.headers.authorization ?? '');
      const supplied = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!constantTimeEqualString(supplied, opts.token)) {
        const nextCount = (failState?.count ?? 0) + 1;
        failures.set(remote, {
          count: nextCount,
          lockedUntil: nextCount >= MAX_FAILS ? now + FAIL_WINDOW_MS : 0,
        });
        opts.audit.log('admin_auth_fail', 'unknown', { path: url.pathname, count: nextCount }, { level: 'security', ip: remote });
        await sendJson(req, res, 401, { ok: false, error: 'Invalid admin token' });
        return true;
      }
      failures.delete(remote);
    }

    if (url.pathname === '/admin-api/audit' && req.method === 'GET') {
      await sendJson(req, res, 200, { ok: true, events: opts.audit.recent(100) });
      return true;
    }

    if (req.method !== 'POST') {
      await sendJson(req, res, 405, { ok: false, error: 'Method not allowed' });
      return true;
    }

    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch {
      await sendJson(req, res, 400, { ok: false, error: 'Invalid JSON body' });
      return true;
    }

    if (url.pathname === '/admin-api/role/grant') {
      const roleId = Number(body.roleId);
      const role = opts.store.getRoleById(roleId);
      if (!role) {
        await sendJson(req, res, 404, { ok: false, error: 'Không tìm thấy nhân vật.' });
        return true;
      }
      const copperDelta = Number(body.copper ?? 0);
      if (Number.isSafeInteger(copperDelta) && copperDelta !== 0) {
        await opts.gameCtx.ledger.mutate({
          idempotencyKey: `admin:${Date.now()}:${roleId}:${Math.random()}`,
          roleId,
          currency: 'copper',
          delta: copperDelta,
          reason: 'admin_grant',
        });
      }
      if (Number.isInteger(body.level) && Number(body.level) >= 1 && Number(body.level) <= 200) {
        role.level = Number(body.level);
      }
      opts.store.markRoleDirty(roleId);
      await opts.store.flushDirty();
      const online = opts.gameCtx.clients.get(roleId);
      if (online) opts.gameCtx.refreshRoleState(online);
      opts.audit.log('admin_role_grant', 'admin', { roleId, copperDelta, level: body.level }, { ip: remote });
      await sendJson(req, res, 200, { ok: true, roleId, level: role.level, copper: role.copper });
      return true;
    }

    if (url.pathname === '/admin-api/account/lock') {
      const accountId = Number(body.accountId);
      const lock = body.lock !== false;
      await opts.store.setAccountLocked(accountId, lock ? Date.now() : null);
      if (lock) {
        for (const [roleId, state] of opts.gameCtx.clients) {
          if (state.accountId === accountId) {
            opts.gameCtx.kickRole(roleId, KickReason.AccountLocked, 1008);
          }
        }
      }
      opts.audit.log('admin_account_lock', 'admin', { accountId, lock }, { level: 'security', ip: remote });
      await sendJson(req, res, 200, { ok: true, accountId, locked: lock });
      return true;
    }

    if (url.pathname === '/admin-api/role/kick') {
      const roleId = Number(body.roleId);
      opts.gameCtx.kickRole(roleId, 'Bạn bị quản trị viên ngắt kết nối.', 1008);
      opts.audit.log('admin_role_kick', 'admin', { roleId }, { ip: remote });
      await sendJson(req, res, 200, { ok: true });
      return true;
    }

    await sendJson(req, res, 404, { ok: false, error: 'Admin route not found' });
    return true;
  };
}
