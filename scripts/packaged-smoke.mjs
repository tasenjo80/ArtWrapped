import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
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
  const consent = page.locator('.onboarding-overlay');
  if ((await consent.count()) > 0) {
    const updateCheck = page.locator('.onboarding-choice input');
    if (await updateCheck.isChecked()) await updateCheck.uncheck();
    await page.getByRole('button', { name: 'Done' }).click();
    await consent.waitFor({ state: 'detached', timeout: 10_000 });
  }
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
  const thumbs = await readdir(path.join(dataDir, 'thumbs'));
  const thumb = thumbs.find((file) => file.endsWith('-thumb.webp'));
  if (!thumb) {
    throw new Error('Packaged app did not generate a 480px thumbnail.');
  }
  const thumbMeta = await sharp(
    await readFile(path.join(dataDir, 'thumbs', thumb)),
  ).metadata();
  console.log(
    `PACKAGED THUMB: ${thumbMeta.width}x${thumbMeta.height} ${thumb}`,
  );
  if (Math.max(thumbMeta.width ?? 0, thumbMeta.height ?? 0) > 480) {
    throw new Error('Packaged thumbnail exceeds the 480px long edge.');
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
