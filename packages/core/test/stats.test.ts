import { describe, expect, it } from 'vitest';
import { computeStats, summarizeLibrary } from '../src';
import { artwork } from './helpers';

describe('computeStats', () => {
  it('counts pieces, drawing days and the busiest periods', () => {
    const artworks = [
      artwork({ id: 'a', date: '2026-01-04', relativePath: 'a.png' }),
      artwork({ id: 'b', date: '2026-01-04', relativePath: 'b.png' }),
      artwork({ id: 'c', date: '2026-01-20', relativePath: 'c.png' }),
      artwork({ id: 'd', date: '2026-03-12', relativePath: 'd.png' }),
      artwork({ id: 'e', date: '2026-03-13', relativePath: 'e.png' }),
      artwork({ id: 'f', date: '2026-03-14', relativePath: 'f.png' }),
    ];

    const stats = computeStats(artworks);
    expect(stats.totalPieces).toBe(6);
    expect(stats.drawingDays).toBe(5);
    expect(stats.busiestMonth).toMatchObject({ key: '2026-03', count: 3, label: 'March 2026' });
    expect(stats.busiestDay).toMatchObject({ date: '2026-01-04', count: 2 });
    expect(stats.medianGapDays).toBe(8.5);
    expect(stats.first?.id).toBe('a');
    expect(stats.last?.id).toBe('f');
  });

  it('does not count month-precision pieces as drawing days', () => {
    const stats = computeStats([
      artwork({ date: '2026-04-01', datePrecision: 'month', relativePath: 'm.png' }),
      artwork({ date: '2026-04-15', datePrecision: 'day', relativePath: 'd.png' }),
    ]);
    expect(stats.drawingDays).toBe(1);
    expect(stats.busiestMonth?.count).toBe(2);
    expect(stats.busiestDay).toMatchObject({ date: '2026-04-15', count: 1 });
  });

  it('does not let year-only dates claim January as the busiest month', () => {
    const stats = computeStats([
      artwork({ date: '2026-01-01', datePrecision: 'year', relativePath: 'y.png' }),
      artwork({ date: '2026-05-02', datePrecision: 'day', relativePath: 'd.png' }),
    ]);
    expect(stats.busiestMonth?.key).toBe('2026-05');
    expect(stats.drawingDays).toBe(1);
    expect(stats.busiestDay).toMatchObject({ date: '2026-05-02' });
  });

  it('summarises shapes, formats, captures and exclusions', () => {
    const stats = computeStats([
      artwork({ id: 'a', width: 1000, height: 1000, ext: '.png' }),
      artwork({ id: 'b', width: 1000, height: 1500, ext: '.png', isCapture: true }),
      artwork({ id: 'c', width: 1600, height: 1000, ext: '.jpg' }),
      artwork({ id: 'd', width: 1600, height: 1000, ext: '.jpg', excluded: true }),
    ]);
    expect(stats.totalPieces).toBe(3);
    expect(stats.canvasShape?.shape).toBe('square');
    expect(stats.formatMix).toMatchObject({ format: 'PNG', count: 2 });
    expect(stats.capturedCount).toBe(1);
  });

  it('returns null stats for a single day', () => {
    const stats = computeStats([artwork({ date: '2026-05-05' })]);
    expect(stats.medianGapDays).toBeNull();
    expect(stats.longestBreak).toBeNull();
    expect(stats.last).toBeNull();
  });
});

describe('summarizeLibrary', () => {
  it('reports years, undated and excluded pieces', () => {
    const summary = summarizeLibrary([
      artwork({ date: '2024-01-01' }),
      artwork({ date: '2026-01-01' }),
      artwork({ date: null, dateSource: 'unknown' }),
      artwork({ date: '2026-02-01', excluded: true }),
    ]);
    expect(summary).toMatchObject({
      total: 4,
      included: 3,
      dated: 2,
      undated: 1,
      excluded: 1,
      years: [2024, 2026],
    });
  });
});
