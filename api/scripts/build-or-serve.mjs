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
import { spawnSync } from 'node:child_process';

const compile = spawnSync('npx', ['tsc', '-p', 'tsconfig.json'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (compile.status !== 0) {
  process.exit(compile.status ?? 1);
}

if (process.env.RENDER === 'true') {
  console.info('RENDER detected after compile — starting API (prefer Start Command: npm start).');
  await import(new URL('../dist/index.js', import.meta.url).href);
}
