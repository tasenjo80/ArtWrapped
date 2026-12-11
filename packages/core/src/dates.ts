import type { DateCandidate, DatePrecision, DateSource } from './types';

const DAY_MS = 86_400_000;
const MIN_YEAR = 1990;

export const DEFAULT_DATE_PRIORITY = [
  'exif',
  'xmp',
  'filename',
  'folder',
  'birthtime',
  'mtime',
] as const satisfies readonly DateSource[];

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toDayString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayString(now = new Date()): string {
  return toDayString(now);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS);
}

export function isValidDayString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function buildDate(
  year: number,
  month: number,
  day: number,
  precision: DatePrecision,
): string | null {
  if (year < MIN_YEAR || year > 2200) return null;
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > 31) return null;
  const value = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
  return isValidDayString(value) ? value : null;
}

/** Parses EXIF (`2026:05:12 19:42:00`), ISO, month and year strings. */
export function parseDateValue(
  raw: unknown,
): { date: string; precision: DatePrecision } | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return {
      date: toDayString(raw),
      precision: 'day',
    };
  }
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;

  const dayMatch = value.match(
    /^((?:19|20)\d{2})[:\-/.](\d{1,2})[:\-/.](\d{1,2})/,
  );
  if (dayMatch) {
    const date = buildDate(
      Number(dayMatch[1]),
      Number(dayMatch[2]),
      Number(dayMatch[3]),
      'day',
    );
    return date ? { date, precision: 'day' } : null;
  }

  const monthMatch = value.match(/^((?:19|20)\d{2})[:\-/.](\d{1,2})$/);
  if (monthMatch) {
    const date = buildDate(Number(monthMatch[1]), Number(monthMatch[2]), 1, 'month');
    return date ? { date, precision: 'month' } : null;
  }

  const yearMatch = value.match(/^((?:19|20)\d{2})$/);
  if (yearMatch) {
    const date = buildDate(Number(yearMatch[1]), 1, 1, 'year');
    return date ? { date, precision: 'year' } : null;
  }

  return null;
}

/** Looks for an explicit YYYY-MM-DD (or YYYYMMDD) date in a filename. */
export function extractFilenameDate(
  fileName: string,
): DateCandidate | null {
  const stem = fileName.replace(/\.[^.]+$/, '');
  const match = stem.match(
    /(?<!\d)((?:19|20)\d{2})[-_. ]?(0[1-9]|1[0-2])[-_. ]?(0[1-9]|[12]\d|3[01])(?!\d)/,
  );
  if (!match) return null;
  const date = buildDate(Number(match[1]), Number(match[2]), Number(match[3]), 'day');
  if (!date) return null;
  return {
    date,
    source: 'filename',
    confidence: 0.8,
    precision: 'day',
    detail: `Filename date: ${match[0]}`,
  };
}

/** Looks for a year/month directory pair, e.g. 2025/03 or 2025-03. */
export function extractFolderDate(relativePath: string): DateCandidate | null {
  const segments = relativePath.split(/[\\/]/).filter(Boolean);
  let yearOnly: DateCandidate | null = null;

  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i] ?? '';
    const year = segment.match(/^((?:19|20)\d{2})$/);
    if (year) {
      const next = segments[i + 1] ?? '';
      if (/^(0?[1-9]|1[0-2])$/.test(next)) {
        const date = buildDate(Number(year[1]), Number(next), 1, 'month');
        if (date) {
          return {
            date,
            source: 'folder',
            confidence: 0.65,
            precision: 'month',
            detail: `Folder date: ${segment}/${next}`,
          };
        }
      }
      if (!yearOnly) {
        const date = buildDate(Number(year[1]), 1, 1, 'year');
        if (date) {
          yearOnly = {
            date,
            source: 'folder',
            confidence: 0.52,
            precision: 'year',
            detail: `Folder year: ${segment}`,
          };
        }
      }
    }
    const combined = segment.match(/^((?:19|20)\d{2})[-_.](0?[1-9]|1[0-2])$/);
    if (combined) {
      const date = buildDate(Number(combined[1]), Number(combined[2]), 1, 'month');
      if (date) {
        return {
          date,
          source: 'folder',
          confidence: 0.65,
          precision: 'month',
          detail: `Folder date: ${segment}`,
        };
      }
    }
  }
  return yearOnly;
}

export interface ResolveDateInput {
  candidates: DateCandidate[];
  birthtime?: string | null;
  mtime?: string | null;
  minConfidence?: number;
  now?: Date;
  priority?: readonly DateSource[];
}

export interface ResolvedDate {
  date: string | null;
  source: DateSource;
  confidence: number;
  precision: DatePrecision;
}

function priorityIndex(source: DateSource, priority: readonly DateSource[]): number {
  const index = priority.indexOf(source);
  return index === -1 ? priority.length : index;
}

/**
 * Picks the best plausible date. Filesystem dates are downgraded when they look
 * like copy times (birthtime and mtime close together, explicit older date).
 */
export function resolveDate(input: ResolveDateInput): ResolvedDate {
  const minConfidence = input.minConfidence ?? 0.5;
  const now = input.now ?? new Date();
  const maxDate = new Date(now.getTime() + DAY_MS);
  const maxDay = toDayString(maxDate);
  const priority = input.priority ?? DEFAULT_DATE_PRIORITY;

  const candidates = input.candidates
    .filter((candidate) => isValidDayString(candidate.date))
    .filter((candidate) => candidate.date >= `${MIN_YEAR}-01-01`)
    .filter((candidate) => candidate.date <= maxDay)
    .map((candidate) => ({ ...candidate }));

  const explicit = candidates.filter(
    (candidate) =>
      (candidate.source === 'filename' || candidate.source === 'folder') &&
      candidate.precision !== 'year',
  );
  const earliestExplicit = explicit
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  const fsIsMuchNewer =
    Boolean(input.birthtime && earliestExplicit) &&
    daysBetween(input.birthtime as string, (earliestExplicit as DateCandidate).date) > 30;

  // On Windows, copying/unzipping/cloud-syncing usually sets a fresh creation
  // time while keeping the original modified time. If creation is *after*
  // modification, the creation date is the copy date, not the artwork date.
  const createdAfterModified =
    Boolean(input.birthtime && input.mtime) &&
    (input.birthtime as string) > (input.mtime as string);

  for (const candidate of candidates) {
    if (candidate.source !== 'birthtime' && candidate.source !== 'mtime') continue;
    if (createdAfterModified) {
      if (candidate.source === 'birthtime') {
        candidate.confidence = 0.15;
        candidate.detail = `${candidate.detail ?? 'File creation time'} (after modification; likely a copy)`;
      } else {
        candidate.confidence = 0.62;
        candidate.detail = `${candidate.detail ?? 'File modified time'} (original file time)`;
      }
    }
    // Filesystem times are suspect when an explicit older date exists. A file
    // copied today keeps its old filename/folder date but gets a new birthtime.
    if (fsIsMuchNewer && candidate.source === 'birthtime') {
      candidate.confidence = Math.max(0.1, Math.min(candidate.confidence, 0.3));
    }
  }

  candidates.sort((a, b) => {
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    const pa = priorityIndex(a.source, priority);
    const pb = priorityIndex(b.source, priority);
    if (pa !== pb) return pa - pb;
    return a.date.localeCompare(b.date);
  });

  const best = candidates[0];
  if (!best || best.confidence < minConfidence) {
    return { date: null, source: 'unknown', confidence: 0, precision: 'unknown' };
  }

  return {
    date: best.date,
    source: best.source,
    confidence: best.confidence,
    precision: best.precision,
  };
}

export function formatMonth(year: number, month: number): string {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

export function formatDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(parsed);
}

export function formatDayWithYear(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

export function formatDateForPrecision(
  date: string,
  precision: DatePrecision,
): string {
  if (precision === 'month' || precision === 'year') {
    const parsed = new Date(`${date}T00:00:00Z`);
    return new Intl.DateTimeFormat('en-GB', {
      month: precision === 'month' ? 'long' : undefined,
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  }
  return formatDayWithYear(date);
}
