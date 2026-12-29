import { mkdirSync, readFileSync, existsSync, openSync, writeFileSync, fsyncSync, closeSync, renameSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { AccountRecord, RoleRecord } from '@vlcm/protocol';
import { hashTokenSha256, type LedgerEntry } from '@vlcm/security';

export interface SessionRecord {
  kind: 'portal' | 'game' | 'remember';
  accountId: number;
  account: string;
  serverId?: number;
  channelId?: number;
  expiresAt: number;
}

export interface SessionStore {
  set(token: string, record: SessionRecord): Promise<void>;
  get(token: string): Promise<SessionRecord | null>;
  del(token: string): Promise<void>;
  consumeTicket(ticketId: string, ttlMs: number): Promise<boolean>; // true = first time used
  incrChannelOnline(channelId: number, delta: number): Promise<number>;
  getChannelOnline(channelId: number): Promise<number>;
  close?(): Promise<void>;
}

export class MemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly consumedTickets = new Map<string, number>();
  private readonly channelCounts = new Map<number, number>();

  async set(token: string, record: SessionRecord): Promise<void> {
    const hashed = hashTokenSha256(token);
    this.sessions.set(hashed, record);
  }

  async get(token: string): Promise<SessionRecord | null> {
    const hashed = hashTokenSha256(token);
    const rec = this.sessions.get(hashed);
    if (!rec) return null;
    if (rec.expiresAt <= Date.now()) {
      this.sessions.delete(hashed);
      return null;
    }
    return rec;
  }

  async del(token: string): Promise<void> {
    this.sessions.delete(hashTokenSha256(token));
  }

  async consumeTicket(ticketId: string, ttlMs: number): Promise<boolean> {
    const now = Date.now();
    for (const [k, exp] of this.consumedTickets) {
      if (exp <= now) this.consumedTickets.delete(k);
    }
    if (this.consumedTickets.has(ticketId)) return false;
    this.consumedTickets.set(ticketId, now + ttlMs);
    return true;
  }

  async incrChannelOnline(channelId: number, delta: number): Promise<number> {
    const next = Math.max(0, (this.channelCounts.get(channelId) ?? 0) + delta);
    this.channelCounts.set(channelId, next);
    return next;
  }

  async getChannelOnline(channelId: number): Promise<number> {
    return this.channelCounts.get(channelId) ?? 0;
  }
}

export interface PersistedState {
  nextAccountId: number;
  nextRoleId: number;
  revision: number;
  accounts: AccountRecord[];
  roles: RoleRecord[];
  ledger: LedgerEntry[];
}

export interface PortalStore {
  load(): Promise<void>;
  getAccountByUsername(username: string): AccountRecord | undefined;
  getAccountById(id: number): AccountRecord | undefined;
  createAccount(username: string, passwordHash: string): Promise<AccountRecord>;
  setAccountLocked(accountId: number, lockedAt: number | null): Promise<void>;
  listRolesByAccount(accountId: number, includeDeleted?: boolean): RoleRecord[];
  getRoleById(roleId: number): RoleRecord | undefined;
  getRoleByName(name: string): RoleRecord | undefined;
  createRole(data: Omit<RoleRecord, 'id' | 'revision' | 'createdAt' | 'updatedAt' | 'deletedAt'>): Promise<RoleRecord>;
  markRoleDirty(roleId: number): void;
  softDeleteRole(roleId: number, accountId: number): Promise<RoleRecord | null>;
  restoreRole(roleId: number, accountId: number): Promise<RoleRecord | null>;
  appendLedger(entries: LedgerEntry[]): void;
  flushDirty(): Promise<void>;
  getNextRoleId(): number;
  getAllAccounts(): AccountRecord[];
  getAllRoles(): RoleRecord[];
  readonly storageKind: 'json' | 'mysql';
  readonly stateInfo: { dirtyCount: number; savedRevision: number; error: string | null };
  close(): Promise<void>;
}

/**
 * Zero-setup atomic JSON store with dirty-role tracking for local/offline mode.
 * Writes temp file -> fsync -> atomic rename (0600 permissions).
 */
export class MemoryJsonPortalStore implements PortalStore {
  readonly storageKind = 'json' as const;
  private state: PersistedState = {
    nextAccountId: 1,
    nextRoleId: 100_001,
    revision: 0,
    accounts: [],
    roles: [],
    ledger: [],
  };
  private readonly accountsByName = new Map<string, AccountRecord>();
  private readonly accountsById = new Map<number, AccountRecord>();
  private readonly rolesById = new Map<number, RoleRecord>();
  private readonly dirtyRoleIds = new Set<number>();
  private dirty = false;
  private savedRevision = 0;
  private lastError: string | null = null;
  private readonly resolvedPath: string | null;

  constructor(filePath?: string | null) {
    this.resolvedPath = filePath ? resolve(filePath) : null;
  }

  get stateInfo() {
    return { dirtyCount: this.dirtyRoleIds.size + (this.dirty ? 1 : 0), savedRevision: this.savedRevision, error: this.lastError };
  }

  async load(): Promise<void> {
    if (this.resolvedPath && existsSync(this.resolvedPath)) {
      const raw = readFileSync(this.resolvedPath, 'utf8');
      this.state = JSON.parse(raw) as PersistedState;
      this.savedRevision = this.state.revision;
    }
    this.rebuildIndexes();
  }

  private rebuildIndexes(): void {
    this.accountsByName.clear();
    this.accountsById.clear();
    this.rolesById.clear();
    for (const a of this.state.accounts) {
      this.accountsByName.set(a.username, a);
      this.accountsById.set(a.id, a);
    }
    for (const r of this.state.roles) {
      this.rolesById.set(r.id, r);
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
    if (this.accountsByName.has(key)) {
      throw new Error('ACCOUNT_EXISTS');
    }
    const acc: AccountRecord = {
      id: this.state.nextAccountId++,
      username: key,
      passwordHash,
      lockedAt: null,
      createdAt: Date.now(),
    };
    this.state.accounts.push(acc);
    this.accountsByName.set(key, acc);
    this.accountsById.set(acc.id, acc);
    this.dirty = true;
    await this.flushDirty();
    return acc;
  }

  async setAccountLocked(accountId: number, lockedAt: number | null): Promise<void> {
    const acc = this.accountsById.get(accountId);
    if (!acc) return;
    acc.lockedAt = lockedAt;
    this.dirty = true;
    await this.flushDirty();
  }

  listRolesByAccount(accountId: number, includeDeleted = false): RoleRecord[] {
    return this.state.roles.filter((r) => r.accountId === accountId && (includeDeleted || r.deletedAt === null));
  }

  getRoleById(roleId: number): RoleRecord | undefined {
    return this.rolesById.get(roleId);
  }

  getRoleByName(name: string): RoleRecord | undefined {
    const lower = name.toLowerCase();
    return this.state.roles.find((r) => r.name.toLowerCase() === lower && r.deletedAt === null);
  }

  async createRole(
    data: Omit<RoleRecord, 'id' | 'revision' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
  ): Promise<RoleRecord> {
    const now = Date.now();
    const role: RoleRecord = {
      ...data,
      id: this.state.nextRoleId++,
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.state.roles.push(role);
    this.rolesById.set(role.id, role);
    this.dirtyRoleIds.add(role.id);
    this.dirty = true;
    await this.flushDirty();
    return role;
  }

  markRoleDirty(roleId: number): void {
    const role = this.rolesById.get(roleId);
    if (!role) return;
    role.revision += 1;
    role.updatedAt = Date.now();
    this.dirtyRoleIds.add(roleId);
    this.dirty = true;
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
    this.state.ledger.push(...entries);
    if (this.state.ledger.length > 50_000) {
      this.state.ledger.splice(0, this.state.ledger.length - 50_000);
    }
    this.dirty = true;
  }

  async flushDirty(): Promise<void> {
    if (!this.dirty && this.dirtyRoleIds.size === 0) return;
    this.state.revision += 1;
    if (this.resolvedPath) {
      try {
        mkdirSync(dirname(this.resolvedPath), { recursive: true });
        const tmp = `${this.resolvedPath}.tmp`;
        const fd = openSync(tmp, 'w', 0o600);
        try {
          writeFileSync(fd, JSON.stringify(this.state), 'utf8');
          fsyncSync(fd);
        } finally {
          closeSync(fd);
        }
        renameSync(tmp, this.resolvedPath);
        this.lastError = null;
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        throw err;
      }
    }
    this.savedRevision = this.state.revision;
    this.dirty = false;
    this.dirtyRoleIds.clear();
  }

  getNextRoleId(): number {
    return this.state.nextRoleId;
  }

  getAllAccounts(): AccountRecord[] {
    return this.state.accounts;
  }

  getAllRoles(): RoleRecord[] {
    return this.state.roles;
  }

  async close(): Promise<void> {
    await this.flushDirty();
  }
}

export function createDefaultRoleStats(role: Pick<RoleRecord, 'level' | 'sect' | 'points'>) {
  const [atkPts, defPts, dexPts, vitPts] = role.points;
  const sectHpBonus = role.sect === 1 ? 45 : role.sect === 2 ? 25 : 15;
  const sectAtkBonus = role.sect === 3 ? 12 : role.sect === 4 ? 10 : 6;
  const maxHp = 220 + role.level * 35 + vitPts * 18 + sectHpBonus;
  const maxMp = 120 + role.level * 20 + dexPts * 10;
  const maxPp = 100 + role.level * 4;
  const atk = 18 + role.level * 5 + atkPts * 4 + sectAtkBonus;
  const def = 8 + role.level * 3 + defPts * 3;
  const crit = 5 + dexPts * 2;
  const dodge = 4 + dexPts * 1;
  const speed = 6.5; // tiles/sec
  return { maxHp, maxMp, maxPp, atk, def, crit, dodge, speed };
}
