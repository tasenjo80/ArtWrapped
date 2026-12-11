import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../fixtures/demo-art');
const manifestPath = path.join(root, '.fixture-times.json');

const entries = JSON.parse(await fs.readFile(manifestPath, 'utf8'));

if (process.platform === 'win32') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      path.join(__dirname, 'apply-demo-times.ps1'),
      '-Root',
      root,
    ],
    { stdio: 'inherit' },
  );
} else {
  for (const entry of entries) {
    const full = path.join(root, entry.path);
    const modified = new Date(entry.modified.replace(' ', 'T'));
    await fs.utimes(full, modified, modified);
  }
  console.log(`Applied modified times to ${entries.length} demo files.`);
}
