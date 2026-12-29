import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { AuditLogger } from '@vlcm/security';
import {
  MemoryJsonPortalStore,
  MemorySessionStore,
  PortalHandler,
  loadPortalConfig,
} from '@vlcm/portal-api';
import { GameGateway } from './ws-gateway.js';
import { createAdminApiHandler } from './subsystems/admin-api.js';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

export interface UnifiedServerHandle {
  server: http.Server;
  gateway: GameGateway;
  portal: PortalHandler;
  port: number;
  close(): Promise<void>;
}

export async function startUnifiedServer(env: NodeJS.ProcessEnv = process.env): Promise<UnifiedServerHandle> {
  const config = loadPortalConfig(env);
  const store = new MemoryJsonPortalStore(env.STATE_FILE === '' ? null : config.stateFile);
  await store.load();
  const sessions = new MemorySessionStore();
  const audit = new AuditLogger();

  let draining = false;
  const portal = new PortalHandler({
    config,
    store,
    sessions,
    audit,
    isDraining: () => draining,
  });

  const gateway = new GameGateway({
    channelId: Number(env.CHANNEL_ID ?? 1),
    dataVersion: config.dataVersion,
    store,
    sessions,
    audit,
    worldDataDir: env.WORLD_DATA_DIR || undefined,
    walkGuardGraceMs: Number(env.WALK_GUARD_GRACE_MS ?? 350),
    saveIntervalMs: Number(env.SAVE_INTERVAL_MS ?? 1000),
  });

  const adminHandler = createAdminApiHandler({
    token: env.ADMIN_TOKEN ?? '',
    allowLocalNoToken: env.ADMIN_LOCAL === '1',
    allowRemote: env.ADMIN_REMOTE === '1',
    store,
    audit,
    gameCtx: gateway.ctx,
  });

  const clientDist = resolve(env.CLIENT_DIST_DIR ?? join(process.cwd(), 'apps/client/dist'));

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    void (async () => {
      if (await adminHandler(req, res, url)) return;
      if (await portal.handle(req, res, url)) return;

      // Static Client v2 serving (path-traversal safe, no source maps)
      if (existsSync(clientDist)) {
        const cleanPath = decodeURIComponent(url.pathname === '/' || url.pathname === '/choi/' ? '/index.html' : url.pathname);
        if (cleanPath.endsWith('.map')) {
          res.statusCode = 404;
          res.end('Not found');
          return;
        }
        const candidate = resolve(clientDist, `.${cleanPath}`);
        if (!candidate.startsWith(clientDist)) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        const target = existsSync(candidate) && statSync(candidate).isFile()
          ? candidate
          : join(clientDist, 'index.html');
        const ext = extname(target);
        res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Frame-Options', 'DENY');
        if (ext === '.html') {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (target.includes('assets')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
        res.end(readFileSync(target));
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true, message: 'VoLamChiMong unified server running (build apps/client for UI).' }));
    })().catch(() => {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end('Internal server error');
      }
    });
  });

  gateway.attachToServer(server);

  await new Promise<void>((resolveListen) => {
    server.listen(config.port, config.host, () => resolveListen());
  });
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : config.port;

  return {
    server,
    gateway,
    portal,
    port: actualPort,
    close: async () => {
      draining = true;
      await gateway.shutdown();
      await new Promise<void>((r) => server.close(() => r()));
      await store.close();
    },
  };
}

// Direct execution entrypoint
const isMain = process.argv[1]?.endsWith('dev-all.js') || process.argv[1]?.endsWith('dev-all.ts');
if (isMain) {
  void startUnifiedServer({
    ...process.env,
    ADMIN_LOCAL: process.env.ADMIN_LOCAL ?? '1',
    CAPTCHA_PROVIDER: process.env.CAPTCHA_PROVIDER ?? 'pow',
  }).then((h) => {
    console.log(`[vlcm] Unified dev server running at http://${process.env.HOST ?? '127.0.0.1'}:${h.port}/`);
    console.log(`[vlcm] Channels: 4 | Subsystems: ${h.gateway.registry.names.join(', ')}`);
    const stop = async () => {
      await h.close();
      process.exit(0);
    };
    process.on('SIGINT', () => void stop());
    process.on('SIGTERM', () => void stop());
  });
}
