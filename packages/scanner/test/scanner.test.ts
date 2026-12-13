import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { parseConfig } from '@artwrapped/config';
import type { LibraryIndex } from '@artwrapped/core';
import { scanLibrary, isScreenLikeScreenshot } from '../src';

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
  it('detects screen-like screenshots for auto mode', () => {
    expect(isScreenLikeScreenshot(1920, 1080)).toBe(true);
    expect(isScreenLikeScreenshot(1080, 1920)).toBe(true);
    expect(isScreenLikeScreenshot(1400, 1050)).toBe(false);
    expect(isScreenLikeScreenshot(900, 1200)).toBe(false);
  });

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
    await fs.rm(thumbsDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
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
      if (
        process.platform !== 'win32' &&
        (entry.note === 'birthtime' || entry.note === 'undated')
      ) {
        continue;
      }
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
    expect(capture?.dateSource).toBe('exif');
  });

  it('differentiates capture-date from include for sketchbook photos', async () => {
    const config = parseConfig({
      library: { roots: [{ path: fixtureRoot }] },
      photos: { sketchbook: 'include' },
    });
    const included = await scanLibrary({ rootPath: fixtureRoot, config, thumbsDir });
    const capture = included.artworks.find((artwork) =>
      artwork.relativePath.includes('sketchbook-renamed'),
    );
    expect(capture?.isCapture).toBe(true);
    expect(capture?.dateSource).toBe('folder');
    expect(capture?.date).toBe('2026-06-01');
    expect(capture?.datePrecision).toBe('month');
  }, 180_000);

  it('uses the modified time when creation is later (copied file)', () => {
    const copy = index.artworks.find(
      (artwork) => artwork.relativePath === 'copied/recent-copy.png',
    );
    expect(copy?.date).toBe('2025-03-14');
    expect(copy?.dateSource).toBe('mtime');
    expect(copy?.dateKind).toBe('made');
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

  it('writes 480px thumbnails to the cache', async () => {
    const sample = index.artworks[0];
    expect(sample).toBeDefined();
    if (!sample) return;
    const thumb = path.join(thumbsDir, `${sample.contentHash}-thumb.webp`);
    const stat = await fs.stat(thumb);
    expect(stat.size).toBeGreaterThan(0);
    const meta = await sharp(await fs.readFile(thumb)).metadata();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(480);
  });
});
