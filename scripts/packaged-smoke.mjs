import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const exe = path.resolve('release/win-unpacked/ArtWrapped.exe');
const fixtureRoot = path.resolve('fixtures/demo-art');
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'artwrapped-packaged-'));

let app;
try {
  app = await electron.launch({
    executablePath: exe,
    args: [],
    env: {
      ...process.env,
      ARTWRAPPED_DATA_DIR: dataDir,
      ARTWRAPPED_DEMO_ROOT: fixtureRoot,
    },
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.waitForSelector('.library-title', { timeout: 60_000 });
  const title = await page.locator('.library-title').innerText();
  console.log(`PACKAGED LIBRARY: ${title}`);
  await page.getByRole('button', { name: /Play the show/i }).click();
  await page.waitForSelector('.aw-player', { timeout: 10_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(os.tmpdir(), 'artwrapped-packaged-smoke.png') });
  if (errors.length) {
    console.error('PACKAGED ERRORS:\n' + errors.join('\n'));
    process.exitCode = 1;
  }
  console.log('Packaged app smoke passed.');
} finally {
  if (app) await app.close();
  await rm(dataDir, { recursive: true, force: true });
}
