import http from 'node:http';
import { AuditLogger } from '@vlcm/security';
import { MemoryJsonPortalStore, MemorySessionStore, loadPortalConfig } from '@vlcm/portal-api';
import { GameGateway } from './ws-gateway.js';
import { createAdminApiHandler } from './subsystems/admin-api.js';

async function main(): Promise<void> {
  const config = loadPortalConfig();
  const store = new MemoryJsonPortalStore(config.stateFile);
  await store.load();
  const sessions = new MemorySessionStore();
  const audit = new AuditLogger();
  const channelId = Number(process.env.CHANNEL_ID ?? 1);
  const port = Number(process.env.GAME_PORT ?? process.env.PORT ?? 3102);

  const gateway = new GameGateway({
    channelId,
    dataVersion: config.dataVersion,
    store,
    sessions,
    audit,
    worldDataDir: process.env.WORLD_DATA_DIR || undefined,
  });

  const adminHandler = createAdminApiHandler({
    token: process.env.ADMIN_TOKEN ?? '',
    allowLocalNoToken: process.env.ADMIN_LOCAL === '1',
    allowRemote: process.env.ADMIN_REMOTE === '1',
    store,
    audit,
    gameCtx: gateway.ctx,
  });

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`);
    void (async () => {
      if (url.pathname === '/healthz') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, channelId, eventLoopP95Ms: gateway.eventLoopP95Ms, online: gateway.ctx.clients.size }));
        return;
      }
      if (await adminHandler(req, res, url)) return;
      res.statusCode = 404;
      res.end('Not found');
    })();
  });
  gateway.attachToServer(server);

  server.listen(port, config.host, () => {
    console.log(`[game-server] Channel ${channelId} listening on ws://${config.host}:${port}/ws`);
  });

  const stop = async () => {
    await gateway.shutdown();
    server.close();
    await store.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
}

void main();
