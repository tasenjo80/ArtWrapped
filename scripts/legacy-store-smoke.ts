import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import sharp from 'sharp';
import { parseConfig } from '@artwrapped/config';
import { scanLibrary } from '@artwrapped/scanner';
import { openLibraryStore } from '@artwrapped/store';
import type { LibraryIndex } from '@artwrapped/core';

const root = path.resolve('.');
const fixtureRoot = path.join(root, 'fixtures/demo-art');
const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'artwrapped-legacy-data-'));
const legacyThumbs = await fs.mkdtemp(
  path.join(os.tmpdir(), 'artwrapped-legacy-thumbs-'),
);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function archiveExists(): Promise<boolean> {
  try {
    await fs.access(path.join(dataDir, 'index.v0.2.json'));
    return true;
  } catch {
    return false;
  }
}

async function completeNetworkChoice(
  page: import('playwright').Page,
): Promise<void> {
  const overlay = page.locator('.onboarding-overlay');
  if ((await overlay.count()) === 0) return;
  const updateCheck = page.locator('.onboarding-choice input');
  if (await updateCheck.isChecked()) await updateCheck.uncheck();
  await page.getByRole('button', { name: 'Done' }).click();
  await overlay.waitFor({ state: 'detached', timeout: 10_000 });
}

async function launchAndReadTitle(): Promise<string> {
  const app = await electron.launch({
    args: [path.join(root, 'apps/app')],
    cwd: root,
    env: {
      ...process.env,
      ARTWRAPPED_DATA_DIR: dataDir,
    },
  });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector('.library-title', { timeout: 60_000 });
    await completeNetworkChoice(page);
    return await page.locator('.library-title').innerText();
  } finally {
    await app.close();
  }
}

async function demoteThumbsToV02(index: LibraryIndex): Promise<void> {
  for (const artwork of index.artworks) {
    const thumb = path.join(legacyThumbs, `${artwork.contentHash}-thumb.webp`);
    const legacy = path.join(legacyThumbs, `${artwork.contentHash}.webp`);
    await sharp(artwork.path, { failOn: 'none' })
      .rotate()
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(legacy);
    await fs.rm(thumb, { force: true });
  }
}

async function launchRescanAndCheckThumb(hash: string): Promise<string> {
  const app = await electron.launch({
    args: [path.join(root, 'apps/app')],
    cwd: root,
    env: {
      ...process.env,
      ARTWRAPPED_DATA_DIR: dataDir,
    },
  });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector('.library-title', { timeout: 60_000 });
    await completeNetworkChoice(page);
    const title = await page.locator('.library-title').innerText();
    await page.getByRole('button', { name: 'Re-scan' }).click();
    try {
      await page.waitForSelector('.scan-overlay', { state: 'visible', timeout: 5000 });
    } catch {
      // A tiny library can finish before the overlay is observed.
    }
    await page
      .waitForSelector('.scan-overlay', { state: 'detached', timeout: 120_000 })
      .catch(() => undefined);
    let migrated = false;
    for (let attempt = 0; attempt < 120; attempt += 1) {
      try {
        await fs.access(path.join(dataDir, 'thumbs', `${hash}-thumb.webp`));
        migrated = true;
        break;
      } catch {
        await page.waitForTimeout(500);
      }
    }
    assert(migrated, 'Re-scan did not migrate the v0.2 thumbnail to a 480px thumb.');
    return title;
  } finally {
    await app.close();
  }
}

try {
  const config = parseConfig({
    library: { roots: [{ path: fixtureRoot }] },
    photos: { sketchbook: 'capture-date' },
  });
  const index = await scanLibrary({
    rootPath: fixtureRoot,
    config,
    thumbsDir: legacyThumbs,
  });
  assert(index.artworks.length > 0, 'Demo scan produced no artworks.');

  await demoteThumbsToV02(index);
  await fs.cp(legacyThumbs, path.join(dataDir, 'thumbs'), { recursive: true });
  await fs.writeFile(
    path.join(dataDir, 'config.json'),
    `${JSON.stringify(config, null, 2)}\n`,
    'utf8',
  );
  await fs.writeFile(
    path.join(dataDir, 'index.json'),
    JSON.stringify(index),
    'utf8',
  );

  const first = index.artworks[0];
  assert(first, 'Demo scan has no first artwork.');
  const legacyThumbsOnDisk = await fs.readdir(path.join(dataDir, 'thumbs'));
  assert(
    legacyThumbsOnDisk.includes(`${first.contentHash}.webp`),
    'Simulated v0.2 data dir is missing its legacy thumbnail.',
  );
  assert(
    !legacyThumbsOnDisk.includes(`${first.contentHash}-thumb.webp`),
    'Simulated v0.2 data dir should not contain a 480px thumb.',
  );
  const overrideKey = `${fixtureRoot.replace(/\\/g, '/')}|${first.relativePath}`;
  await fs.writeFile(
    path.join(dataDir, 'overrides.json'),
    JSON.stringify(
      {
        version: 1,
        entries: {
          [overrideKey]: {
            date: '2025-02-02',
            precision: 'day',
            dateKind: 'made',
            hidden: false,
            favorite: true,
            note: 'legacy migration smoke',
            updatedAt: new Date().toISOString(),
          },
        },
      },
      null,
      2,
    ),
    'utf8',
  );

  const firstTitle = await launchAndReadTitle();
  assert(
    firstTitle.includes('pieces across'),
    `Unexpected first-launch title: ${firstTitle}`,
  );
  assert(await archiveExists(), 'Legacy index was not archived.');
  try {
    await fs.access(path.join(dataDir, 'index.json'));
    throw new Error('Legacy index.json still exists after import.');
  } catch (error) {
    if (error instanceof Error && error.message.includes('still exists')) throw error;
  }

  const secondTitle = await launchAndReadTitle();
  assert(
    secondTitle === firstTitle,
    `DB reload changed the library: ${secondTitle} !== ${firstTitle}`,
  );

  const rescanTitle = await launchRescanAndCheckThumb(first.contentHash);
  assert(
    rescanTitle === firstTitle,
    `Re-scan changed the library: ${rescanTitle} !== ${firstTitle}`,
  );
  const migratedThumbs = await fs.readdir(path.join(dataDir, 'thumbs'));
  assert(
    migratedThumbs.includes(`${first.contentHash}-thumb.webp`),
    '480px thumb missing after the legacy rescan.',
  );
  assert(
    migratedThumbs.includes(`${first.contentHash}-preview.webp`),
    'Legacy v0.2 thumb was not moved into the preview cache.',
  );
  assert(
    !migratedThumbs.includes(`${first.contentHash}.webp`),
    'Legacy v0.2 thumb still exists after migration.',
  );

  const store = openLibraryStore(path.join(dataDir, 'library.sqlite'));
  const counts = store.counts();
  const favorite = store
    .queryLibrary({ filter: 'favorites', offset: 0, limit: 10 })
    .items.find((item) => item.relativePath === first.relativePath);
  store.close();
  assert(
    counts.artworks === index.artworks.length,
    `Store has ${counts.artworks} artworks, expected ${index.artworks.length}.`,
  );
  assert(counts.userState === 1, `Store has ${counts.userState} user states, expected 1.`);
  assert(
    favorite?.date === '2025-02-02' && favorite.favorite,
    'Legacy date override did not survive the store migration.',
  );

  console.log(`LEGACY SMOKE: ${firstTitle}`);
  console.log(
    `LEGACY SMOKE: ${counts.artworks} artworks, ${counts.userState} override, thumb migrated`,
  );
  console.log('Legacy store migration smoke passed.');
} finally {
  await fs.rm(dataDir, { recursive: true, force: true });
  await fs.rm(legacyThumbs, { recursive: true, force: true });
}
