import { createHash, createHmac, randomBytes } from 'node:crypto';
import { constantTimeEqualString } from './tokens.js';

export interface CaptchaChallenge {
  provider: 'noop' | 'pow' | 'turnstile';
  nonce?: string;
  difficulty?: number;
  exp?: number;
  sig?: string;
}

export interface CaptchaVerifier {
  readonly provider: 'noop' | 'pow' | 'turnstile';
  issueChallenge?(): CaptchaChallenge;
  verify(token: string | undefined, remoteIp?: string): Promise<boolean>;
}

export class DevNoopCaptchaVerifier implements CaptchaVerifier {
  readonly provider = 'noop' as const;
  issueChallenge(): CaptchaChallenge {
    return { provider: 'noop' };
  }
  async verify(): Promise<boolean> {
    return true;
  }
}

export function countLeadingZeroBits(buf: Uint8Array): number {
  let bits = 0;
  for (const byte of buf) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    for (let i = 7; i >= 0; i--) {
      if ((byte & (1 << i)) === 0) bits += 1;
      else return bits;
    }
  }
  return bits;
}

/**
 * Self-hosted HMAC Proof-of-Work CAPTCHA (zero third-party dependency).
 * Token format: "<nonce>.<exp>.<sig>.<solution>"
 * SHA-256("<nonce>:<solution>") must have at least `difficulty` leading zero bits.
 */
export class HmacPowCaptchaVerifier implements CaptchaVerifier {
  readonly provider = 'pow' as const;
  private readonly usedNonces = new Map<string, number>();

  constructor(
    private readonly secret: string,
    private readonly difficulty = 12,
    private readonly ttlMs = 300_000,
  ) {}

  issueChallenge(nowMs = Date.now()): CaptchaChallenge {
    const nonce = randomBytes(16).toString('hex');
    const exp = nowMs + this.ttlMs;
    const sig = createHmac('sha256', this.secret)
      .update(`${nonce}.${this.difficulty}.${exp}`, 'utf8')
      .digest('hex');
    return { provider: 'pow', nonce, difficulty: this.difficulty, exp, sig };
  }

  async verify(token: string | undefined, _remoteIp?: string): Promise<boolean> {
    if (!token || typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 4) return false;
    const [nonce, expStr, sig, solution] = parts;
    if (!nonce || !expStr || !sig || solution === undefined) return false;
    const exp = Number(expStr);
    const now = Date.now();
    if (!Number.isSafeInteger(exp) || exp <= now) return false;
    // Prune expired nonces
    if (this.usedNonces.size > 10_000) {
      for (const [k, v] of this.usedNonces) {
        if (v <= now) this.usedNonces.delete(k);
      }
    }
    if (this.usedNonces.has(nonce)) return false;

    const expectedSig = createHmac('sha256', this.secret)
      .update(`${nonce}.${this.difficulty}.${exp}`, 'utf8')
      .digest('hex');
    if (!constantTimeEqualString(sig, expectedSig)) return false;

    const digest = createHash('sha256').update(`${nonce}:${solution}`, 'utf8').digest();
    if (countLeadingZeroBits(digest) < this.difficulty) return false;

    this.usedNonces.set(nonce, exp);
    return true;
  }
}

export class TurnstileCaptchaVerifier implements CaptchaVerifier {
  readonly provider = 'turnstile' as const;
  constructor(private readonly secretKey: string) {}

  issueChallenge(): CaptchaChallenge {
    return { provider: 'turnstile' };
  }

  async verify(token: string | undefined, remoteIp?: string): Promise<boolean> {
    if (!token) return false;
    const body = new URLSearchParams({ secret: this.secretKey, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  }
}
