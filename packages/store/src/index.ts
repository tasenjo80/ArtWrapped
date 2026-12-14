import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  isValidDayString,
  LIBRARY_FILTERS,
  REVIEW_FILTERS,
  type Artwork,
  type ArtworkListItem,
  type ArtworkOverride,
  type BulkCopyGroup,
  type DateKind,
  type DatePrecision,
  type DateSource,
  type LibraryCounts,
  type LibraryFilter,
  type LibraryIndex,
  type LibraryPage,
  type LibraryQuery,
  type LibrarySnapshot,
  type LibrarySummary,
  type ReviewCounts,
  type ReviewFilter,
  type ReviewQuery,
} from '@artwrapped/core';

const SCHEMA_VERSION = 1;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS roots (
  id             INTEGER PRIMARY KEY,
  key            TEXT NOT NULL UNIQUE,
  path           TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  last_scan_at   TEXT,
  missing        INTEGER NOT NULL DEFAULT 0,
  warnings_json  TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS artworks (
  id                   TEXT PRIMARY KEY,
  root_id              INTEGER NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
  relative_path        TEXT NOT NULL,
  abs_path             TEXT NOT NULL,
  file_name            TEXT NOT NULL,
  ext                  TEXT NOT NULL,
  format               TEXT NOT NULL,
  bytes                INTEGER NOT NULL,
  width                INTEGER NOT NULL,
  height               INTEGER NOT NULL,
  content_hash         TEXT NOT NULL,
  perceptual_hash      TEXT,
  date                 TEXT,
  date_source          TEXT NOT NULL,
  date_confidence      REAL NOT NULL,
  date_precision       TEXT NOT NULL,
  date_kind            TEXT NOT NULL,
  candidates_json      TEXT NOT NULL,
  birthtime            TEXT,
  mtime                TEXT,
  mtime_ms             INTEGER NOT NULL,
  is_screenshot        INTEGER NOT NULL DEFAULT 0,
  is_capture           INTEGER NOT NULL DEFAULT 0,
  camera               TEXT,
  excluded             INTEGER NOT NULL DEFAULT 0,
  exclusion_reason     TEXT,
  duplicate_of         TEXT,
  missing              INTEGER NOT NULL DEFAULT 0,
  missing_at           TEXT,
  metadata_version     INTEGER NOT NULL,
  dating_fingerprint   TEXT NOT NULL,
  scanned_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  UNIQUE(root_id, relative_path)
);

CREATE INDEX IF NOT EXISTS artworks_root_path ON artworks(root_id, relative_path);
CREATE INDEX IF NOT EXISTS artworks_date ON artworks(missing, date);
CREATE INDEX IF NOT EXISTS artworks_visible ON artworks(missing, excluded, date);
CREATE INDEX IF NOT EXISTS artworks_hash ON artworks(content_hash);
CREATE INDEX IF NOT EXISTS artworks_mtime ON artworks(root_id, mtime_ms);

CREATE TABLE IF NOT EXISTS user_state (
  root_path      TEXT NOT NULL,
  relative_path  TEXT NOT NULL,
  date           TEXT,
  precision      TEXT NOT NULL,
  date_kind      TEXT NOT NULL,
  hidden         INTEGER NOT NULL DEFAULT 0,
  favorite       INTEGER NOT NULL DEFAULT 0,
  note           TEXT,
  updated_at     TEXT NOT NULL,
  PRIMARY KEY(root_path, relative_path)
);

CREATE INDEX IF NOT EXISTS user_state_flags ON user_state(hidden, favorite);

CREATE TABLE IF NOT EXISTS scan_runs (
  id            INTEGER PRIMARY KEY,
  root_id       INTEGER REFERENCES roots(id) ON DELETE SET NULL,
  started_at    TEXT NOT NULL,
  finished_at   TEXT,
  status        TEXT NOT NULL,
  seen          INTEGER NOT NULL DEFAULT 0,
  added         INTEGER NOT NULL DEFAULT 0,
  updated       INTEGER NOT NULL DEFAULT 0,
  unchanged     INTEGER NOT NULL DEFAULT 0,
  missing       INTEGER NOT NULL DEFAULT 0,
  error_json    TEXT
);

CREATE TABLE IF NOT EXISTS scan_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS derivative_cache (
  content_hash  TEXT NOT NULL,
  kind          TEXT NOT NULL,
  bytes         INTEGER NOT NULL,
  last_used_at  TEXT NOT NULL,
  PRIMARY KEY(content_hash, kind)
);

CREATE INDEX IF NOT EXISTS derivative_cache_lru ON derivative_cache(last_used_at);
`;

export interface StoreCounts {
  roots: number;
  artworks: number;
  userState: number;
}

export interface StoredFile {
  artwork: Artwork;
  mtimeMs: number;
  metadataVersion: number;
  datingFingerprint: string;
  missing: boolean;
}

export type ScanRecord = StoredFile;

export interface ScanRunSummary {
  status: 'complete' | 'cancelled' | 'failed';
  seen: number;
  added: number;
  updated: number;
  unchanged: number;
  missing: number;
  errors?: string[];
}

export interface MissingResult {
  missing: number;
  restored: number;
}

export interface LibraryStore {
  readonly dbPath: string;
  close(): void;
  counts(): StoreCounts;
  isEmpty(): boolean;
  rootPaths(): string[];
  importLibraryIndex(
    index: LibraryIndex,
    overrides?: Record<string, ArtworkOverride>,
  ): LibraryIndex;
  replaceLibraryIndex(index: LibraryIndex): LibraryIndex;
  loadLibraryIndex(): LibraryIndex | null;
  syncOverrides(overrides: Record<string, ArtworkOverride>): void;
  getRootFiles(rootPath: string): Map<string, StoredFile>;
  upsertScanBatch(rootPath: string, records: ScanRecord[]): void;
  reconcileMissing(rootPath: string, seen: Set<string>): MissingResult;
  beginScanRun(rootPath: string): number;
  finishScanRun(id: number, summary: ScanRunSummary): void;
  setRootWarnings(rootPath: string, warnings: string[]): void;
  queryLibrary(query: LibraryQuery): LibraryPage;
  queryReview(query: ReviewQuery): LibraryPage;
  getArtwork(id: string): Artwork | null;
  getSnapshot(revision: number): LibrarySnapshot;
  getBulkCopyGroups(): BulkCopyGroup[];
}

interface RootRow {
  id: number;
  key: string;
  path: string;
  last_scan_at: string | null;
  warnings_json: string;
}

interface ArtworkRow {
  id: string;
  relative_path: string;
  abs_path: string;
  file_name: string;
  ext: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  content_hash: string;
  perceptual_hash: string | null;
  date: string | null;
  date_source: string;
  date_confidence: number;
  date_precision: string;
  date_kind: string;
  candidates_json: string;
  birthtime: string | null;
  mtime: string | null;
  mtime_ms: number;
  is_screenshot: number;
  is_capture: number;
  camera: string | null;
  excluded: number;
  exclusion_reason: string | null;
  duplicate_of: string | null;
  missing: number;
  metadata_version: number;
  dating_fingerprint: string;
  root_path: string;
  scanned_at: string;
  warnings_json: string;
}

function normalizeKeyPath(value: string): string {
  const normalized = value.replace(/\\/g, '/');
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

export function rootKeyForPath(rootPath: string): string {
  return createHash('sha1').update(normalizeKeyPath(rootPath)).digest('hex');
}

export function artworkIdFor(rootKey: string, relativePath: string): string {
  return createHash('sha1')
    .update(`${rootKey}|${relativePath.replace(/\\/g, '/')}`)
    .digest('hex');
}

function parseWarnings(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === 'string')
      : [];
  } catch {
    return [];
  }
}

function parseCandidates(value: string): Artwork['candidates'] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function artworkFromRow(row: ArtworkRow): Artwork {
  return {
    id: row.id,
    rootPath: row.root_path,
    path: row.abs_path,
    relativePath: row.relative_path,
    fileName: row.file_name,
    ext: row.ext,
    format: row.format,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    contentHash: row.content_hash,
    perceptualHash: row.perceptual_hash,
    date: row.date,
    dateSource: row.date_source as Artwork['dateSource'],
    dateConfidence: row.date_confidence,
    datePrecision: row.date_precision as Artwork['datePrecision'],
    dateKind: row.date_kind as Artwork['dateKind'],
    candidates: parseCandidates(row.candidates_json),
    birthtime: row.birthtime,
    mtime: row.mtime,
    isScreenshot: Boolean(row.is_screenshot),
    isCapture: Boolean(row.is_capture),
    camera: row.camera,
    excluded: Boolean(row.excluded),
    exclusionReason: row.exclusion_reason,
    duplicateOf: row.duplicate_of,
    hidden: false,
    favorite: false,
  };
}

function storedFileFromRow(row: ArtworkRow): StoredFile {
  return {
    artwork: artworkFromRow(row),
    mtimeMs: row.mtime_ms,
    metadataVersion: row.metadata_version,
    datingFingerprint: row.dating_fingerprint,
    missing: Boolean(row.missing),
  };
}

const EFFECTIVE_CTE = `
WITH effective AS (
  SELECT
    a.id,
    r.path AS root_path,
    a.abs_path,
    a.relative_path,
    a.file_name,
    a.ext,
    a.format,
    a.bytes,
    a.width,
    a.height,
    a.content_hash,
    a.perceptual_hash,
    CASE WHEN u.date IS NOT NULL THEN u.date ELSE a.date END AS date_eff,
    CASE WHEN u.date IS NOT NULL THEN 'manual' ELSE a.date_source END AS source_eff,
    CASE WHEN u.date IS NOT NULL THEN 1 ELSE a.date_confidence END AS confidence_eff,
    CASE WHEN u.date IS NOT NULL THEN u.precision ELSE a.date_precision END AS precision_eff,
    CASE WHEN u.date IS NOT NULL THEN u.date_kind ELSE a.date_kind END AS kind_eff,
    a.candidates_json,
    a.birthtime,
    a.mtime,
    a.is_screenshot,
    a.is_capture,
    a.camera,
    a.excluded,
    a.exclusion_reason,
    a.duplicate_of,
    COALESCE(u.hidden, 0) AS hidden_eff,
    COALESCE(u.favorite, 0) AS favorite_eff
  FROM artworks a
  JOIN roots r ON r.id = a.root_id
  LEFT JOIN user_state u
    ON u.root_path = replace(r.path, char(92), '/')
   AND u.relative_path = a.relative_path
  WHERE a.missing = 0
)
`;

const LIBRARY_FILTER_SQL: Record<LibraryFilter, string> = {
  included: 'excluded = 0 AND hidden_eff = 0',
  undated: 'excluded = 0 AND hidden_eff = 0 AND date_eff IS NULL',
  captures: 'excluded = 0 AND hidden_eff = 0 AND is_capture = 1',
  hidden: 'excluded = 0 AND hidden_eff = 1',
  favorites: 'excluded = 0 AND favorite_eff = 1',
  excluded: 'excluded = 1',
  all: '1 = 1',
};

const REVIEW_FILTER_SQL: Record<ReviewFilter, string> = {
  attention:
    "excluded = 0 AND (date_eff IS NULL OR confidence_eff < 0.7 OR source_eff IN ('birthtime', 'mtime'))",
  undated: 'excluded = 0 AND date_eff IS NULL',
  captured: 'excluded = 0 AND is_capture = 1',
  hidden: 'excluded = 0 AND hidden_eff = 1',
  favorites: 'excluded = 0 AND favorite_eff = 1',
  all: 'excluded = 0',
};

const LIBRARY_SORT = 'date_eff DESC, relative_path ASC, id ASC';
const REVIEW_SORT = `
  CASE
    WHEN date_eff IS NULL THEN 0
    WHEN source_eff IN ('birthtime', 'mtime') THEN 1
    WHEN source_eff = 'manual' THEN 5
    ELSE 2 + confidence_eff
  END ASC,
  date_eff ASC,
  relative_path ASC,
  id ASC
`;

interface EffectiveRow {
  id: string;
  root_path: string;
  abs_path: string;
  relative_path: string;
  file_name: string;
  ext: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  content_hash: string;
  perceptual_hash: string | null;
  date_eff: string | null;
  source_eff: string;
  confidence_eff: number;
  precision_eff: string;
  kind_eff: string;
  candidates_json: string;
  birthtime: string | null;
  mtime: string | null;
  is_screenshot: number;
  is_capture: number;
  camera: string | null;
  excluded: number;
  exclusion_reason: string | null;
  duplicate_of: string | null;
  hidden_eff: number;
  favorite_eff: number;
}

function listItemFromRow(row: EffectiveRow): ArtworkListItem {
  return {
    id: row.id,
    relativePath: row.relative_path,
    fileName: row.file_name,
    date: row.date_eff,
    dateSource: row.source_eff as DateSource,
    dateConfidence: row.confidence_eff,
    datePrecision: row.precision_eff as DatePrecision,
    dateKind: row.kind_eff as DateKind,
    isCapture: Boolean(row.is_capture),
    excluded: Boolean(row.excluded),
    exclusionReason: row.exclusion_reason,
    hidden: Boolean(row.hidden_eff),
    favorite: Boolean(row.favorite_eff),
    duplicateOf: row.duplicate_of,
    width: row.width,
    height: row.height,
    contentHash: row.content_hash,
  };
}

function effectiveArtworkFromRow(row: EffectiveRow): Artwork {
  return {
    id: row.id,
    rootPath: row.root_path,
    path: row.abs_path,
    relativePath: row.relative_path,
    fileName: row.file_name,
    ext: row.ext,
    format: row.format,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    contentHash: row.content_hash,
    perceptualHash: row.perceptual_hash,
    date: row.date_eff,
    dateSource: row.source_eff as DateSource,
    dateConfidence: row.confidence_eff,
    datePrecision: row.precision_eff as DatePrecision,
    dateKind: row.kind_eff as DateKind,
    candidates: parseCandidates(row.candidates_json),
    birthtime: row.birthtime,
    mtime: row.mtime,
    isScreenshot: Boolean(row.is_screenshot),
    isCapture: Boolean(row.is_capture),
    camera: row.camera,
    excluded: Boolean(row.excluded),
    exclusionReason: row.exclusion_reason,
    duplicateOf: row.duplicate_of,
    hidden: Boolean(row.hidden_eff),
    favorite: Boolean(row.favorite_eff),
  };
}

function clampLimit(value: number): number {
  return Math.min(500, Math.max(1, Math.floor(value)));
}

function remapIndexIds(index: LibraryIndex): {
  rootKey: string;
  index: LibraryIndex;
} {
  const rootKey = rootKeyForPath(index.rootPath);
  const idMap = new Map<string, string>();
  for (const artwork of index.artworks) {
    idMap.set(artwork.id, artworkIdFor(rootKey, artwork.relativePath));
  }

  return {
    rootKey,
    index: {
      ...index,
      artworks: index.artworks.map((artwork) => ({
        ...artwork,
        id: idMap.get(artwork.id) ?? artworkIdFor(rootKey, artwork.relativePath),
        duplicateOf: artwork.duplicateOf
          ? (idMap.get(artwork.duplicateOf) ?? null)
          : null,
      })),
    },
  };
}

class SqliteLibraryStore implements LibraryStore {
  private readonly db: DatabaseSync;

  constructor(public readonly dbPath: string) {
    this.db = new DatabaseSync(dbPath);
    try {
      this.db.exec('PRAGMA journal_mode = WAL');
      this.db.exec('PRAGMA synchronous = NORMAL');
      this.db.exec('PRAGMA foreign_keys = ON');
      this.db.exec('PRAGMA busy_timeout = 5000');
      this.migrate();
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  close(): void {
    this.db.close();
  }

  counts(): StoreCounts {
    const roots = this.db.prepare('SELECT COUNT(*) AS count FROM roots').get() as {
      count: number;
    };
    const artworks = this.db
      .prepare('SELECT COUNT(*) AS count FROM artworks')
      .get() as { count: number };
    const userState = this.db
      .prepare('SELECT COUNT(*) AS count FROM user_state')
      .get() as { count: number };
    return {
      roots: Number(roots.count),
      artworks: Number(artworks.count),
      userState: Number(userState.count),
    };
  }

  isEmpty(): boolean {
    return this.counts().roots === 0;
  }

  importLibraryIndex(
    index: LibraryIndex,
    overrides: Record<string, ArtworkOverride> = {},
  ): LibraryIndex {
    const stored = this.writeIndex(index);
    this.syncOverrides(overrides);
    return stored;
  }

  replaceLibraryIndex(index: LibraryIndex): LibraryIndex {
    return this.writeIndex(index);
  }

  loadLibraryIndex(): LibraryIndex | null {
    const roots = this.db
      .prepare('SELECT * FROM roots ORDER BY id')
      .all() as unknown as RootRow[];
    const first = roots[0];
    if (!first) return null;

    const rows = this.db
      .prepare(
        `SELECT a.*, r.path AS root_path, r.warnings_json AS warnings_json
         FROM artworks a
         JOIN roots r ON r.id = a.root_id
         WHERE a.missing = 0
         ORDER BY r.id, a.relative_path`,
      )
      .all() as unknown as ArtworkRow[];

    const warnings: string[] = [];
    for (const root of roots) {
      for (const warning of parseWarnings(root.warnings_json)) {
        if (!warnings.includes(warning)) warnings.push(warning);
      }
    }

    const scannedAt =
      roots
        .map((root) => root.last_scan_at)
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1) ?? new Date().toISOString();

    return {
      rootPath: first.path,
      rootPaths: roots.map((root) => root.path),
      scannedAt,
      artworks: rows.map(artworkFromRow),
      warnings,
    };
  }

  rootPaths(): string[] {
    const rows = this.db
      .prepare('SELECT path FROM roots ORDER BY id')
      .all() as unknown as Array<{ path: string }>;
    return rows.map((row) => row.path);
  }

  getRootFiles(rootPath: string): Map<string, StoredFile> {
    const root = this.db
      .prepare('SELECT * FROM roots WHERE key = ?')
      .get(rootKeyForPath(rootPath)) as RootRow | undefined;
    if (!root) return new Map();

    const rows = this.db
      .prepare(
        `SELECT a.*, r.path AS root_path, r.warnings_json AS warnings_json
         FROM artworks a
         JOIN roots r ON r.id = a.root_id
         WHERE a.root_id = ?`,
      )
      .all(root.id) as unknown as ArtworkRow[];

    return new Map(
      rows.map((row) => [row.relative_path, storedFileFromRow(row)]),
    );
  }

  upsertScanBatch(rootPath: string, records: ScanRecord[]): void {
    const rootId = this.ensureRoot(rootPath);
    const now = new Date().toISOString();
    const upsert = this.db.prepare(
      `INSERT INTO artworks (
        id, root_id, relative_path, abs_path, file_name, ext, format, bytes,
        width, height, content_hash, perceptual_hash, date, date_source,
        date_confidence, date_precision, date_kind, candidates_json, birthtime,
        mtime, mtime_ms, is_screenshot, is_capture, camera, excluded,
        exclusion_reason, duplicate_of, missing, missing_at, metadata_version,
        dating_fingerprint, scanned_at, updated_at
      ) VALUES (
        @id, @rootId, @relativePath, @absPath, @fileName, @ext, @format, @bytes,
        @width, @height, @contentHash, @perceptualHash, @date, @dateSource,
        @dateConfidence, @datePrecision, @dateKind, @candidatesJson, @birthtime,
        @mtime, @mtimeMs, @isScreenshot, @isCapture, @camera, @excluded,
        @exclusionReason, @duplicateOf, 0, NULL, @metadataVersion,
        @datingFingerprint, @scannedAt, @updatedAt
      )
      ON CONFLICT(id) DO UPDATE SET
        root_id = excluded.root_id,
        relative_path = excluded.relative_path,
        abs_path = excluded.abs_path,
        file_name = excluded.file_name,
        ext = excluded.ext,
        format = excluded.format,
        bytes = excluded.bytes,
        width = excluded.width,
        height = excluded.height,
        content_hash = excluded.content_hash,
        perceptual_hash = excluded.perceptual_hash,
        date = excluded.date,
        date_source = excluded.date_source,
        date_confidence = excluded.date_confidence,
        date_precision = excluded.date_precision,
        date_kind = excluded.date_kind,
        candidates_json = excluded.candidates_json,
        birthtime = excluded.birthtime,
        mtime = excluded.mtime,
        mtime_ms = excluded.mtime_ms,
        is_screenshot = excluded.is_screenshot,
        is_capture = excluded.is_capture,
        camera = excluded.camera,
        excluded = excluded.excluded,
        exclusion_reason = excluded.exclusion_reason,
        duplicate_of = excluded.duplicate_of,
        missing = 0,
        missing_at = NULL,
        metadata_version = excluded.metadata_version,
        dating_fingerprint = excluded.dating_fingerprint,
        scanned_at = excluded.scanned_at,
        updated_at = excluded.updated_at`,
    );

    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const record of records) {
        const artwork = record.artwork;
        upsert.run({
          id: artwork.id,
          rootId,
          relativePath: artwork.relativePath,
          absPath: artwork.path,
          fileName: artwork.fileName,
          ext: artwork.ext,
          format: artwork.format,
          bytes: artwork.bytes,
          width: artwork.width,
          height: artwork.height,
          contentHash: artwork.contentHash,
          perceptualHash: artwork.perceptualHash,
          date: artwork.date,
          dateSource: artwork.dateSource,
          dateConfidence: artwork.dateConfidence,
          datePrecision: artwork.datePrecision,
          dateKind: artwork.dateKind,
          candidatesJson: JSON.stringify(artwork.candidates),
          birthtime: artwork.birthtime,
          mtime: artwork.mtime,
          mtimeMs: record.mtimeMs,
          isScreenshot: artwork.isScreenshot ? 1 : 0,
          isCapture: artwork.isCapture ? 1 : 0,
          camera: artwork.camera,
          excluded: artwork.excluded ? 1 : 0,
          exclusionReason: artwork.exclusionReason,
          duplicateOf: artwork.duplicateOf,
          metadataVersion: record.metadataVersion,
          datingFingerprint: record.datingFingerprint,
          scannedAt: now,
          updatedAt: now,
        });
      }
      this.db
        .prepare('UPDATE roots SET last_scan_at = ?, missing = 0 WHERE id = ?')
        .run(now, rootId);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  reconcileMissing(rootPath: string, seen: Set<string>): MissingResult {
    const root = this.db
      .prepare('SELECT * FROM roots WHERE key = ?')
      .get(rootKeyForPath(rootPath)) as RootRow | undefined;
    if (!root) return { missing: 0, restored: 0 };

    const rows = this.db
      .prepare('SELECT id, relative_path, missing FROM artworks WHERE root_id = ?')
      .all(root.id) as unknown as Array<{
      id: string;
      relative_path: string;
      missing: number;
    }>;

    const markMissing = this.db.prepare(
      'UPDATE artworks SET missing = 1, missing_at = ? WHERE id = ?',
    );
    const markSeen = this.db.prepare(
      'UPDATE artworks SET missing = 0, missing_at = NULL WHERE id = ?',
    );
    const now = new Date().toISOString();
    let missing = 0;
    let restored = 0;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const row of rows) {
        const isSeen = seen.has(row.relative_path);
        if (isSeen && row.missing) {
          markSeen.run(row.id);
          restored += 1;
        } else if (!isSeen && !row.missing) {
          markMissing.run(now, row.id);
          missing += 1;
        }
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }

    return { missing, restored };
  }

  beginScanRun(rootPath: string): number {
    const rootId = this.ensureRoot(rootPath);
    const result = this.db
      .prepare(
        `INSERT INTO scan_runs
          (root_id, started_at, status, seen, added, updated, unchanged, missing)
         VALUES (?, ?, 'running', 0, 0, 0, 0, 0)`,
      )
      .run(rootId, new Date().toISOString());
    return Number(result.lastInsertRowid);
  }

  finishScanRun(id: number, summary: ScanRunSummary): void {
    const finishedAt = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE scan_runs
         SET finished_at = ?, status = ?, seen = ?, added = ?, updated = ?,
             unchanged = ?, missing = ?, error_json = ?
         WHERE id = ?`,
      )
      .run(
        finishedAt,
        summary.status,
        summary.seen,
        summary.added,
        summary.updated,
        summary.unchanged,
        summary.missing,
        summary.errors?.length ? JSON.stringify(summary.errors) : null,
        id,
      );
    this.db
      .prepare(
        `UPDATE roots SET last_scan_at = ?
         WHERE id = (SELECT root_id FROM scan_runs WHERE id = ?)`,
      )
      .run(finishedAt, id);
  }

  setRootWarnings(rootPath: string, warnings: string[]): void {
    this.db
      .prepare('UPDATE roots SET warnings_json = ? WHERE key = ?')
      .run(JSON.stringify(warnings), rootKeyForPath(rootPath));
  }

  queryLibrary(query: LibraryQuery): LibraryPage {
    const limit = clampLimit(query.limit);
    const offset = Math.max(0, Math.floor(query.offset));
    const clause = LIBRARY_FILTER_SQL[query.filter] ?? LIBRARY_FILTER_SQL.all;
    const totalRow = this.db
      .prepare(`${EFFECTIVE_CTE} SELECT COUNT(*) AS count FROM effective WHERE ${clause}`)
      .get() as { count: number };
    const rows = this.db
      .prepare(
        `${EFFECTIVE_CTE}
         SELECT * FROM effective
         WHERE ${clause}
         ORDER BY ${LIBRARY_SORT}
         LIMIT ? OFFSET ?`,
      )
      .all(limit, offset) as unknown as EffectiveRow[];

    return {
      items: rows.map(listItemFromRow),
      total: Number(totalRow.count),
      offset,
      limit,
      hasMore: offset + rows.length < Number(totalRow.count),
    };
  }

  queryReview(query: ReviewQuery): LibraryPage {
    const limit = clampLimit(query.limit);
    const offset = Math.max(0, Math.floor(query.offset));
    const clause = REVIEW_FILTER_SQL[query.filter] ?? REVIEW_FILTER_SQL.all;
    const totalRow = this.db
      .prepare(`${EFFECTIVE_CTE} SELECT COUNT(*) AS count FROM effective WHERE ${clause}`)
      .get() as { count: number };
    const rows = this.db
      .prepare(
        `${EFFECTIVE_CTE}
         SELECT * FROM effective
         WHERE ${clause}
         ORDER BY ${REVIEW_SORT}
         LIMIT ? OFFSET ?`,
      )
      .all(limit, offset) as unknown as EffectiveRow[];

    return {
      items: rows.map(listItemFromRow),
      total: Number(totalRow.count),
      offset,
      limit,
      hasMore: offset + rows.length < Number(totalRow.count),
    };
  }

  getArtwork(id: string): Artwork | null {
    const row = this.db
      .prepare(`${EFFECTIVE_CTE} SELECT * FROM effective WHERE id = ?`)
      .get(id) as EffectiveRow | undefined;
    return row ? effectiveArtworkFromRow(row) : null;
  }

  getSnapshot(revision: number): LibrarySnapshot {
    const libraryCounts = LIBRARY_FILTERS.map(
      (filter) =>
        `SUM(CASE WHEN ${LIBRARY_FILTER_SQL[filter]} THEN 1 ELSE 0 END) AS "lib_${filter}"`,
    ).join(', ');
    const reviewCounts = REVIEW_FILTERS.map(
      (filter) =>
        `SUM(CASE WHEN ${REVIEW_FILTER_SQL[filter]} THEN 1 ELSE 0 END) AS "review_${filter}"`,
    ).join(', ');

    const row = this.db
      .prepare(
        `${EFFECTIVE_CTE}
         SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN excluded = 0 THEN 1 ELSE 0 END) AS included,
           SUM(CASE WHEN excluded = 0 AND date_eff IS NOT NULL THEN 1 ELSE 0 END) AS dated,
           SUM(CASE WHEN excluded = 0 AND is_capture = 1 THEN 1 ELSE 0 END) AS captures,
           SUM(CASE WHEN excluded = 0 AND hidden_eff = 1 THEN 1 ELSE 0 END) AS hidden,
           SUM(CASE WHEN excluded = 1 THEN 1 ELSE 0 END) AS excluded,
           ${libraryCounts},
           ${reviewCounts}
         FROM effective`,
      )
      .get() as Record<string, number>;

    const roots = this.db
      .prepare('SELECT path, last_scan_at, warnings_json FROM roots ORDER BY id')
      .all() as unknown as Array<{
      path: string;
      last_scan_at: string | null;
      warnings_json: string;
    }>;

    const years = (
      this.db
        .prepare(
          `${EFFECTIVE_CTE}
           SELECT DISTINCT substr(date_eff, 1, 4) AS year
           FROM effective
           WHERE excluded = 0 AND date_eff IS NOT NULL
           ORDER BY year ASC`,
        )
        .all() as unknown as Array<{ year: string }>
    )
      .map((entry) => Number(entry.year))
      .filter((year) => Number.isFinite(year));

    const warnings: string[] = [];
    for (const root of roots) {
      for (const warning of parseWarnings(root.warnings_json)) {
        if (!warnings.includes(warning)) warnings.push(warning);
      }
    }

    const scannedAt =
      roots
        .map((root) => root.last_scan_at)
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1) ?? new Date().toISOString();

    const total = Number(row.total ?? 0);
    const included = Number(row.included ?? 0);
    const dated = Number(row.dated ?? 0);
    const summary: LibrarySummary = {
      total,
      included,
      dated,
      undated: Math.max(0, included - dated),
      captures: Number(row.captures ?? 0),
      hidden: Number(row.hidden ?? 0),
      excluded: Number(row.excluded ?? 0),
      years,
    };

    const counts = Object.fromEntries(
      LIBRARY_FILTERS.map((filter) => [filter, Number(row[`lib_${filter}`] ?? 0)]),
    ) as LibraryCounts;
    const review = Object.fromEntries(
      REVIEW_FILTERS.map((filter) => [filter, Number(row[`review_${filter}`] ?? 0)]),
    ) as ReviewCounts;

    return {
      revision,
      rootPaths: roots.map((root) => root.path),
      scannedAt,
      summary,
      years,
      counts,
      reviewCounts: review,
      warnings,
    };
  }

  getBulkCopyGroups(): BulkCopyGroup[] {
    const rows = this.db
      .prepare(
        `${EFFECTIVE_CTE}
         SELECT id, relative_path, birthtime, mtime, source_eff,
                is_capture, hidden_eff, favorite_eff
         FROM effective
         WHERE excluded = 0 AND birthtime IS NOT NULL`,
      )
      .all() as unknown as Array<{
      id: string;
      relative_path: string;
      birthtime: string;
      mtime: string | null;
      source_eff: string;
      is_capture: number;
      hidden_eff: number;
      favorite_eff: number;
    }>;

    const byCreation = new Map<string, typeof rows>();
    for (const row of rows) {
      const group = byCreation.get(row.birthtime);
      if (group) group.push(row);
      else byCreation.set(row.birthtime, [row]);
    }

    const threshold = Math.max(5, Math.ceil(rows.length * 0.1));
    return Array.from(byCreation.entries())
      .filter(([, group]) => group.length >= threshold)
      .map(([creation, group]) => ({
        creation,
        count: group.length,
        fixable: group
          .filter(
            (row) =>
              row.mtime !== null &&
              isValidDayString(row.mtime) &&
              row.mtime !== row.birthtime &&
              row.source_eff !== 'manual',
          )
          .map((row) => ({
            id: row.id,
            relativePath: row.relative_path,
            mtime: row.mtime as string,
            birthtime: row.birthtime,
            isCapture: Boolean(row.is_capture),
            hidden: Boolean(row.hidden_eff),
            favorite: Boolean(row.favorite_eff),
            dateSource: row.source_eff as DateSource,
          })),
      }))
      .filter((group) => group.fixable.length >= 2)
      .sort((a, b) => b.fixable.length - a.fixable.length);
  }

  syncOverrides(overrides: Record<string, ArtworkOverride>): void {
    const now = new Date().toISOString();
    const insert = this.db.prepare(
      `INSERT INTO user_state
        (root_path, relative_path, date, precision, date_kind, hidden, favorite, note, updated_at)
       VALUES
        (@rootPath, @relativePath, @date, @precision, @dateKind, @hidden, @favorite, @note, @updatedAt)`,
    );

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM user_state');
      for (const [key, override] of Object.entries(overrides)) {
        const separator = key.indexOf('|');
        if (separator <= 0) continue;
        const rootPath = key.slice(0, separator);
        const relativePath = key.slice(separator + 1);
        if (!relativePath) continue;
        insert.run({
          rootPath,
          relativePath,
          date: override.date,
          precision: override.precision,
          dateKind: override.dateKind,
          hidden: override.hidden ? 1 : 0,
          favorite: override.favorite ? 1 : 0,
          note: override.note ?? null,
          updatedAt: override.updatedAt ?? now,
        });
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private migrate(): void {
    const row = this.db.prepare('PRAGMA user_version').get() as
      | { user_version?: number }
      | undefined;
    const version = Number(row?.user_version ?? 0);

    if (version === SCHEMA_VERSION) return;
    if (version !== 0) {
      throw new Error(
        `Library database schema ${version} is newer than this app supports (${SCHEMA_VERSION}).`,
      );
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec(SCHEMA_SQL);
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private ensureRoot(rootPath: string): number {
    const key = rootKeyForPath(rootPath);
    const existing = this.db
      .prepare('SELECT id FROM roots WHERE key = ?')
      .get(key) as { id: number } | undefined;
    if (existing) {
      this.db
        .prepare('UPDATE roots SET path = ?, missing = 0 WHERE id = ?')
        .run(rootPath, existing.id);
      return Number(existing.id);
    }

    const result = this.db
      .prepare(
        `INSERT INTO roots (key, path, created_at, last_scan_at, missing, warnings_json)
         VALUES (?, ?, ?, NULL, 0, '[]')`,
      )
      .run(key, rootPath, new Date().toISOString());
    return Number(result.lastInsertRowid);
  }

  private writeIndex(index: LibraryIndex): LibraryIndex {
    const remapped = remapIndexIds(index);
    const now = new Date().toISOString();
    const rootKey = remapped.rootKey;
    const remappedIndex = remapped.index;

    const insertRoot = this.db.prepare(
      `INSERT INTO roots (key, path, created_at, last_scan_at, missing, warnings_json)
       VALUES (@key, @path, @createdAt, @lastScanAt, 0, @warningsJson)`,
    );
    const insertArtwork = this.db.prepare(
      `INSERT INTO artworks (
        id, root_id, relative_path, abs_path, file_name, ext, format, bytes,
        width, height, content_hash, perceptual_hash, date, date_source,
        date_confidence, date_precision, date_kind, candidates_json, birthtime,
        mtime, mtime_ms, is_screenshot, is_capture, camera, excluded,
        exclusion_reason, duplicate_of, missing, missing_at, metadata_version,
        dating_fingerprint, scanned_at, updated_at
      ) VALUES (
        @id, @rootId, @relativePath, @absPath, @fileName, @ext, @format, @bytes,
        @width, @height, @contentHash, @perceptualHash, @date, @dateSource,
        @dateConfidence, @datePrecision, @dateKind, @candidatesJson, @birthtime,
        @mtime, 0, @isScreenshot, @isCapture, @camera, @excluded,
        @exclusionReason, @duplicateOf, 0, NULL, 1,
        'legacy', @scannedAt, @updatedAt
      )`,
    );

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM artworks');

      const existingRoot = this.db
        .prepare('SELECT id FROM roots WHERE key = ?')
        .get(rootKey) as { id: number } | undefined;

      let rootId: number;
      if (existingRoot) {
        rootId = Number(existingRoot.id);
        this.db
          .prepare(
            `UPDATE roots
             SET path = ?, last_scan_at = ?, warnings_json = ?, missing = 0
             WHERE id = ?`,
          )
          .run(
            remappedIndex.rootPath,
            remappedIndex.scannedAt,
            JSON.stringify(remappedIndex.warnings ?? []),
            rootId,
          );
      } else {
        const rootResult = insertRoot.run({
          key: rootKey,
          path: remappedIndex.rootPath,
          createdAt: now,
          lastScanAt: remappedIndex.scannedAt,
          warningsJson: JSON.stringify(remappedIndex.warnings ?? []),
        });
        rootId = Number(rootResult.lastInsertRowid);
      }

      for (const artwork of remappedIndex.artworks) {
        insertArtwork.run({
          id: artwork.id,
          rootId,
          relativePath: artwork.relativePath,
          absPath: artwork.path,
          fileName: artwork.fileName,
          ext: artwork.ext,
          format: artwork.format,
          bytes: artwork.bytes,
          width: artwork.width,
          height: artwork.height,
          contentHash: artwork.contentHash,
          perceptualHash: artwork.perceptualHash,
          date: artwork.date,
          dateSource: artwork.dateSource,
          dateConfidence: artwork.dateConfidence,
          datePrecision: artwork.datePrecision,
          dateKind: artwork.dateKind,
          candidatesJson: JSON.stringify(artwork.candidates),
          birthtime: artwork.birthtime,
          mtime: artwork.mtime,
          isScreenshot: artwork.isScreenshot ? 1 : 0,
          isCapture: artwork.isCapture ? 1 : 0,
          camera: artwork.camera,
          excluded: artwork.excluded ? 1 : 0,
          exclusionReason: artwork.exclusionReason,
          duplicateOf: artwork.duplicateOf,
          scannedAt: remappedIndex.scannedAt,
          updatedAt: now,
        });
      }

      this.db
        .prepare(
          `DELETE FROM roots
           WHERE key != ?
             AND id NOT IN (SELECT root_id FROM artworks)`,
        )
        .run(rootKey);

      this.db
        .prepare(
          `INSERT INTO scan_runs
            (root_id, started_at, finished_at, status, seen, added, updated, unchanged, missing)
           VALUES (?, ?, ?, 'complete', ?, ?, 0, 0, 0)`,
        )
        .run(rootId, now, now, remappedIndex.artworks.length, remappedIndex.artworks.length);

      this.db
        .prepare(
          `INSERT INTO scan_meta (key, value) VALUES ('legacy_imported_at', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        )
        .run(now);

      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }

    return remappedIndex;
  }
}

export function openLibraryStore(dbPath: string): LibraryStore {
  return new SqliteLibraryStore(dbPath);
}
