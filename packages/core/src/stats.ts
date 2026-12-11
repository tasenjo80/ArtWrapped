import { formatDay, formatMonth, isValidDayString } from './dates';
import type {
  Artwork,
  ArtworkOverride,
  DatePrecision,
  LibrarySummary,
} from './types';

export type StatId =
  | 'totalPieces'
  | 'drawingDays'
  | 'busiestMonth'
  | 'busiestDay'
  | 'medianGap'
  | 'longestBreak'
  | 'canvasShape'
  | 'formatMix'
  | 'captured';

export const STAT_IDS = [
  'totalPieces',
  'drawingDays',
  'busiestMonth',
  'busiestDay',
  'medianGap',
  'longestBreak',
  'canvasShape',
  'formatMix',
  'captured',
] as const satisfies readonly StatId[];


export interface WrapStats {
  totalPieces: number;
  drawingDays: number;
  capturedCount: number;
  busiestMonth: { key: string; label: string; count: number } | null;
  busiestDay: { date: string; label: string; count: number } | null;
  medianGapDays: number | null;
  longestBreak: { days: number; from: string; to: string; label: string } | null;
  canvasShape: {
    shape: 'square' | 'portrait' | 'landscape';
    label: string;
    count: number;
    share: number;
  } | null;
  formatMix: { format: string; count: number; share: number } | null;
  first: Artwork | null;
  last: Artwork | null;
}

export interface StatCard {
  id: StatId;
  eyebrow: string;
  value: string;
  detail?: string;
}

function sortedByDate(artworks: Artwork[]): Artwork[] {
  return artworks
    .slice()
    .sort((a, b) => {
      const ad = a.date ?? '9999-99-99';
      const bd = b.date ?? '9999-99-99';
      if (ad !== bd) return ad.localeCompare(bd);
      return a.relativePath.localeCompare(b.relativePath);
    });
}

function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function topEntry<K extends string>(map: Map<K, number>): [K, number] | null {
  let best: [K, number] | null = null;
  for (const entry of map.entries()) {
    if (!best || entry[1] > best[1] || (entry[1] === best[1] && entry[0] > best[0])) {
      best = entry;
    }
  }
  return best;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    const a = sorted[mid - 1];
    const b = sorted[mid];
    if (a === undefined || b === undefined) return null;
    return (a + b) / 2;
  }
  return sorted[mid] ?? null;
}

export function computeStats(artworks: Artwork[]): WrapStats {
  const included = artworks.filter((artwork) => !artwork.excluded && !artwork.hidden);
  const monthCounts = new Map<string, number>();
  const dayCounts = new Map<string, number>();
  const shapeCounts = new Map<'square' | 'portrait' | 'landscape', number>();
  const formatCounts = new Map<string, number>();
  const dayDates = new Set<string>();
  let capturedCount = 0;

  for (const artwork of included) {
    if (artwork.date) {
      if (artwork.datePrecision === 'day' || artwork.datePrecision === 'month') {
        increment(monthCounts, artwork.date.slice(0, 7));
      }
      if (artwork.datePrecision === 'day') {
        increment(dayCounts, artwork.date);
        dayDates.add(artwork.date);
      }
    }
    if (artwork.isCapture) capturedCount += 1;

    const aspect = artwork.height > 0 ? artwork.width / artwork.height : 1;
    const shape = aspect > 1.05 ? 'landscape' : aspect < 0.95 ? 'portrait' : 'square';
    shapeCounts.set(shape, (shapeCounts.get(shape) ?? 0) + 1);

    const format = artwork.ext.replace(/^\./, '').toUpperCase() || 'UNKNOWN';
    increment(formatCounts, format);
  }

  const busiestMonthEntry = topEntry(monthCounts);
  let busiestMonth: WrapStats['busiestMonth'] = null;
  if (busiestMonthEntry) {
    const [key, count] = busiestMonthEntry;
    const [yearText, monthText] = key.split('-');
    const year = Number(yearText);
    const month = Number(monthText);
    busiestMonth = {
      key,
      label: `${formatMonth(year, month)} ${year}`,
      count,
    };
  }

  const busiestDayEntry = topEntry(dayCounts);
  const busiestDay: WrapStats['busiestDay'] = busiestDayEntry
    ? {
        date: busiestDayEntry[0],
        label: formatDay(busiestDayEntry[0]),
        count: busiestDayEntry[1],
      }
    : null;

  const sortedDays = Array.from(dayDates).sort();
  const gaps: number[] = [];
  const gapPairs: Array<[string, string, number]> = [];
  for (let i = 1; i < sortedDays.length; i += 1) {
    const previous = sortedDays[i - 1];
    const current = sortedDays[i];
    if (!previous || !current) continue;
    const days = Math.round(
      (Date.parse(`${current}T00:00:00Z`) - Date.parse(`${previous}T00:00:00Z`)) / 86_400_000,
    );
    gaps.push(days);
    gapPairs.push([previous, current, days]);
  }

  const medianGapDays = median(gaps);
  let longestBreak: WrapStats['longestBreak'] = null;
  for (const [from, to, days] of gapPairs) {
    if (!longestBreak || days > longestBreak.days) {
      longestBreak = { from, to, days, label: `${formatDay(from)} – ${formatDay(to)}` };
    }
  }

  const shapeEntry = topEntry(shapeCounts);
  let canvasShape: WrapStats['canvasShape'] = null;
  if (shapeEntry && included.length > 0) {
    const shape = shapeEntry[0];
    const labels = { square: 'Square', portrait: 'Portrait', landscape: 'Landscape' } as const;
    canvasShape = {
      shape,
      label: labels[shape],
      count: shapeEntry[1],
      share: Math.round((shapeEntry[1] / included.length) * 100),
    };
  }

  const formatEntry = topEntry(formatCounts);
  const formatMix =
    formatEntry && included.length > 0
      ? {
          format: formatEntry[0],
          count: formatEntry[1],
          share: Math.round((formatEntry[1] / included.length) * 100),
        }
      : null;

  const sorted = sortedByDate(included);
  const first = sorted[0] ?? null;
  const last = sorted.length > 1 ? (sorted[sorted.length - 1] ?? null) : null;

  return {
    totalPieces: included.length,
    drawingDays: dayDates.size,
    capturedCount,
    busiestMonth,
    busiestDay,
    medianGapDays,
    longestBreak,
    canvasShape,
    formatMix,
    first,
    last,
  };
}

export function buildStatCards(stats: WrapStats): StatCard[] {
  const cards: StatCard[] = [
    {
      id: 'totalPieces',
      eyebrow: 'The year in art',
      value: `${stats.totalPieces} pieces`,
      detail: stats.drawingDays > 0 ? `${stats.drawingDays} drawing days` : undefined,
    },
  ];

  if (stats.busiestMonth) {
    cards.push({
      id: 'busiestMonth',
      eyebrow: 'Your busiest month',
      value: stats.busiestMonth.label,
      detail: `${stats.busiestMonth.count} pieces`,
    });
  }

  if (stats.busiestDay) {
    cards.push({
      id: 'busiestDay',
      eyebrow: 'Your busiest day',
      value: stats.busiestDay.label,
      detail: `${stats.busiestDay.count} pieces`,
    });
  }

  if (stats.medianGapDays !== null) {
    const days = Math.max(1, Math.round(stats.medianGapDays));
    cards.push({
      id: 'medianGap',
      eyebrow: 'Your rhythm',
      value: days === 1 ? 'Every day' : `Every ${days} days`,
      detail: 'Median gap between drawing days',
    });
  }

  if (stats.longestBreak && stats.longestBreak.days > 1) {
    cards.push({
      id: 'longestBreak',
      eyebrow: 'Longest break',
      value: `${stats.longestBreak.days} days off`,
      detail: stats.longestBreak.label,
    });
  }

  if (stats.canvasShape) {
    cards.push({
      id: 'canvasShape',
      eyebrow: 'Your canvas',
      value: `Mostly ${stats.canvasShape.label.toLowerCase()}`,
      detail: `${stats.canvasShape.share}% of pieces`,
    });
  }

  if (stats.formatMix) {
    cards.push({
      id: 'formatMix',
      eyebrow: 'How you save',
      value: stats.formatMix.format,
      detail: `${stats.formatMix.share}% of pieces`,
    });
  }

  if (stats.capturedCount > 0) {
    cards.push({
      id: 'captured',
      eyebrow: 'Sketchbook life',
      value: `${stats.capturedCount} captured`,
      detail: 'Photos and scans of work on paper',
    });
  }

  return cards;
}

export function summarizeLibrary(artworks: Artwork[]): LibrarySummary {
  const included = artworks.filter((artwork) => !artwork.excluded);
  const years = new Set<number>();
  let dated = 0;
  let captures = 0;
  let hidden = 0;

  for (const artwork of included) {
    if (artwork.hidden) hidden += 1;
    if (artwork.date) {
      dated += 1;
      years.add(Number(artwork.date.slice(0, 4)));
    }
    if (artwork.isCapture) captures += 1;
  }

  return {
    total: artworks.length,
    included: included.length,
    dated,
    undated: included.length - dated,
    captures,
    hidden,
    excluded: artworks.length - included.length,
    years: Array.from(years).sort((a, b) => a - b),
  };
}

export function datePrecisionLabel(precision: DatePrecision): string {
  switch (precision) {
    case 'day':
      return 'day';
    case 'month':
      return 'month';
    case 'year':
      return 'year';
    default:
      return 'unknown';
  }
}

export function applyArtworkOverride(
  artwork: Artwork,
  override: ArtworkOverride,
): Artwork {
  const next: Artwork = {
    ...artwork,
    hidden: override.hidden,
    favorite: override.favorite,
  };

  if (override.date && isValidDayString(override.date)) {
    next.date = override.date;
    next.datePrecision =
      override.precision === 'unknown' ? 'day' : override.precision;
    next.dateSource = 'manual';
    next.dateConfidence = 1;
    next.dateKind =
      override.dateKind === 'unknown'
        ? artwork.isCapture
          ? 'captured'
          : 'made'
        : override.dateKind;
  }

  return next;
}
