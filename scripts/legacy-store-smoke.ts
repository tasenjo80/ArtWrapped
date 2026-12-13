import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { parseConfig } from '@artwrapped/config';
import { scanLibrary } from '@artwrapped/scanner';
import { openLibraryStore } from '@artwrapped/store';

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
    return await page.locator('.library-title').innerText();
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

  await fs.cp(legacyThumbs, path.join(dataDir, 'thumbs'), { recursive: true });
  await fs.writeFile(
    path.join(dataDir, 'index.json'),
    JSON.stringify(index),
    'utf8',
  );

  const first = index.artworks[0];
  assert(first, 'Demo scan has no first artwork.');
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

  const store = openLibraryStore(path.join(dataDir, 'library.sqlite'));
  const counts = store.counts();
  store.close();
  assert(
    counts.artworks === index.artworks.length,
    `Store has ${counts.artworks} artworks, expected ${index.artworks.length}.`,
  );
  assert(counts.userState === 1, `Store has ${counts.userState} user states, expected 1.`);

  console.log(`LEGACY SMOKE: ${firstTitle}`);
  console.log(`LEGACY SMOKE: ${counts.artworks} artworks, ${counts.userState} override`);
  console.log('Legacy store migration smoke passed.');
} finally {
  await fs.rm(dataDir, { recursive: true, force: true });
  await fs.rm(legacyThumbs, { recursive: true, force: true });
}
