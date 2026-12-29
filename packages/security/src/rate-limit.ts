export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimitStore {
  hit(key: string, windowMs: number, limit: number, nowMs?: number): Promise<RateLimitResult>;
}

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, number[]>();

  async hit(key: string, windowMs: number, limit: number, nowMs = Date.now()): Promise<RateLimitResult> {
    const cutoff = nowMs - windowMs;
    let list = this.buckets.get(key);
    if (!list) {
      list = [];
      this.buckets.set(key, list);
    }
    while (list.length > 0 && list[0]! <= cutoff) {
      list.shift();
    }
    if (list.length >= limit) {
      const oldest = list[0]!;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    list.push(nowMs);
    if (this.buckets.size > 20_000) {
      // Opportunistic cleanup to keep memory bounded
      for (const [k, arr] of this.buckets) {
        if (arr.length === 0 || arr[arr.length - 1]! <= cutoff) this.buckets.delete(k);
      }
    }
    return { allowed: true, remaining: Math.max(0, limit - list.length), retryAfterSec: 0 };
  }
}

export interface RedisEvalClient {
  eval(script: string, options: { keys: string[]; arguments: string[] }): Promise<unknown>;
}

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local cutoff = now - window
redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retryMs = window
  if oldest[2] then
    retryMs = math.max(1000, (tonumber(oldest[2]) + window) - now)
  end
  return {0, 0, math.ceil(retryMs / 1000)}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, limit - count - 1, 0}
`;

export class RedisRateLimitStore implements RateLimitStore {
  private seq = 0;
  constructor(private readonly client: RedisEvalClient, private readonly prefix = 'vlcm:rl:') {}

  async hit(key: string, windowMs: number, limit: number, nowMs = Date.now()): Promise<RateLimitResult> {
    this.seq = (this.seq + 1) & 0x7fffffff;
    const member = `${nowMs}:${this.seq}`;
    const res = (await this.client.eval(SLIDING_WINDOW_LUA, {
      keys: [`${this.prefix}${key}`],
      arguments: [String(nowMs), String(windowMs), String(limit), member],
    })) as [number, number, number];
    return {
      allowed: Number(res[0]) === 1,
      remaining: Math.max(0, Number(res[1])),
      retryAfterSec: Math.max(0, Number(res[2])),
    };
  }
}

export class SlidingWindowRateLimiter {
  constructor(private readonly store: RateLimitStore) {}

  consume(key: string, windowMs: number, limit: number, nowMs?: number): Promise<RateLimitResult> {
    return this.store.hit(key, windowMs, limit, nowMs);
  }
}

/**
 * Per-socket WebSocket packet token bucket.
 */
export class TokenBucket {
  private tokens: number;
  private lastRefillMs: number;

  constructor(
    private readonly ratePerSec: number,
    private readonly burst: number,
    nowMs = Date.now(),
  ) {
    this.tokens = burst;
    this.lastRefillMs = nowMs;
  }

  allow(cost = 1, nowMs = Date.now()): boolean {
    if (nowMs > this.lastRefillMs) {
      const elapsedSec = (nowMs - this.lastRefillMs) / 1000;
      this.tokens = Math.min(this.burst, this.tokens + elapsedSec * this.ratePerSec);
      this.lastRefillMs = nowMs;
    }
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}
