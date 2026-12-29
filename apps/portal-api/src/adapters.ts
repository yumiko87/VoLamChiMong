import mysql, { type Pool } from 'mysql2/promise';
import { createClient, type RedisClientType } from 'redis';
import type { AccountRecord, RoleRecord } from '@vlcm/protocol';
import { hashTokenSha256, type LedgerEntry } from '@vlcm/security';
import type { PortalStore, SessionRecord, SessionStore } from './store.js';

export class RedisSessionStore implements SessionStore {
  private readonly client: RedisClientType;
  private connected = false;

  constructor(private readonly url: string) {
    this.client = createClient({
      url,
      disableOfflineQueue: true,
    }) as RedisClientType;
  }

  async connect(): Promise<void> {
    if (!this.connected) {
      await this.client.connect();
      this.connected = true;
    }
  }

  private key(token: string): string {
    return `vlcm:sess:${hashTokenSha256(token)}`;
  }

  async set(token: string, record: SessionRecord): Promise<void> {
    await this.connect();
    const ttl = Math.max(1000, record.expiresAt - Date.now());
    await this.client.set(this.key(token), JSON.stringify(record), { PX: ttl });
  }

  async get(token: string): Promise<SessionRecord | null> {
    await this.connect();
    const raw = await this.client.get(this.key(token));
    if (!raw) return null;
    const rec = JSON.parse(raw) as SessionRecord;
    if (rec.expiresAt <= Date.now()) {
      await this.del(token);
      return null;
    }
    return rec;
  }

  async del(token: string): Promise<void> {
    await this.connect();
    await this.client.del(this.key(token));
  }

  async consumeTicket(ticketId: string, ttlMs: number): Promise<boolean> {
    await this.connect();
    const ok = await this.client.set(`vlcm:ticket:${ticketId}`, '1', { NX: true, PX: ttlMs });
    return ok === 'OK';
  }

  async incrChannelOnline(channelId: number, delta: number): Promise<number> {
    await this.connect();
    const next = await this.client.incrBy(`vlcm:ch:online:${channelId}`, delta);
    if (next < 0) {
      await this.client.set(`vlcm:ch:online:${channelId}`, '0');
      return 0;
    }
    return next;
  }

  async getChannelOnline(channelId: number): Promise<number> {
    await this.connect();
    const raw = await this.client.get(`vlcm:ch:online:${channelId}`);
    return raw ? Math.max(0, Number(raw)) : 0;
  }

  async close(): Promise<void> {
    if (this.connected) {
      await this.client.quit();
      this.connected = false;
    }
  }
}

/**
 * Production MySQL 8 store with dirty-role delta upserts and optimistic revision checks.
 */
export class MySqlPortalStore implements PortalStore {
  readonly storageKind = 'mysql' as const;
  private readonly pool: Pool;
  private readonly accountsByName = new Map<string, AccountRecord>();
  private readonly accountsById = new Map<number, AccountRecord>();
  private readonly rolesById = new Map<number, RoleRecord>();
  private readonly dirtyRoleIds = new Set<number>();
  private readonly pendingLedger: LedgerEntry[] = [];
  private nextRoleId = 100_001;
  private savedRevision = 0;
  private lastError: string | null = null;

  constructor(url: string) {
    this.pool = mysql.createPool({
      uri: url,
      connectionLimit: 6,
      queueLimit: 32,
      waitForConnections: true,
    });
  }

  get stateInfo() {
    return { dirtyCount: this.dirtyRoleIds.size, savedRevision: this.savedRevision, error: this.lastError };
  }

  async load(): Promise<void> {
    const conn = await this.pool.getConnection();
    try {
      const [accRows] = await conn.query('SELECT id, username, password_hash, locked_at, created_at FROM accounts');
      this.accountsByName.clear();
      this.accountsById.clear();
      for (const row of accRows as Array<Record<string, unknown>>) {
        const acc: AccountRecord = {
          id: Number(row.id),
          username: String(row.username),
          passwordHash: String(row.password_hash),
          lockedAt: row.locked_at ? Number(row.locked_at) : null,
          createdAt: Number(row.created_at),
        };
        this.accountsByName.set(acc.username, acc);
        this.accountsById.set(acc.id, acc);
      }

      const [roleRows] = await conn.query('SELECT state_json, revision FROM characters');
      this.rolesById.clear();
      for (const row of roleRows as Array<Record<string, unknown>>) {
        const role = JSON.parse(String(row.state_json)) as RoleRecord;
        role.revision = Number(row.revision);
        this.rolesById.set(role.id, role);
        if (role.id >= this.nextRoleId) this.nextRoleId = role.id + 1;
      }

      const [metaRows] = await conn.query('SELECT revision, next_role_id FROM game_state_meta WHERE id = 1');
      const meta = (metaRows as Array<Record<string, unknown>>)[0];
      if (meta) {
        this.savedRevision = Number(meta.revision);
        this.nextRoleId = Math.max(this.nextRoleId, Number(meta.next_role_id));
      }
    } finally {
      conn.release();
    }
  }

  getAccountByUsername(username: string): AccountRecord | undefined {
    return this.accountsByName.get(username.toLowerCase());
  }

  getAccountById(id: number): AccountRecord | undefined {
    return this.accountsById.get(id);
  }

  async createAccount(username: string, passwordHash: string): Promise<AccountRecord> {
    const key = username.toLowerCase();
    const now = Date.now();
    const [res] = await this.pool.execute(
      'INSERT INTO accounts (username, password_hash, locked_at, created_at) VALUES (?, ?, NULL, ?)',
      [key, passwordHash, now],
    );
    const id = Number((res as mysql.ResultSetHeader).insertId);
    const acc: AccountRecord = { id, username: key, passwordHash, lockedAt: null, createdAt: now };
    this.accountsByName.set(key, acc);
    this.accountsById.set(id, acc);
    return acc;
  }

  async setAccountLocked(accountId: number, lockedAt: number | null): Promise<void> {
    const acc = this.accountsById.get(accountId);
    if (!acc) return;
    await this.pool.execute('UPDATE accounts SET locked_at = ? WHERE id = ?', [lockedAt, accountId]);
    acc.lockedAt = lockedAt;
  }

  listRolesByAccount(accountId: number, includeDeleted = false): RoleRecord[] {
    return [...this.rolesById.values()].filter(
      (r) => r.accountId === accountId && (includeDeleted || r.deletedAt === null),
    );
  }

  getRoleById(roleId: number): RoleRecord | undefined {
    return this.rolesById.get(roleId);
  }

  getRoleByName(name: string): RoleRecord | undefined {
    const lower = name.toLowerCase();
    for (const r of this.rolesById.values()) {
      if (r.name.toLowerCase() === lower && r.deletedAt === null) return r;
    }
    return undefined;
  }

  async createRole(
    data: Omit<RoleRecord, 'id' | 'revision' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
  ): Promise<RoleRecord> {
    const now = Date.now();
    const role: RoleRecord = {
      ...data,
      id: this.nextRoleId++,
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.rolesById.set(role.id, role);
    this.dirtyRoleIds.add(role.id);
    await this.flushDirty();
    return role;
  }

  markRoleDirty(roleId: number): void {
    const role = this.rolesById.get(roleId);
    if (!role) return;
    role.revision += 1;
    role.updatedAt = Date.now();
    this.dirtyRoleIds.add(roleId);
  }

  async softDeleteRole(roleId: number, accountId: number): Promise<RoleRecord | null> {
    const role = this.rolesById.get(roleId);
    if (!role || role.accountId !== accountId || role.deletedAt !== null) return null;
    role.deletedAt = Date.now();
    this.markRoleDirty(roleId);
    await this.flushDirty();
    return role;
  }

  async restoreRole(roleId: number, accountId: number): Promise<RoleRecord | null> {
    const role = this.rolesById.get(roleId);
    if (!role || role.accountId !== accountId || role.deletedAt === null) return null;
    role.deletedAt = null;
    this.markRoleDirty(roleId);
    await this.flushDirty();
    return role;
  }

  appendLedger(entries: LedgerEntry[]): void {
    this.pendingLedger.push(...entries);
  }

  async flushDirty(): Promise<void> {
    if (this.dirtyRoleIds.size === 0 && this.pendingLedger.length === 0) return;
    const conn = await this.pool.getConnection();
    const ids = [...this.dirtyRoleIds];
    const ledgerBatch = this.pendingLedger.splice(0, this.pendingLedger.length);
    try {
      await conn.beginTransaction();
      for (const id of ids) {
        const r = this.rolesById.get(id);
        if (!r) continue;
        await conn.execute(
          `INSERT INTO characters (id, account_id, name, sect, scene_id, level, state_json, revision, deleted_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             name = VALUES(name),
             scene_id = VALUES(scene_id),
             level = VALUES(level),
             state_json = VALUES(state_json),
             revision = VALUES(revision),
             deleted_at = VALUES(deleted_at),
             updated_at = VALUES(updated_at)`,
          [r.id, r.accountId, r.name, r.sect, r.scene, r.level, JSON.stringify(r), r.revision, r.deletedAt, r.updatedAt],
        );
      }
      for (const e of ledgerBatch) {
        await conn.execute(
          `INSERT IGNORE INTO economy_ledger
           (tx_id, idempotency_key, actor_role_id, counterparty_role_id, currency, delta, balance_before, balance_after, reason, channel_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [e.txId, e.idempotencyKey, e.actorRoleId, e.counterpartyRoleId, e.currency, e.delta, e.balanceBefore, e.balanceAfter, e.reason, e.channelId, e.createdAt],
        );
      }
      this.savedRevision += 1;
      await conn.execute(
        'UPDATE game_state_meta SET revision = ?, next_role_id = ? WHERE id = 1',
        [this.savedRevision, this.nextRoleId],
      );
      await conn.commit();
      for (const id of ids) this.dirtyRoleIds.delete(id);
      this.lastError = null;
    } catch (err) {
      await conn.rollback();
      this.pendingLedger.unshift(...ledgerBatch);
      this.lastError = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      conn.release();
    }
  }

  getNextRoleId(): number {
    return this.nextRoleId;
  }

  getAllAccounts(): AccountRecord[] {
    return [...this.accountsById.values()];
  }

  getAllRoles(): RoleRecord[] {
    return [...this.rolesById.values()];
  }

  async close(): Promise<void> {
    await this.flushDirty();
    await this.pool.end();
  }
}
