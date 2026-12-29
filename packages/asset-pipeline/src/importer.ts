import { mkdirSync, readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { generateManifestKeyPair } from '@vlcm/security';
import { deriveContentAddressedPath, encodeVre1 } from './resenc.js';
import { buildSignedManifest, sha256Hex, type ManifestEntry } from './manifest.js';

export interface ImportOptions {
  sourceDir: string;
  outDir: string;
  assetKey: Buffer;
  version: string;
  privateKeyPem?: string;
}

export interface ImportResult {
  count: number;
  manifestPath: string;
  publicKeyPem: string;
}

export function importResolvedDataPack(opts: ImportOptions): ImportResult {
  const resolvedRoot = resolve(opts.sourceDir, 'resolved-data');
  if (!existsSync(resolvedRoot)) {
    throw new Error(`resolved-data directory not found under ${opts.sourceDir}`);
  }
  const outRoot = resolve(opts.outDir);
  mkdirSync(outRoot, { recursive: true });

  const keyPair = opts.privateKeyPem
    ? { privateKeyPem: opts.privateKeyPem, publicKeyPem: '' }
    : generateManifestKeyPair();

  const entries: ManifestEntry[] = [];
  const subdirs = ['scene', 'map'];

  for (const sub of subdirs) {
    const dir = join(resolvedRoot, sub);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json') && !file.endsWith('.vmap')) continue;
      const full = join(dir, file);
      const raw = readFileSync(full);
      const logicalPath = `data/${sub}/${file}`;
      const vresPath = deriveContentAddressedPath(logicalPath, opts.assetKey);
      const encoded = encodeVre1(raw, opts.assetKey, true);
      const dest = join(outRoot, vresPath);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, encoded);
      entries.push({
        logicalPath,
        vresPath,
        sha256: sha256Hex(encoded),
        bytes: encoded.byteLength,
      });
    }
  }

  const signed = buildSignedManifest(opts.version, entries, keyPair.privateKeyPem);
  const manifestPath = join(outRoot, 'manifest.signed.json');
  writeFileSync(manifestPath, JSON.stringify(signed, null, 2), 'utf8');
  return { count: entries.length, manifestPath, publicKeyPem: keyPair.publicKeyPem };
}
