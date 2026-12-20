import { cpSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const source = resolve('src/lib/template');
const destination = resolve('dist/lib/template');

if (!existsSync(source)) {
  throw new Error(`Template source directory not found: ${source}`);
}

rmSync(destination, { recursive: true, force: true });
cpSync(source, destination, { recursive: true });

console.log(`Copied templates to ${destination}`);
