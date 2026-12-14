import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { parseConfig } from '@artwrapped/config';
import { openLibraryStore, type LibraryStore } from '@artwrapped/store';
import { ScanCancelledError, scanLibraryIncremental } from '../src';

const tempDirs: string[] = [];
let store: LibraryStore | null = null;

async function tempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function writeImage(
  root: string,
  name: string,
  color: { r: number; g: number; b: number },
): Promise<void> {
  await fs.mkdir(root, { recursive: true });
  await sharp({
    create: { width: 400, height: 500, channels: 3, background: color },
  })
    .jpeg({ quality: 82 })
    .toFile(path.join(root, name));
}

async function makeRoots(): Promise<{
  rootA: string;
  rootB: string;
  thumbsDir: string;
  store: LibraryStore;
}> {
  const base = await tempDir('artwrapped-incremental-');
  const rootA = path.join(base, 'root-a');
  const rootB = path.join(base, 'root-b');
  const thumbsDir = path.join(base, 'thumbs');
  await fs.mkdir(rootA, { recursive: true });
  await fs.mkdir(rootB, { recursive: true });
  const db = openLibraryStore(path.join(base, 'library.sqlite'));
  store = db;
  return { rootA, rootB, thumbsDir, store: db };
}

function configFor(rootA: string, rootB?: string) {
  return parseConfig({
    library: {
      roots: [{ path: rootA }, ...(rootB ? [{ path: rootB }] : [])],
    },
    photos: { sketchbook: 'capture-date' },
  });
}

afterEach(async () => {
  store?.close();
  store = null;
  await Promise.all(
    tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe('incremental scanner', () => {
  it('adds, reuses, updates, soft-deletes and restores files', async () => {
    const { rootA, thumbsDir, store: db } = await makeRoots();
    await writeImage(rootA, '2026-01-01-first.jpg', { r: 220, g: 40, b: 40 });
    await writeImage(rootA, '2026-01-02-second.jpg', { r: 40, g: 180, b: 80 });
    const config = configFor(rootA);

    const first = await scanLibraryIncremental({
      roots: [rootA],
      config,
      thumbsDir,
      store: db,
    });
    expect(first.summary.added, JSON.stringify(first.summary)).toBe(2);
    expect(first.index.artworks).toHaveLength(2);
    expect(first.index.rootPaths).toEqual([rootA]);

    const warm = await scanLibraryIncremental({
      roots: [rootA],
      config,
      thumbsDir,
      store: db,
    });
    expect(warm.summary.unchanged).toBe(2);
    expect(warm.summary.added).toBe(0);
    expect(warm.summary.updated).toBe(0);

    await writeImage(rootA, '2026-01-02-second.jpg', { r: 20, g: 20, b: 220 });
    const changed = await scanLibraryIncremental({
      roots: [rootA],
      config,
      thumbsDir,
      store: db,
    });
    expect(changed.summary.updated).toBe(1);
    expect(changed.summary.unchanged).toBe(1);

    const second = path.join(rootA, '2026-01-02-second.jpg');
    await fs.utimes(second, new Date(), new Date(Date.now() + 5_000));
    const touched = await scanLibraryIncremental({
      roots: [rootA],
      config,
      thumbsDir,
      store: db,
    });
    expect(touched.summary.updated).toBe(1);
    expect(touched.summary.unchanged).toBe(1);

    await fs.rm(path.join(rootA, '2026-01-01-first.jpg'));
    const deleted = await scanLibraryIncremental({
      roots: [rootA],
      config,
      thumbsDir,
      store: db,
    });
    expect(deleted.summary.missing).toBe(1);
    expect(deleted.index.artworks).toHaveLength(1);
    const cached = db.getRootFiles(rootA);
    expect(cached.get('2026-01-01-first.jpg')?.missing).toBe(true);

    await writeImage(rootA, '2026-01-01-first.jpg', { r: 220, g: 40, b: 40 });
    const restored = await scanLibraryIncremental({
      roots: [rootA],
      config,
      thumbsDir,
      store: db,
    });
    expect(restored.summary.restored).toBe(1);
    expect(restored.index.artworks).toHaveLength(2);
  });

  it('scans multiple roots and recomputes dates without re-reading files', async () => {
    const { rootA, rootB, thumbsDir, store: db } = await makeRoots();
    await writeImage(rootA, '2026-02-01-a.jpg', { r: 80, g: 80, b: 80 });
    await writeImage(rootB, '2026-02-02-b.jpg', { r: 120, g: 120, b: 120 });
    const config = configFor(rootA, rootB);

    const first = await scanLibraryIncremental({
      roots: [rootA, rootB],
      config,
      thumbsDir,
      store: db,
    });
    expect(first.index.artworks).toHaveLength(2);
    expect(first.index.rootPaths).toHaveLength(2);
    const persisted = db.loadLibraryIndex();
    expect(persisted?.rootPaths).toHaveLength(2);
    expect(persisted?.artworks).toHaveLength(2);
    expect(new Set(first.index.artworks.map((artwork) => artwork.rootPath))).toEqual(
      new Set([rootA, rootB]),
    );

    const strictConfig = parseConfig({
      ...config,
      dating: { ...config.dating, minConfidence: 1 },
    });
    const second = await scanLibraryIncremental({
      roots: [rootA, rootB],
      config: strictConfig,
      thumbsDir,
      store: db,
    });
    expect(second.summary.unchanged).toBe(0);
    expect(second.summary.updated).toBe(2);
    expect(second.index.artworks.every((artwork) => artwork.date === null)).toBe(true);
  });

  it('upgrades a legacy v0.2 thumbnail on a stat-only rescan', async () => {
    const { rootA, thumbsDir, store: db } = await makeRoots();
    await writeImage(rootA, '2026-04-01-legacy.jpg', { r: 90, g: 150, b: 190 });
    const config = configFor(rootA);

    const first = await scanLibraryIncremental({
      roots: [rootA],
      config,
      thumbsDir,
      store: db,
    });
    const artwork = first.index.artworks[0];
    expect(artwork).toBeDefined();
    if (!artwork) throw new Error('Scan produced no artwork.');

    const thumb = path.join(thumbsDir, `${artwork.contentHash}-thumb.webp`);
    const legacy = path.join(thumbsDir, `${artwork.contentHash}.webp`);
    const preview = path.join(thumbsDir, `${artwork.contentHash}-preview.webp`);
    await fs.rename(thumb, legacy);
    const future = new Date(Date.now() + 60_000);
    await fs.utimes(artwork.path, future, future);

    const second = await scanLibraryIncremental({
      roots: [rootA],
      config,
      thumbsDir,
      store: db,
    });
    expect(second.summary.updated).toBe(1);
    const files = await fs.readdir(thumbsDir);
    expect(files).toContain(`${artwork.contentHash}-thumb.webp`);
    expect(files).toContain(`${artwork.contentHash}-preview.webp`);
    expect(files).not.toContain(`${artwork.contentHash}.webp`);
  });

  it('stops before scanning when the signal is aborted', async () => {
    const { rootA, thumbsDir, store: db } = await makeRoots();
    await writeImage(rootA, '2026-03-01-a.jpg', { r: 60, g: 60, b: 60 });
    const controller = new AbortController();
    controller.abort();

    await expect(
      scanLibraryIncremental({
        roots: [rootA],
        config: configFor(rootA),
        thumbsDir,
        store: db,
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(ScanCancelledError);
  });
});
