import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(process.cwd());
const roots = [
  'packages/protocol/dist',
  'packages/security/dist',
  'packages/world-engine/dist',
  'packages/asset-pipeline/dist',
  'apps/portal-api/dist',
  'apps/game-server/dist',
];

/** @type {string[]} */
const files = [];

/** @param {string} dir */
function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full);
    } else if (name.endsWith('.test.js')) {
      files.push(full);
    }
  }
}

for (const rel of roots) {
  walk(join(root, rel));
}

if (files.length === 0) {
  console.error('[test] No compiled *.test.js files found. Run `npm run build` first.');
  process.exit(1);
}

files.sort();
console.log(`[test] Running ${files.length} test suite(s):`);
for (const f of files) {
  console.log(`  - ${f.replace(root, '.')}`);
}

const result = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
  cwd: root,
});

process.exit(result.status ?? 1);
