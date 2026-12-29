import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export function generateOpaqueToken(bytes = 24): string {
  return randomBytes(bytes).toString('hex');
}

export function hashTokenSha256(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function constantTimeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export interface TicketPayload {
  id: string;
  accountId: number;
  account: string;
  serverId: number;
  exp: number;
}

export function issueTicketV1(
  input: Omit<TicketPayload, 'id' | 'exp'>,
  secret: string,
  ttlMs = 120_000,
  nowMs = Date.now(),
): { ticket: string; payload: TicketPayload } {
  if (secret.length < 16) {
    throw new Error('Ticket HMAC secret must be at least 16 characters.');
  }
  const id = randomBytes(16).toString('hex');
  const exp = nowMs + ttlMs;
  const payload: TicketPayload = { id, ...input, exp };
  const data = `v1.${id}.${payload.accountId}.${payload.serverId}.${exp}`;
  const sig = createHmac('sha256', secret).update(data, 'utf8').digest('hex');
  const acctB64 = Buffer.from(payload.account, 'utf8').toString('base64url');
  return {
    ticket: `v1.${id}.${exp}.${payload.accountId}.${payload.serverId}.${acctB64}.${sig}`,
    payload,
  };
}

export function verifyTicketV1(
  ticket: string,
  secret: string,
  nowMs = Date.now(),
): TicketPayload | null {
  if (typeof ticket !== 'string') return null;
  const parts = ticket.split('.');
  if (parts.length !== 7 || parts[0] !== 'v1') return null;
  const [, id, expStr, accountIdStr, serverIdStr, acctB64, sig] = parts;
  if (!id || !expStr || !accountIdStr || !serverIdStr || !acctB64 || !sig) return null;
  if (!/^[a-f0-9]{32}$/.test(id) || !/^[a-f0-9]{64}$/.test(sig)) return null;
  const exp = Number(expStr);
  const accountId = Number(accountIdStr);
  const serverId = Number(serverIdStr);
  if (!Number.isSafeInteger(exp) || !Number.isSafeInteger(accountId) || !Number.isSafeInteger(serverId)) {
    return null;
  }
  if (exp <= nowMs) return null;
  const data = `v1.${id}.${accountId}.${serverId}.${exp}`;
  const expectedSig = createHmac('sha256', secret).update(data, 'utf8').digest('hex');
  if (!constantTimeEqualString(sig, expectedSig)) return null;
  let account: string;
  try {
    account = Buffer.from(acctB64, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  return { id, accountId, account, serverId, exp };
}
