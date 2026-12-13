import { mkdtemp, rm, stat } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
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
  const db = await stat(path.join(dataDir, 'library.sqlite'));
  console.log(`PACKAGED LIBRARY DB: ${db.size} bytes`);
  const database = new DatabaseSync(path.join(dataDir, 'library.sqlite'));
  const schema = database.prepare('PRAGMA user_version').get();
  const stored = database
    .prepare('SELECT COUNT(*) AS count FROM artworks')
    .get();
  database.close();
  console.log(`PACKAGED LIBRARY SCHEMA: ${JSON.stringify(schema)} ${JSON.stringify(stored)}`);
  if (Number(stored?.count ?? 0) <= 0) {
    throw new Error('Packaged app created an empty library database.');
  }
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
