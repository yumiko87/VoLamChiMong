import { randomBytes, randomUUID } from 'node:crypto';

export interface LockHandle {
  key: string;
  token: string;
  release(): Promise<void>;
}

export interface LockManager {
  acquire(key: string, ttlMs?: number): Promise<LockHandle>;
}

export class MemoryLockManager implements LockManager {
  private readonly queues = new Map<string, Array<() => void>>();
  private readonly active = new Set<string>();

  async acquire(key: string, ttlMs = 5000): Promise<LockHandle> {
    const token = randomBytes(12).toString('hex');
    if (this.active.has(key)) {
      await new Promise<void>((resolve) => {
        let q = this.queues.get(key);
        if (!q) {
          q = [];
          this.queues.set(key, q);
        }
        q.push(resolve);
      });
    }
    this.active.add(key);
    let released = false;
    const timer = setTimeout(() => {
      if (!released) void release();
    }, ttlMs);
    timer.unref?.();

    const release = async (): Promise<void> => {
      if (released) return;
      released = true;
      clearTimeout(timer);
      const q = this.queues.get(key);
      if (q && q.length > 0) {
        const next = q.shift()!;
        if (q.length === 0) this.queues.delete(key);
        next();
      } else {
        this.active.delete(key);
      }
    };

    return { key, token, release };
  }
}

export interface RedisLockClient {
  set(key: string, value: string, options: { NX: true; PX: number }): Promise<string | null>;
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;

export class RedisLockManager implements LockManager {
  constructor(private readonly client: RedisLockClient, private readonly prefix = 'vlcm:lock:') {}

  async acquire(key: string, ttlMs = 5000): Promise<LockHandle> {
    const fullKey = `${this.prefix}${key}`;
    const token = randomBytes(16).toString('hex');
    const deadline = Date.now() + ttlMs;
    while (Date.now() < deadline) {
      const ok = await this.client.set(fullKey, token, { NX: true, PX: ttlMs });
      if (ok === 'OK') {
        let released = false;
        return {
          key,
          token,
          release: async () => {
            if (released) return;
            released = true;
            await this.client.eval(RELEASE_LOCK_LUA, {
              keys: [fullKey],
              arguments: [token],
            });
          },
        };
      }
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error(`Failed to acquire distributed lock for ${key}`);
  }
}

/**
 * Always acquires locks in lexicographical order to prevent deadlocks on
 * cross-role trades or simultaneous transfers.
 */
export async function withOrderedLocks<T>(
  manager: LockManager,
  keys: string[],
  fn: () => Promise<T>,
  ttlMs = 5000,
): Promise<T> {
  const uniqueSorted = [...new Set(keys)].sort();
  const acquired: LockHandle[] = [];
  try {
    for (const k of uniqueSorted) {
      acquired.push(await manager.acquire(k, ttlMs));
    }
    return await fn();
  } finally {
    for (let i = acquired.length - 1; i >= 0; i--) {
      await acquired[i]!.release();
    }
  }
}

export type CurrencyKind = 'copper' | 'gold' | 'boundGold';

export interface LedgerEntry {
  txId: string;
  idempotencyKey: string;
  actorRoleId: number;
  counterpartyRoleId: number | null;
  currency: CurrencyKind;
  delta: number;
  balanceBefore: number;
  balanceAfter: number;
  reason: string;
  channelId: number;
  createdAt: number;
}

export interface WalletBalanceProvider {
  getBalance(roleId: number, currency: CurrencyKind): number;
  setBalance(roleId: number, currency: CurrencyKind, next: number): void;
}

export class EconomyError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = 'EconomyError';
  }
}

export interface EconomyCommitResult {
  duplicate: boolean;
  entry: LedgerEntry;
}

export class EconomyLedger {
  private readonly committedByKey = new Map<string, LedgerEntry>();
  private readonly history: LedgerEntry[] = [];

  constructor(
    private readonly lockManager: LockManager,
    private readonly wallet: WalletBalanceProvider,
    private readonly channelId: number,
    private readonly onCommit?: (entries: LedgerEntry[]) => void | Promise<void>,
  ) {}

  async mutate(input: {
    idempotencyKey: string;
    roleId: number;
    currency: CurrencyKind;
    delta: number;
    reason: string;
    counterpartyRoleId?: number | null;
  }): Promise<EconomyCommitResult> {
    if (!Number.isSafeInteger(input.delta)) {
      throw new EconomyError('Delta must be a safe integer', 'BAD_DELTA');
    }
    return withOrderedLocks(this.lockManager, [`role:${input.roleId}`], async () => {
      const existing = this.committedByKey.get(input.idempotencyKey);
      if (existing) {
        return { duplicate: true, entry: existing };
      }
      const before = this.wallet.getBalance(input.roleId, input.currency);
      const after = before + input.delta;
      if (after < 0) {
        throw new EconomyError('Số dư không đủ để thực hiện giao dịch.', 'INSUFFICIENT_FUNDS');
      }
      this.wallet.setBalance(input.roleId, input.currency, after);
      const entry: LedgerEntry = {
        txId: randomUUID(),
        idempotencyKey: input.idempotencyKey,
        actorRoleId: input.roleId,
        counterpartyRoleId: input.counterpartyRoleId ?? null,
        currency: input.currency,
        delta: input.delta,
        balanceBefore: before,
        balanceAfter: after,
        reason: input.reason,
        channelId: this.channelId,
        createdAt: Date.now(),
      };
      this.committedByKey.set(input.idempotencyKey, entry);
      this.history.push(entry);
      if (this.onCommit) await this.onCommit([entry]);
      return { duplicate: false, entry };
    });
  }

  async transfer(input: {
    idempotencyKey: string;
    fromRoleId: number;
    toRoleId: number;
    currency: CurrencyKind;
    amount: number;
    reason: string;
  }): Promise<{ duplicate: boolean; entries: [LedgerEntry, LedgerEntry] }> {
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw new EconomyError('Transfer amount must be positive integer', 'BAD_AMOUNT');
    }
    if (input.fromRoleId === input.toRoleId) {
      throw new EconomyError('Cannot transfer to self', 'SELF_TRANSFER');
    }
    return withOrderedLocks(
      this.lockManager,
      [`role:${input.fromRoleId}`, `role:${input.toRoleId}`],
      async () => {
        const debitKey = `${input.idempotencyKey}:out`;
        const creditKey = `${input.idempotencyKey}:in`;
        const existingOut = this.committedByKey.get(debitKey);
        const existingIn = this.committedByKey.get(creditKey);
        if (existingOut && existingIn) {
          return { duplicate: true, entries: [existingOut, existingIn] };
        }
        const fromBefore = this.wallet.getBalance(input.fromRoleId, input.currency);
        if (fromBefore < input.amount) {
          throw new EconomyError('Số dư người gửi không đủ.', 'INSUFFICIENT_FUNDS');
        }
        const toBefore = this.wallet.getBalance(input.toRoleId, input.currency);
        const fromAfter = fromBefore - input.amount;
        const toAfter = toBefore + input.amount;
        this.wallet.setBalance(input.fromRoleId, input.currency, fromAfter);
        this.wallet.setBalance(input.toRoleId, input.currency, toAfter);
        const txId = randomUUID();
        const now = Date.now();
        const outEntry: LedgerEntry = {
          txId,
          idempotencyKey: debitKey,
          actorRoleId: input.fromRoleId,
          counterpartyRoleId: input.toRoleId,
          currency: input.currency,
          delta: -input.amount,
          balanceBefore: fromBefore,
          balanceAfter: fromAfter,
          reason: input.reason,
          channelId: this.channelId,
          createdAt: now,
        };
        const inEntry: LedgerEntry = {
          txId,
          idempotencyKey: creditKey,
          actorRoleId: input.toRoleId,
          counterpartyRoleId: input.fromRoleId,
          currency: input.currency,
          delta: input.amount,
          balanceBefore: toBefore,
          balanceAfter: toAfter,
          reason: input.reason,
          channelId: this.channelId,
          createdAt: now,
        };
        this.committedByKey.set(debitKey, outEntry);
        this.committedByKey.set(creditKey, inEntry);
        this.history.push(outEntry, inEntry);
        if (this.onCommit) await this.onCommit([outEntry, inEntry]);
        return { duplicate: false, entries: [outEntry, inEntry] };
      },
    );
  }

  getHistory(limit = 100): LedgerEntry[] {
    return this.history.slice(-limit);
  }
}
