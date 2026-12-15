/**
 * Local / correct CI: compile only.
 * Render workaround: many services mistakenly set Start Command to
 * `npm install && npm run build`. When RENDER=true, keep the process alive
 * by starting the API after tsc so the port scanner succeeds.
 *
 * Preferred Render settings remain:
 *   Build Command : npm run render:build
 *   Start Command : npm start
 */
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.dirname(fileURLToPath(new URL('.', import.meta.url)));
const apiRoot = path.join(root, '..');

const compile = spawnSync('npx', ['tsc', '-p', 'tsconfig.json'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  cwd: apiRoot,
});

if (compile.status !== 0) {
  process.exit(compile.status ?? 1);
}

// tsc does not copy static assets — keep brand logo available at runtime.
const assetsSrc = path.join(apiRoot, 'src/assets');
const assetsDest = path.join(apiRoot, 'dist/assets');
if (existsSync(assetsSrc)) {
  mkdirSync(assetsDest, { recursive: true });
  cpSync(assetsSrc, assetsDest, { recursive: true });
}

if (process.env.RENDER === 'true') {
  console.info('RENDER detected after compile — starting API (prefer Start Command: npm start).');
  await import(new URL('../dist/index.js', import.meta.url).href);
}
