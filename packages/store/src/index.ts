import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  Artwork,
  ArtworkOverride,
  LibraryIndex,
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

export interface LibraryStore {
  readonly dbPath: string;
  close(): void;
  counts(): StoreCounts;
  isEmpty(): boolean;
  importLibraryIndex(
    index: LibraryIndex,
    overrides?: Record<string, ArtworkOverride>,
  ): LibraryIndex;
  replaceLibraryIndex(index: LibraryIndex): LibraryIndex;
  loadLibraryIndex(): LibraryIndex | null;
  syncOverrides(overrides: Record<string, ArtworkOverride>): void;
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
  is_screenshot: number;
  is_capture: number;
  camera: string | null;
  excluded: number;
  exclusion_reason: string | null;
  duplicate_of: string | null;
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
    const root = this.db
      .prepare('SELECT * FROM roots ORDER BY id LIMIT 1')
      .get() as RootRow | undefined;
    if (!root) return null;

    const rows = this.db
      .prepare(
        `SELECT a.*, r.path AS root_path, r.warnings_json AS warnings_json
         FROM artworks a
         JOIN roots r ON r.id = a.root_id
         WHERE a.root_id = ?
         ORDER BY a.relative_path`,
      )
      .all(root.id) as unknown as ArtworkRow[];

    const artworks: Artwork[] = rows.map((row) => ({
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
    }));

    return {
      rootPath: root.path,
      scannedAt: root.last_scan_at ?? new Date().toISOString(),
      artworks,
      warnings: parseWarnings(root.warnings_json),
    };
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
