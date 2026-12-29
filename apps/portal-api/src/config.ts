import { randomBytes } from 'node:crypto';
import { PROTO_VERSION } from '@vlcm/protocol';

export interface PortalConfig {
  nodeEnv: string;
  host: string;
  port: number;
  serverId: number;
  serverName: string;
  dataVersion: string;
  protoVersion: number;
  ticketHmacSecret: string;
  sessionTtlMs: number;
  rememberTtlMs: number;
  ticketTtlMs: number;
  openLogin: boolean;
  captchaProvider: 'noop' | 'pow' | 'turnstile';
  powDifficulty: number;
  turnstileSecret: string;
  stateFile: string;
  mysqlUrl: string;
  redisUrl: string;
  channelCount: number;
  channelCapacity: number;
  allowedOrigin: string;
  legacyResKey: string;
}

export function loadPortalConfig(env: NodeJS.ProcessEnv = process.env): PortalConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';

  const ticketHmacSecret =
    env.TICKET_HMAC_SECRET && env.TICKET_HMAC_SECRET.length > 0
      ? env.TICKET_HMAC_SECRET
      : isProd
        ? ''
        : `dev-ephemeral-${randomBytes(24).toString('hex')}`;

  const openLogin = env.OPEN_LOGIN === '1';
  const captchaProvider = (env.CAPTCHA_PROVIDER ?? (isProd ? 'pow' : 'noop')) as PortalConfig['captchaProvider'];

  if (isProd) {
    if (ticketHmacSecret.length < 32) {
      throw new Error('[portal-api] FATAL: TICKET_HMAC_SECRET must be >= 32 chars in production.');
    }
    if (openLogin) {
      throw new Error('[portal-api] FATAL: OPEN_LOGIN=1 is forbidden in production.');
    }
    if (captchaProvider === 'noop') {
      throw new Error('[portal-api] FATAL: CAPTCHA_PROVIDER=noop is forbidden in production.');
    }
    if (captchaProvider === 'turnstile' && !env.TURNSTILE_SECRET) {
      throw new Error('[portal-api] FATAL: TURNSTILE_SECRET is required when CAPTCHA_PROVIDER=turnstile.');
    }
  }

  return {
    nodeEnv,
    host: env.HOST ?? '127.0.0.1',
    port: Number(env.PORTAL_PORT ?? env.PORT ?? 3101),
    serverId: Number(env.SERVER_ID ?? 1),
    serverName: env.SERVER_NAME ?? 'Võ Lâm Chi Mộng S1',
    dataVersion: env.DATA_VERSION ?? 'vlcm-v2-20261229',
    protoVersion: Number(env.PROTO_VERSION ?? PROTO_VERSION),
    ticketHmacSecret,
    sessionTtlMs: Number(env.SESSION_TTL_MS ?? 3_600_000),
    rememberTtlMs: 30 * 24 * 3_600_000,
    ticketTtlMs: 120_000,
    openLogin,
    captchaProvider,
    powDifficulty: Number(env.CAPTCHA_POW_DIFFICULTY ?? 12),
    turnstileSecret: env.TURNSTILE_SECRET ?? '',
    stateFile: env.STATE_FILE ?? './local-data/state.json',
    mysqlUrl: env.MYSQL_URL ?? '',
    redisUrl: env.REDIS_URL ?? '',
    channelCount: Math.max(1, Number(env.CHANNEL_COUNT ?? 4)),
    channelCapacity: Math.max(50, Number(env.CHANNEL_CAPACITY ?? 1000)),
    allowedOrigin: env.VLCM_ALLOWED_ORIGIN ?? '',
    legacyResKey: env.LEGACY_RES_KEY ?? '',
  };
}
