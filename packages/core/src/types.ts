export const DATE_SOURCES = [
  'exif',
  'xmp',
  'filename',
  'folder',
  'birthtime',
  'mtime',
  'manual',
] as const;

export type DateSource = (typeof DATE_SOURCES)[number] | 'unknown';

export type DatePrecision = 'day' | 'month' | 'year' | 'unknown';

export type DateKind = 'made' | 'captured' | 'scanned' | 'unknown';

export interface DateCandidate {
  /** Local calendar date, YYYY-MM-DD. Month/year precision uses the first valid day. */
  date: string;
  source: DateSource;
  confidence: number;
  precision: DatePrecision;
  detail?: string;
}

export interface Artwork {
  id: string;
  rootPath: string;
  path: string;
  relativePath: string;
  fileName: string;
  ext: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  contentHash: string;
  perceptualHash: string | null;
  date: string | null;
  dateSource: DateSource;
  dateConfidence: number;
  datePrecision: DatePrecision;
  dateKind: DateKind;
  candidates: DateCandidate[];
  birthtime: string | null;
  mtime: string | null;
  isScreenshot: boolean;
  isCapture: boolean;
  camera: string | null;
  excluded: boolean;
  exclusionReason: string | null;
  duplicateOf: string | null;
}

export interface LibraryIndex {
  rootPath: string;
  scannedAt: string;
  artworks: Artwork[];
  warnings?: string[];
}

export interface LibrarySummary {
  total: number;
  included: number;
  dated: number;
  undated: number;
  captures: number;
  excluded: number;
  years: number[];
}
