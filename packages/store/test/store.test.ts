import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import type { Artwork, LibraryIndex } from '@artwrapped/core';
import {
  artworkIdFor,
  openLibraryStore,
  rootKeyForPath,
} from '../src';

const tempDirs: string[] = [];

async function tempDb(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'artwrapped-store-'));
  tempDirs.push(dir);
  return path.join(dir, 'library.sqlite');
}

function makeArtwork(overrides: Partial<Artwork> = {}): Artwork {
  const relativePath = overrides.relativePath ?? 'piece.png';
  return {
    id: overrides.id ?? `old-${relativePath}`,
    rootPath: 'D:/Art',
    path: `D:/Art/${relativePath}`,
    relativePath,
    fileName: path.basename(relativePath),
    ext: '.png',
    format: 'png',
    bytes: 1234,
    width: 1200,
    height: 1500,
    contentHash: `hash-${relativePath}`,
    perceptualHash: null,
    date: '2026-01-02',
    dateSource: 'filename',
    dateConfidence: 0.8,
    datePrecision: 'day',
    dateKind: 'made',
    candidates: [
      {
        date: '2026-01-02',
        source: 'filename',
        confidence: 0.8,
        precision: 'day',
        detail: 'Filename date',
      },
    ],
    birthtime: '2026-01-02',
    mtime: '2026-01-02',
    isScreenshot: false,
    isCapture: false,
    camera: null,
    excluded: false,
    exclusionReason: null,
    duplicateOf: null,
    hidden: false,
    favorite: false,
    ...overrides,
  };
}

function makeIndex(artworks: Artwork[]): LibraryIndex {
  return {
    rootPath: 'D:\\Art',
    scannedAt: '2026-12-13T10:00:00.000Z',
    artworks,
    warnings: ['one warning'],
  };
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

describe('library store', () => {
  it('imports a legacy index and remaps ids and duplicates', async () => {
    const dbPath = await tempDb();
    const store = openLibraryStore(dbPath);
    const first = makeArtwork({ id: 'old-first', relativePath: 'first.png' });
    const second = makeArtwork({
      id: 'old-second',
      relativePath: 'second.png',
      duplicateOf: 'old-first',
      excluded: true,
      exclusionReason: 'Duplicate',
    });

    const imported = store.importLibraryIndex(makeIndex([first, second]), {
      'D:/Art|first.png': {
        date: '2025-12-24',
        precision: 'day',
        dateKind: 'made',
        hidden: true,
        favorite: true,
        note: 'Keep this one',
        updatedAt: '2026-12-13T11:00:00.000Z',
      },
    });

    const rootKey = rootKeyForPath('D:\\Art');
    const firstId = artworkIdFor(rootKey, 'first.png');
    const secondId = artworkIdFor(rootKey, 'second.png');

    expect(imported.artworks.map((artwork) => artwork.id)).toEqual([
      firstId,
      secondId,
    ]);
    expect(imported.artworks[1]?.duplicateOf).toBe(firstId);
    expect(store.counts()).toEqual({ roots: 1, artworks: 2, userState: 1 });
    expect(store.isEmpty()).toBe(false);
    store.close();
  });

  it('loads a persisted index after reopening', async () => {
    const dbPath = await tempDb();
    const store = openLibraryStore(dbPath);
    store.importLibraryIndex(
      makeIndex([makeArtwork({ relativePath: 'nested/one.png' })]),
      {},
    );
    store.close();

    const reopened = openLibraryStore(dbPath);
    const loaded = reopened.loadLibraryIndex();

    expect(loaded?.rootPath).toBe('D:\\Art');
    expect(loaded?.warnings).toEqual(['one warning']);
    expect(loaded?.artworks).toHaveLength(1);
    expect(loaded?.artworks[0]?.relativePath).toBe('nested/one.png');
    expect(loaded?.artworks[0]?.candidates).toHaveLength(1);
    expect(loaded?.artworks[0]?.date).toBe('2026-01-02');
    reopened.close();
  });

  it('replaces the index without dropping overrides', async () => {
    const dbPath = await tempDb();
    const store = openLibraryStore(dbPath);
    store.importLibraryIndex(makeIndex([makeArtwork()]), {
      'D:/Art|piece.png': {
        date: null,
        precision: 'unknown',
        dateKind: 'made',
        hidden: false,
        favorite: true,
      },
    });

    store.replaceLibraryIndex(
      makeIndex([
        makeArtwork({ relativePath: 'new-piece.png', id: 'new-old-id' }),
      ]),
    );

    expect(store.counts()).toEqual({ roots: 1, artworks: 1, userState: 1 });
    expect(store.loadLibraryIndex()?.artworks[0]?.relativePath).toBe(
      'new-piece.png',
    );
    store.close();
  });

  it('returns null for an empty database', async () => {
    const store = openLibraryStore(await tempDb());
    expect(store.loadLibraryIndex()).toBeNull();
    expect(store.counts()).toEqual({ roots: 0, artworks: 0, userState: 0 });
    store.close();
  });

  it('refuses a database from a newer schema', async () => {
    const dbPath = await tempDb();
    const raw = new DatabaseSync(dbPath);
    raw.exec('PRAGMA user_version = 99');
    raw.close();

    expect(() => openLibraryStore(dbPath)).toThrow(/newer than this app supports/);
  });

  it('fails loudly on a corrupt database', async () => {
    const dbPath = await tempDb();
    await fs.writeFile(dbPath, 'not a sqlite database', 'utf8');

    expect(() => openLibraryStore(dbPath)).toThrow();
  });

  it('queries effective, override-aware pages and counts', async () => {
    const store = openLibraryStore(await tempDb());
    const a = makeArtwork({ id: 'a', relativePath: 'a.png', date: '2026-01-01' });
    const b = makeArtwork({
      id: 'b',
      relativePath: 'b.png',
      date: '2026-02-01',
      isCapture: true,
      birthtime: '2026-03-01',
      mtime: '2026-03-02',
    });
    const c = makeArtwork({
      id: 'c',
      relativePath: 'c.png',
      date: null,
      birthtime: '2026-03-01',
      mtime: '2026-03-03',
    });
    const d = makeArtwork({
      id: 'd',
      relativePath: 'd.png',
      date: '2025-01-01',
      excluded: true,
      exclusionReason: 'Duplicate',
    });
    store.importLibraryIndex(makeIndex([a, b, c, d]), {
      'D:/Art|b.png': {
        date: null,
        precision: 'unknown',
        dateKind: 'made',
        hidden: true,
        favorite: true,
      },
      'D:/Art|c.png': {
        date: null,
        precision: 'unknown',
        dateKind: 'made',
        hidden: false,
        favorite: true,
      },
    });
    const imported = store.loadLibraryIndex();
    const idFor = (relativePath: string) =>
      imported?.artworks.find((artwork) => artwork.relativePath === relativePath)
        ?.id ?? '';
    const bId = idFor('b.png');
    const cId = idFor('c.png');

    const snapshot = store.getSnapshot(7);
    expect(snapshot.revision).toBe(7);
    expect(snapshot.rootPaths).toEqual(['D:\\Art']);
    expect(snapshot.summary).toMatchObject({
      total: 4,
      included: 3,
      dated: 2,
      undated: 1,
      captures: 1,
      hidden: 1,
      excluded: 1,
    });
    expect(snapshot.counts).toEqual({
      included: 2,
      undated: 1,
      captures: 0,
      hidden: 1,
      favorites: 2,
      excluded: 1,
      all: 4,
    });
    expect(snapshot.reviewCounts).toEqual({
      attention: 1,
      undated: 1,
      captured: 1,
      hidden: 1,
      favorites: 2,
      all: 3,
    });

    const included = store.queryLibrary({
      filter: 'included',
      offset: 0,
      limit: 1,
    });
    expect(included.items.map((item) => item.id)).toHaveLength(1);
    expect(included.total).toBe(2);
    expect(included.hasMore).toBe(true);
    const second = store.queryLibrary({
      filter: 'included',
      offset: 1,
      limit: 1,
    });
    expect(second.hasMore).toBe(false);

    const hidden = store.queryLibrary({ filter: 'hidden', offset: 0, limit: 10 });
    expect(hidden.items.map((item) => item.id)).toEqual([bId]);
    expect(hidden.items[0]?.hidden).toBe(true);

    const attention = store.queryReview({
      filter: 'attention',
      offset: 0,
      limit: 10,
    });
    expect(attention.items.map((item) => item.id)).toEqual([cId]);

    const detail = store.getArtwork(bId);
    expect(detail?.hidden).toBe(true);
    expect(detail?.favorite).toBe(true);
    store.close();
  });

  it('returns bulk copy groups with fixable members', async () => {
    const store = openLibraryStore(await tempDb());
    const rows = Array.from({ length: 6 }, (_, index) =>
      makeArtwork({
        id: `bulk-${index}`,
        relativePath: `bulk-${index}.png`,
        birthtime: '2026-03-01',
        mtime: `2026-03-0${index + 2}`,
        date: '2026-03-01',
      }),
    );
    store.importLibraryIndex(makeIndex(rows));

    const groups = store.getBulkCopyGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0]?.count).toBe(6);
    expect(groups[0]?.fixable).toHaveLength(6);
    store.close();
  });

  it('pages a 2,000-piece library without loading it all into the caller', async () => {
    const store = openLibraryStore(await tempDb());
    const artworks = Array.from({ length: 2000 }, (_, index) =>
      makeArtwork({
        id: `bulk-page-${index}`,
        relativePath: `page/piece-${String(index).padStart(4, '0')}.png`,
        date: `2026-${String(1 + (index % 12)).padStart(2, '0')}-01`,
        birthtime: '2026-01-01',
        mtime: '2026-01-02',
      }),
    );
    store.importLibraryIndex(makeIndex(artworks));

    const snapshot = store.getSnapshot(10);
    expect(snapshot.summary.total).toBe(2000);
    expect(snapshot.counts.included).toBe(2000);

    const first = store.queryLibrary({ filter: 'included', offset: 0, limit: 200 });
    const last = store.queryLibrary({ filter: 'included', offset: 1800, limit: 200 });
    expect(first.items).toHaveLength(200);
    expect(first.total).toBe(2000);
    expect(first.hasMore).toBe(true);
    expect(last.items).toHaveLength(200);
    expect(last.hasMore).toBe(false);
    expect(new Set(first.items.map((item) => item.id)).size).toBe(200);
    store.close();
  });
});
