const SENSITIVE_KEY_RE = /(pass(word)?|token|secret|authorization|ticket|privatekey|masterkey|cookie|apikey)/i;

export function redactSensitive(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[MAX_DEPTH]';
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(k)) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactSensitive(v, depth + 1);
    }
  }
  return out;
}

export interface AuditEvent {
  ts: string;
  level: 'info' | 'warn' | 'security';
  action: string;
  actor: string;
  ip?: string;
  details: Record<string, unknown>;
}

export class AuditLogger {
  private readonly buffer: AuditEvent[] = [];

  constructor(private readonly maxMemory = 500, private readonly sink?: (ev: AuditEvent) => void) {}

  log(
    action: string,
    actor: string,
    details: Record<string, unknown> = {},
    opts: { level?: AuditEvent['level']; ip?: string } = {},
  ): AuditEvent {
    const event: AuditEvent = {
      ts: new Date().toISOString(),
      level: opts.level ?? 'info',
      action,
      actor,
      ip: opts.ip,
      details: redactSensitive(details) as Record<string, unknown>,
    };
    this.buffer.push(event);
    if (this.buffer.length > this.maxMemory) {
      this.buffer.shift();
    }
    this.sink?.(event);
    return event;
  }

  recent(limit = 50): AuditEvent[] {
    return this.buffer.slice(-limit);
  }
}
