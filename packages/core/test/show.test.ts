import { describe, expect, it } from 'vitest';
import {
  buildShow,
  estimateShowSeconds,
  getAvailableYears,
  type Artwork,
} from '../src';
import { artwork } from './helpers';

function yearOfArtworks(): Artwork[] {
  return [
    artwork({ id: 'jan-1', date: '2026-01-04', dateSource: 'exif', relativePath: '2026/01/jan-1.jpg' }),
    artwork({ id: 'jan-2', date: '2026-01-19', relativePath: '2026/01/2026-01-19-jan-2.png' }),
    artwork({ id: 'feb-1', date: '2026-02-07', relativePath: '2026/02/feb-1.jpg' }),
    artwork({ id: 'mar-1', date: '2026-03-12', relativePath: '2026/03/mar-1.jpg' }),
    artwork({ id: 'mar-2', date: '2026-03-28', relativePath: '2026/03/2026-03-28-mar-2.png' }),
    artwork({ id: 'may-1', date: '2026-05-18', relativePath: '2026/05/may-1.jpg' }),
    artwork({ id: 'jul-1', date: '2026-07-21', relativePath: '2026/07/jul-1.jpg' }),
    artwork({ id: 'oct-1', date: '2026-10-03', relativePath: '2026/10/2026-10-03-oct-1.png' }),
    artwork({ id: 'dec-1', date: '2026-12-06', relativePath: '2026/12/2026-12-06-dec-1.png' }),
    artwork({ id: 'old-1', date: '2025-03-01', relativePath: '2025/03/old-1.png' }),
    artwork({ id: 'undated', date: null, dateSource: 'unknown', relativePath: 'undated.png' }),
  ];
}

describe('buildShow', () => {
  it('finds the latest year and builds a chronological show', () => {
    const show = buildShow(yearOfArtworks(), { year: 'latest' });
    expect(show?.year).toBe(2026);
    expect(show?.scenes[0]?.kind).toBe('intro');
    expect(show?.scenes[show.scenes.length - 1]?.kind).toBe('outro');
    expect(show?.stats.totalPieces).toBe(9);

    const artScenes = show?.scenes.filter((scene) => scene.kind === 'art') ?? [];
    expect(artScenes).toHaveLength(9);
    const ids = artScenes.map((scene) => (scene.kind === 'art' ? scene.artworkId : ''));
    expect(ids[0]).toBe('jan-1');
    expect(ids[ids.length - 1]).toBe('dec-1');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('caps the number of pieces with deterministic sampling', () => {
    const first = buildShow(yearOfArtworks(), {
      year: 2026,
      maxPieces: 5,
      sampling: 'proportional',
      seed: 'test',
    });
    const second = buildShow(yearOfArtworks(), {
      year: 2026,
      maxPieces: 5,
      sampling: 'proportional',
      seed: 'test',
    });
    const ids = (show: typeof first) =>
      show?.scenes
        .filter((scene) => scene.kind === 'art')
        .map((scene) => (scene.kind === 'art' ? scene.artworkId : '')) ?? [];
    expect(ids(first)).toHaveLength(5);
    expect(ids(first)).toEqual(ids(second));
  });

  it('adds a month chapter and stat interstitials', () => {
    const show = buildShow(yearOfArtworks(), { year: 2026, chapters: 'month' });
    const chapters = show?.scenes.filter((scene) => scene.kind === 'chapter') ?? [];
    const stats = show?.scenes.filter((scene) => scene.kind === 'stat') ?? [];
    expect(chapters.length).toBe(7);
    expect(stats.length).toBeGreaterThan(0);
    expect(show?.scenes.some((scene) => scene.kind === 'compare')).toBe(true);
  });

  it('supports quarter chapters', () => {
    const show = buildShow(yearOfArtworks(), { year: 2026, chapters: 'quarter' });
    const labels = (show?.scenes ?? [])
      .filter((scene) => scene.kind === 'chapter')
      .map((scene) => (scene.kind === 'chapter' ? scene.label : ''));
    expect(labels).toEqual(['Jan – Mar', 'Apr – Jun', 'Jul – Sep', 'Oct – Dec']);
  });

  it('optionally appends undated works', () => {
    const withoutUndated = buildShow(yearOfArtworks(), { year: 2026 });
    const withUndated = buildShow(yearOfArtworks(), { year: 2026, includeUndated: true });
    expect(withoutUndated?.scenes.some((scene) => scene.kind === 'art' && scene.chapterId === 'undated')).toBe(false);
    expect(withUndated?.scenes.some((scene) => scene.kind === 'art' && scene.chapterId === 'undated')).toBe(true);
  });

  it('ignores excluded pieces', () => {
    const artworks = yearOfArtworks().map((entry) =>
      entry.id === 'mar-1' ? { ...entry, excluded: true } : entry,
    );
    const show = buildShow(artworks, { year: 2026 });
    expect(show?.stats.totalPieces).toBe(8);
    expect(show?.scenes.some((scene) => scene.kind === 'art' && scene.artworkId === 'mar-1')).toBe(false);
  });

  it('estimates a sensible show length', () => {
    const show = buildShow(yearOfArtworks(), { year: 2026 });
    expect(show && estimateShowSeconds(show.scenes)).toBeGreaterThan(30);
  });
});

describe('getAvailableYears', () => {
  it('returns sorted years and ignores undated/excluded pieces', () => {
    expect(getAvailableYears(yearOfArtworks())).toEqual([2025, 2026]);
  });
});
