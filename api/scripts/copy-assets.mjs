import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const assetsSrc = path.join(apiRoot, 'src/assets');
const assetsDest = path.join(apiRoot, 'dist/assets');

if (!existsSync(assetsSrc)) {
  console.warn('No src/assets folder to copy.');
  process.exit(0);
}

mkdirSync(assetsDest, { recursive: true });
cpSync(assetsSrc, assetsDest, { recursive: true });
console.info('Copied src/assets → dist/assets');
