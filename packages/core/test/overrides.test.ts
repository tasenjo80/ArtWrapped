import { describe, expect, it } from 'vitest';
import {
  applyArtworkOverride,
  buildShow,
  computeStats,
  getAvailableYears,
  summarizeLibrary,
} from '../src';
import { artwork } from './helpers';

describe('artwork overrides', () => {
  it('applies a manual date, kind and flags', () => {
    const base = artwork({
      id: 'piece',
      date: '2026-01-01',
      dateSource: 'filename',
      dateConfidence: 0.8,
      isCapture: true,
    });
    const next = applyArtworkOverride(base, {
      date: '2025-06-14',
      precision: 'day',
      dateKind: 'made',
      hidden: true,
      favorite: true,
    });

    expect(next).toMatchObject({
      date: '2025-06-14',
      dateSource: 'manual',
      dateConfidence: 1,
      datePrecision: 'day',
      dateKind: 'made',
      hidden: true,
      favorite: true,
    });
  });

  it('keeps existing flags/date when only flags change', () => {
    const base = artwork({ date: '2026-03-02', favorite: false, hidden: false });
    const next = applyArtworkOverride(base, {
      date: null,
      precision: 'unknown',
      dateKind: 'unknown',
      hidden: true,
      favorite: true,
    });
    expect(next.date).toBe('2026-03-02');
    expect(next.hidden).toBe(true);
    expect(next.favorite).toBe(true);
  });

  it('hides pieces from stats, years and shows', () => {
    const visible = artwork({ id: 'visible', date: '2026-05-01' });
    const hidden = artwork({
      id: 'hidden',
      date: '2026-06-01',
      hidden: true,
    });

    expect(getAvailableYears([visible, hidden])).toEqual([2026]);
    expect(computeStats([visible, hidden]).totalPieces).toBe(1);
    expect(summarizeLibrary([visible, hidden])).toMatchObject({
      included: 2,
      hidden: 1,
      dated: 2,
    });

    const show = buildShow([visible, hidden], { year: 2026 });
    expect(show?.scenes.some((scene) => scene.kind === 'art' && scene.artworkId === 'hidden')).toBe(false);
  });

  it('includes favourites when sampling a capped show', () => {
    const pieces = [
      artwork({ id: 'jan', date: '2026-01-01' }),
      artwork({ id: 'feb', date: '2026-02-01' }),
      artwork({ id: 'mar', date: '2026-03-01' }),
      artwork({ id: 'apr', date: '2026-04-01' }),
      artwork({ id: 'fav', date: '2026-12-01', favorite: true }),
    ];
    const show = buildShow(pieces, { year: 2026, maxPieces: 2 });
    const ids =
      show?.scenes
        .filter((scene) => scene.kind === 'art')
        .map((scene) => (scene.kind === 'art' ? scene.artworkId : '')) ?? [];
    expect(ids).toContain('fav');
    expect(ids).toHaveLength(2);
  });
});
