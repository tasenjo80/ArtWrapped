import {
  formatDateForPrecision,
  formatDay,
  formatMonth,
} from './dates';
import { buildStatCards, computeStats, type StatCard, type StatId, type WrapStats } from './stats';
import type { Artwork, DateKind, LibrarySummary } from './types';
import { summarizeLibrary } from './stats';

export type ChapterGrouping = 'month' | 'quarter' | 'season' | 'none' | 'custom';
export type SamplingStrategy = 'proportional' | 'even' | 'random' | 'first';

export interface ShowCopy {
  artistName?: string;
  showTitle?: string;
  intro?: string;
  outro?: string;
}

export interface BuildShowOptions {
  year: number | 'latest';
  chapters?: ChapterGrouping;
  maxPieces?: number;
  sampling?: SamplingStrategy;
  seed?: string | number;
  includeUndated?: boolean;
  stats?: StatId[];
  compare?: boolean;
  scenes?: {
    intro?: boolean;
    chapter?: boolean;
    outro?: boolean;
  };
  copy?: ShowCopy;
}

export interface IntroScene {
  kind: 'intro';
  year: number;
  title: string;
  artistName: string;
  count: number;
  drawingDays: number;
  dateRange: string;
  introText: string;
}

export interface ChapterScene {
  kind: 'chapter';
  id: string;
  label: string;
  count: number;
}

export interface ArtScene {
  kind: 'art';
  artworkId: string;
  chapterId: string;
  chapterLabel: string;
  dateLabel: string;
  dateKind: DateKind;
  index: number;
  total: number;
}

export interface StatScene {
  kind: 'stat';
  card: StatCard;
}

export interface CompareScene {
  kind: 'compare';
  leftId: string;
  rightId: string;
  leftLabel: string;
  rightLabel: string;
  title: string;
}

export interface OutroScene {
  kind: 'outro';
  year: number;
  title: string;
  count: number;
  drawingDays: number;
  outroText: string;
}

export type Scene =
  | IntroScene
  | ChapterScene
  | ArtScene
  | StatScene
  | CompareScene
  | OutroScene;

export interface Show {
  year: number;
  title: string;
  artistName: string;
  scenes: Scene[];
  stats: WrapStats;
  artworks: Artwork[];
  summary: LibrarySummary & { available: number };
  seed: string;
}

const DEFAULT_STATS: StatId[] = [
  'totalPieces',
  'drawingDays',
  'busiestMonth',
  'busiestDay',
  'medianGap',
  'longestBreak',
  'canvasShape',
  'formatMix',
  'captured',
];

const DEFAULT_COPY: Required<ShowCopy> = {
  artistName: '',
  showTitle: 'My {{year}} in art',
  intro: '{{count}} pieces. {{drawingDays}} drawing days. Here is the year.',
  outro: 'That was {{year}}. See you next year.',
};

function renderTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const value = vars[key];
    return value === undefined ? '' : String(value);
  });
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function sortArtworks(artworks: Artwork[]): Artwork[] {
  return artworks.slice().sort((a, b) => {
    const ad = a.date ?? '9999-99-99';
    const bd = b.date ?? '9999-99-99';
    if (ad !== bd) return ad.localeCompare(bd);
    return a.relativePath.localeCompare(b.relativePath);
  });
}

function pickEven<T>(items: T[], count: number): T[] {
  if (count <= 0) return [];
  if (items.length <= count) return items.slice();
  if (count === 1) {
    const middle = items[Math.floor((items.length - 1) / 2)];
    return middle === undefined ? [] : [middle];
  }
  const picked = new Set<T>();
  for (let i = 0; i < count; i += 1) {
    const index = Math.round((i * (items.length - 1)) / (count - 1));
    const item = items[index];
    if (item !== undefined) picked.add(item);
  }
  if (picked.size < count) {
    for (const item of items) {
      if (picked.size >= count) break;
      picked.add(item);
    }
  }
  return Array.from(picked);
}

function ensureEnds(selected: Artwork[], all: Artwork[], max: number): Artwork[] {
  if (all.length === 0) return [];
  const first = all[0];
  const last = all[all.length - 1];
  const result = selected.slice();
  if (first && !result.some((item) => item.id === first.id)) result.push(first);
  if (last && !result.some((item) => item.id === last.id)) result.push(last);
  if (result.length > max) {
    const ordered = sortArtworks(result);
    while (ordered.length > max) {
      const removable = ordered.findIndex(
        (item, index) => index > 0 && index < ordered.length - 1,
      );
      if (removable === -1) break;
      ordered.splice(removable, 1);
    }
    return sortArtworks(ordered);
  }
  return sortArtworks(result);
}

function sampleProportional(
  artworks: Artwork[],
  max: number,
): Artwork[] {
  const sorted = sortArtworks(artworks);
  if (sorted.length <= max) return sorted;

  const groups = new Map<string, Artwork[]>();
  for (const artwork of sorted) {
    const key = artwork.date?.slice(0, 7) ?? 'undated';
    const group = groups.get(key);
    if (group) group.push(artwork);
    else groups.set(key, [artwork]);
  }

  const total = sorted.length;
  const quotas = new Map<string, number>();
  const remainders: Array<{ key: string; remainder: number }> = [];

  for (const [key, group] of groups) {
    const exact = (group.length / total) * max;
    const base = Math.max(1, Math.floor(exact));
    quotas.set(key, Math.min(base, group.length));
    remainders.push({ key, remainder: exact - Math.floor(exact) });
  }

  let assigned = 0;
  for (const quota of quotas.values()) assigned += quota;

  remainders.sort((a, b) => b.remainder - a.remainder || a.key.localeCompare(b.key));
  let cursor = 0;
  while (assigned < max && remainders.length > 0) {
    const entry = remainders[cursor % remainders.length];
    cursor += 1;
    if (!entry) break;
    const group = groups.get(entry.key);
    const current = quotas.get(entry.key) ?? 0;
    if (!group || current >= group.length) continue;
    quotas.set(entry.key, current + 1);
    assigned += 1;
  }

  const selected: Artwork[] = [];
  for (const [key, group] of groups) {
    selected.push(...pickEven(group, quotas.get(key) ?? 0));
  }

  return ensureEnds(sortArtworks(selected), sorted, max);
}

export function getAvailableYears(artworks: Artwork[]): number[] {
  const years = new Set<number>();
  for (const artwork of artworks) {
    if (!artwork.excluded && !artwork.hidden && artwork.date) {
      years.add(Number(artwork.date.slice(0, 4)));
    }
  }
  return Array.from(years).sort((a, b) => a - b);
}

export function resolveShowYear(
  artworks: Artwork[],
  requested: number | 'latest',
): number | null {
  if (typeof requested === 'number') return requested;
  const years = getAvailableYears(artworks);
  return years.length > 0 ? (years[years.length - 1] ?? null) : null;
}

function chapterFor(artwork: Artwork, grouping: ChapterGrouping): { id: string; label: string } {
  const date = artwork.date;
  if (!date) return { id: 'undated', label: 'Undated' };
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));

  if (grouping === 'quarter') {
    const quarter = Math.floor((month - 1) / 3) + 1;
    const start = (quarter - 1) * 3 + 1;
    const end = start + 2;
    return {
      id: `${year}-Q${quarter}`,
      label: `${formatMonth(year, start).slice(0, 3)} – ${formatMonth(year, end).slice(0, 3)}`,
    };
  }

  if (grouping === 'season') {
    const season =
      month === 12 || month <= 2
        ? 'Winter'
        : month <= 5
          ? 'Spring'
          : month <= 8
            ? 'Summer'
            : 'Autumn';
    return { id: `${year}-${season}`, label: season };
  }

  if (grouping === 'none') {
    return { id: String(year), label: String(year) };
  }

  return {
    id: `${year}-${String(month).padStart(2, '0')}`,
    label: formatMonth(year, month),
  };
}

function buildChapters(
  artworks: Artwork[],
  grouping: ChapterGrouping,
): Array<{ id: string; label: string; artworks: Artwork[] }> {
  const map = new Map<string, { id: string; label: string; artworks: Artwork[] }>();
  for (const artwork of artworks) {
    const chapter = chapterFor(artwork, grouping);
    const existing = map.get(chapter.id);
    if (existing) existing.artworks.push(artwork);
    else map.set(chapter.id, { ...chapter, artworks: [artwork] });
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.id === 'undated') return 1;
    if (b.id === 'undated') return -1;
    return a.id.localeCompare(b.id);
  });
}

function dateRangeLabel(first: Artwork | null, last: Artwork | null, year: number): string {
  if (!first?.date || !last?.date) return String(year);
  const start = formatDateForPrecision(first.date, first.datePrecision);
  const end = formatDateForPrecision(last.date, last.datePrecision);
  return start === end ? start : `${start} – ${end}`;
}

export function buildShow(artworks: Artwork[], options: BuildShowOptions): Show | null {
  const year = resolveShowYear(artworks, options.year);
  if (year === null) return null;

  const grouping = options.chapters ?? 'month';
  const maxPieces = options.maxPieces && options.maxPieces > 0 ? options.maxPieces : 0;
  const sampling = options.sampling ?? 'proportional';
  const seed = String(options.seed ?? `${year}-artwrapped`);
  const copy = { ...DEFAULT_COPY, ...options.copy };

  const available = artworks.filter(
    (artwork) =>
      !artwork.excluded &&
      !artwork.hidden &&
      artwork.date?.startsWith(`${year}-`),
  );
  const undated = artworks.filter(
    (artwork) => !artwork.excluded && !artwork.hidden && !artwork.date,
  );

  let selected: Artwork[];
  if (maxPieces === 0 || available.length <= maxPieces) {
    selected = sortArtworks(available);
  } else if (sampling === 'first') {
    selected = sortArtworks(available).slice(0, maxPieces);
  } else if (sampling === 'random') {
    const random = mulberry32(hashSeed(seed));
    const shuffled = available.slice();
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const a = shuffled[i];
      const b = shuffled[j];
      if (a && b) {
        shuffled[i] = b;
        shuffled[j] = a;
      }
    }
    selected = ensureEnds(sortArtworks(shuffled.slice(0, maxPieces)), sortArtworks(available), maxPieces);
  } else if (sampling === 'even') {
    selected = ensureEnds(pickEven(sortArtworks(available), maxPieces), sortArtworks(available), maxPieces);
  } else {
    selected = sampleProportional(available, maxPieces);
  }

  if (maxPieces > 0) {
    const favorites = available.filter((artwork) => artwork.favorite);
    if (favorites.length > 0) {
      if (favorites.length >= maxPieces) {
        selected = pickEven(sortArtworks(favorites), maxPieces);
      } else {
        const favoriteIds = new Set(favorites.map((artwork) => artwork.id));
        const rest = selected.filter((artwork) => !favoriteIds.has(artwork.id));
        selected = [...favorites, ...rest].slice(0, maxPieces);
      }
      selected = ensureEnds(sortArtworks(selected), sortArtworks(available), maxPieces);
    }
  }

  const datedSelected = sortArtworks(selected);
  const stats = computeStats(sortArtworks(available));
  const cardPool = buildStatCards(stats).filter((card) =>
    (options.stats ?? DEFAULT_STATS).includes(card.id),
  );

  const artifactGroups = buildChapters(datedSelected, grouping);
  const undatedSelection = options.includeUndated
    ? pickEven(sortArtworks(undated), Math.min(12, undated.length))
    : [];
  const groups =
    undatedSelection.length > 0
      ? [
          ...artifactGroups,
          { id: 'undated', label: 'Undated', artworks: undatedSelection },
        ]
      : artifactGroups;

  const datedChapterCount = groups.filter((group) => group.id !== 'undated').length;
  const scenes: Scene[] = [];
  const title = renderTemplate(copy.showTitle, {
    year,
    count: stats.totalPieces,
    artist: copy.artistName,
  });

  if (options.scenes?.intro !== false) {
    scenes.push({
      kind: 'intro',
      year,
      title,
      artistName: copy.artistName,
      count: stats.totalPieces,
      drawingDays: stats.drawingDays,
      dateRange: dateRangeLabel(stats.first, stats.last, year),
      introText: renderTemplate(copy.intro, {
        year,
        count: stats.totalPieces,
        drawingDays: stats.drawingDays,
        artist: copy.artistName,
      }),
    });
  }

  let artIndex = 0;
  const totalArt = groups.reduce((sum, group) => sum + group.artworks.length, 0);
  let datedChapterIndex = 0;
  let statCursor = 0;

  for (const group of groups) {
    const isDated = group.id !== 'undated';
    if (grouping !== 'none' || !isDated) {
      if (options.scenes?.chapter !== false) {
        scenes.push({
          kind: 'chapter',
          id: group.id,
          label: group.label,
          count: group.artworks.length,
        });
      }
    }

    for (const artwork of group.artworks) {
      artIndex += 1;
      scenes.push({
        kind: 'art',
        artworkId: artwork.id,
        chapterId: group.id,
        chapterLabel: group.label,
        dateLabel: artwork.date
          ? formatDateForPrecision(artwork.date, artwork.datePrecision)
          : 'Undated',
        dateKind: artwork.dateKind,
        index: artIndex,
        total: totalArt,
      });
    }

    if (isDated) {
      datedChapterIndex += 1;
      const before = Math.floor((datedChapterIndex - 1) * cardPool.length / Math.max(1, datedChapterCount));
      const after = Math.floor(datedChapterIndex * cardPool.length / Math.max(1, datedChapterCount));
      for (let i = before; i < after; i += 1) {
        const card = cardPool[statCursor];
        statCursor += 1;
        if (card) scenes.push({ kind: 'stat', card });
      }
    }
  }

  const first = stats.first;
  const last = stats.last;
  if ((options.compare ?? true) && first && last && first.id !== last.id) {
    scenes.push({
      kind: 'compare',
      leftId: first.id,
      rightId: last.id,
      leftLabel: first.date
        ? formatDateForPrecision(first.date, first.datePrecision)
        : 'First',
      rightLabel: last.date
        ? formatDateForPrecision(last.date, last.datePrecision)
        : 'Last',
      title: 'First to last',
    });
  }

  if (options.scenes?.outro !== false) {
    scenes.push({
      kind: 'outro',
      year,
      title,
      count: stats.totalPieces,
      drawingDays: stats.drawingDays,
      outroText: renderTemplate(copy.outro, {
        year,
        count: stats.totalPieces,
        drawingDays: stats.drawingDays,
        artist: copy.artistName,
      }),
    });
  }

  const sceneArtworks = groups.flatMap((group) => group.artworks);
  const artworkById = new Map(sceneArtworks.map((artwork) => [artwork.id, artwork]));
  for (const artwork of [stats.first, stats.last]) {
    if (artwork) artworkById.set(artwork.id, artwork);
  }

  return {
    year,
    title,
    artistName: copy.artistName,
    scenes,
    stats,
    artworks: Array.from(artworkById.values()),
    summary: { ...summarizeLibrary(artworks), available: available.length },
    seed,
  };
}

export function estimateShowSeconds(scenes: Scene[]): number {
  return scenes.reduce((total, scene) => {
    switch (scene.kind) {
      case 'art':
        return total + 4.5;
      case 'stat':
        return total + 3.5;
      case 'chapter':
        return total + 2.5;
      case 'intro':
        return total + 4;
      case 'compare':
        return total + 5;
      case 'outro':
        return total + 5;
      default:
        return total;
    }
  }, 0);
}

export function formatShowDate(date: string | null): string {
  return date ? formatDay(date) : 'Undated';
}
