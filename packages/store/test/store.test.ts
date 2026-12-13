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
});
