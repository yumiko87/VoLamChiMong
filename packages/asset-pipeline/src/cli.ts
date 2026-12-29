import { randomBytes } from 'node:crypto';
import { importResolvedDataPack } from './importer.js';

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

const sourceDir = getArg('source');
const outDir = getArg('out') ?? './assets-pack';
const version = getArg('version') ?? `pack-${new Date().toISOString().slice(0, 10)}`;

if (!sourceDir) {
  console.error('Usage: vlcm-import-assets --source <Vo-lam-chi-mong-Offline/mongchiton-runtime> [--out ./assets-pack]');
  process.exit(1);
}

const keyHex = process.env.ASSET_MASTER_KEY;
const assetKey = keyHex && /^[a-f0-9]{64}$/i.test(keyHex)
  ? Buffer.from(keyHex, 'hex')
  : randomBytes(32);

if (!keyHex) {
  console.warn('[assets:import] ASSET_MASTER_KEY not set — generated ephemeral key for this import.');
}

const result = importResolvedDataPack({
  sourceDir,
  outDir,
  assetKey,
  version,
  privateKeyPem: process.env.MANIFEST_ED25519_PRIVATE_KEY || undefined,
});

console.log(`[assets:import] Imported ${result.count} file(s) -> ${result.manifestPath}`);
