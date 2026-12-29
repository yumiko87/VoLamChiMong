import { loadPortalConfig } from './config.js';
import { MemoryJsonPortalStore, MemorySessionStore } from './store.js';
import { startPortalServer } from './server.js';

async function main(): Promise<void> {
  const config = loadPortalConfig();
  const store = new MemoryJsonPortalStore(config.stateFile);
  await store.load();
  const sessions = new MemorySessionStore();

  let draining = false;
  const server = startPortalServer({
    config,
    store,
    sessions,
    isDraining: () => draining,
  });

  server.listen(config.port, config.host, () => {
    console.log(`[portal-api] Listening on http://${config.host}:${config.port} (env=${config.nodeEnv}, storage=${store.storageKind})`);
  });

  const shutdown = async () => {
    draining = true;
    server.close();
    await store.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();
