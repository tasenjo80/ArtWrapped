import type {
  DateKind,
  DatePrecision,
  DateSource,
  LibrarySummary,
} from './types';

export const LIBRARY_FILTERS = [
  'included',
  'undated',
  'captures',
  'hidden',
  'favorites',
  'excluded',
  'all',
] as const;

export type LibraryFilter = (typeof LIBRARY_FILTERS)[number];

export const REVIEW_FILTERS = [
  'attention',
  'undated',
  'captured',
  'hidden',
  'favorites',
  'all',
] as const;

export type ReviewFilter = (typeof REVIEW_FILTERS)[number];

export interface ArtworkListItem {
  id: string;
  relativePath: string;
  fileName: string;
  date: string | null;
  dateSource: DateSource;
  dateConfidence: number;
  datePrecision: DatePrecision;
  dateKind: DateKind;
  isCapture: boolean;
  excluded: boolean;
  exclusionReason: string | null;
  hidden: boolean;
  favorite: boolean;
  duplicateOf: string | null;
  width: number;
  height: number;
  contentHash: string;
}

export interface LibraryPage {
  items: ArtworkListItem[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

export type LibraryCounts = Record<LibraryFilter, number>;
export type ReviewCounts = Record<ReviewFilter, number>;

export interface LibrarySnapshot {
  revision: number;
  rootPaths: string[];
  scannedAt: string;
  summary: LibrarySummary;
  years: number[];
  counts: LibraryCounts;
  reviewCounts: ReviewCounts;
  warnings: string[];
}

export interface BulkCopyItem {
  id: string;
  relativePath: string;
  mtime: string;
  birthtime: string;
  isCapture: boolean;
  hidden: boolean;
  favorite: boolean;
  dateSource: DateSource;
}

export interface BulkCopyGroup {
  creation: string;
  count: number;
  fixable: BulkCopyItem[];
}

export interface LibraryQuery {
  filter: LibraryFilter;
  offset: number;
  limit: number;
}

export interface ReviewQuery {
  filter: ReviewFilter;
  offset: number;
  limit: number;
}
