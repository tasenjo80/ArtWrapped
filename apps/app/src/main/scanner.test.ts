import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseConfig } from '@artwrapped/config';
import type { LibraryIndex } from '@artwrapped/core';
import { scanLibrary } from './scanner';

const fixtureRoot = path.resolve('fixtures/demo-art');
let thumbsDir = '';
let index: LibraryIndex;

interface FixtureExpectation {
  path: string;
  note: string;
  expected: {
    date: string | null;
    source: string;
    precision: string;
    kind: string;
    excluded: boolean;
    indexed: boolean;
  };
}

interface FixtureManifest {
  pieces: FixtureExpectation[];
}

describe('scanner on the demo library', () => {
  beforeAll(async () => {
    thumbsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'artwrapped-thumbs-'));
    const config = parseConfig({
      library: {
        roots: [{ path: fixtureRoot }],
        minLongEdge: 200,
        screenshots: 'auto',
      },
      photos: { sketchbook: 'capture-date' },
    });
    index = await scanLibrary({ rootPath: fixtureRoot, config, thumbsDir });
  }, 180_000);

  afterAll(async () => {
    await fs.rm(thumbsDir, { recursive: true, force: true });
  });

  it('indexes every eligible fixture and skips tiny files', async () => {
    const raw = await fs.readFile(path.join(fixtureRoot, 'manifest.json'), 'utf8');
    const manifest = JSON.parse(raw) as FixtureManifest;
    const expectedIndexed = manifest.pieces.filter((entry) => entry.expected.indexed);

    expect(index.artworks).toHaveLength(expectedIndexed.length);
    expect(index.artworks.some((artwork) => artwork.relativePath === 'tiny/icon.png')).toBe(false);
  });

  it('matches the manifest date, source, precision and kind', async () => {
    const raw = await fs.readFile(path.join(fixtureRoot, 'manifest.json'), 'utf8');
    const manifest = JSON.parse(raw) as FixtureManifest;
    const byPath = new Map(index.artworks.map((artwork) => [artwork.relativePath, artwork]));

    for (const entry of manifest.pieces.filter((piece) => piece.expected.indexed)) {
      const artwork = byPath.get(entry.path);
      expect(artwork, `${entry.path} should be indexed`).toBeDefined();
      if (!artwork) continue;

      expect(artwork.date, `${entry.path} date`).toBe(entry.expected.date);
      expect(artwork.dateSource, `${entry.path} source`).toBe(entry.expected.source);
      expect(artwork.datePrecision, `${entry.path} precision`).toBe(entry.expected.precision);
      expect(artwork.dateKind, `${entry.path} kind`).toBe(entry.expected.kind);
      expect(artwork.excluded, `${entry.path} excluded`).toBe(entry.expected.excluded);
    }
  });

  it('marks camera photos as captures', () => {
    const capture = index.artworks.find((artwork) => artwork.relativePath.includes('Sketchbook Photos'));
    expect(capture?.isCapture).toBe(true);
    expect(capture?.camera).toContain('FUJIFILM');
    expect(capture?.dateKind).toBe('captured');
  });

  it('keeps one copy of a byte-identical duplicate', () => {
    const duplicate = index.artworks.find(
      (artwork) => artwork.relativePath === 'duplicates/quiet-harbour-copy.jpg',
    );
    const original = index.artworks.find(
      (artwork) => artwork.relativePath === '2026/03/quiet-harbour.jpg',
    );
    expect(duplicate?.excluded).toBe(true);
    expect(duplicate?.duplicateOf).toBe(original?.id);
    expect(original?.excluded).toBe(false);
  });

  it('writes thumbnails to the cache', async () => {
    const sample = index.artworks[0];
    expect(sample).toBeDefined();
    if (!sample) return;
    const thumb = path.join(thumbsDir, `${sample.contentHash}.webp`);
    const stat = await fs.stat(thumb);
    expect(stat.size).toBeGreaterThan(0);
  });
});
