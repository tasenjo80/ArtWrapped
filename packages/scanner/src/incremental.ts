import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  resolveDate,
  toDayString,
  type Artwork,
  type LibraryIndex,
} from '@artwrapped/core';
import { sketchbookPolicyForRoot, type AppConfig } from '@artwrapped/config';
import {
  artworkIdFor,
  rootKeyForPath,
  type LibraryStore,
  type ScanRecord,
  type ScanRunSummary,
  type StoredFile,
} from '@artwrapped/store';
import {
  applyDuplicates,
  buildArtwork,
  bulkCopyWarnings,
  contentHashFor,
  discoverFiles,
  ensureThumbnail,
  isScreenLikeScreenshot,
  SCAN_METADATA_VERSION,
  type DiscoveredFile,
  type ScanProgress,
} from './index';

const INCREMENTAL_CONCURRENCY = 6;

export class ScanCancelledError extends Error {
  constructor() {
    super('Scan cancelled.');
    this.name = 'ScanCancelledError';
  }
}

interface Fingerprint {
  extract: string;
  select: string;
}

export interface IncrementalSummary {
  added: number;
  updated: number;
  unchanged: number;
  skipped: number;
  missing: number;
  restored: number;
  errors: string[];
}

export interface IncrementalScanOptions {
  roots: string[];
  config: AppConfig;
  thumbsDir: string;
  store: LibraryStore;
  onProgress?: (progress: ScanProgress) => void;
  signal?: AbortSignal;
}

export interface IncrementalScanResult {
  index: LibraryIndex;
  summary: IncrementalSummary;
}

function sameRoot(a: string, b: string): boolean {
  const normalize = (value: string) => {
    const normalized = value.replace(/\\/g, '/');
    return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
  };
  return normalize(a) === normalize(b);
}

function fingerprintFor(config: AppConfig, rootPath: string): Fingerprint {
  const root = config.library.roots.find((entry) => sameRoot(entry.path, rootPath));
  const extract = createHash('sha1')
    .update(
      JSON.stringify({
        metadata: SCAN_METADATA_VERSION,
        // Candidate extraction depends on these patterns and capture detection.
        filenamePatterns: config.dating.filenamePatterns,
        folderPatterns: config.dating.folderPatterns,
        photos: {
          sketchbook: config.photos.sketchbook,
          detectCamera: config.photos.detectCamera,
          folderHints: config.photos.folderHints,
        },
        rootPhotos: root?.photos ?? null,
      }),
    )
    .digest('hex');
  const select = createHash('sha1')
    .update(
      JSON.stringify({
        priority: config.dating.priority,
        minConfidence: config.dating.minConfidence,
        timezone: config.dating.timezone,
        fixedTimezone: config.dating.fixedTimezone,
      }),
    )
    .digest('hex');
  return { extract, select };
}

function serialiseFingerprint(fingerprint: Fingerprint): string {
  return JSON.stringify({ version: 1, ...fingerprint });
}

function parseFingerprint(value: string): Fingerprint | null {
  try {
    const parsed = JSON.parse(value) as Partial<Fingerprint> & { version?: number };
    if (
      parsed.version !== 1 ||
      typeof parsed.extract !== 'string' ||
      typeof parsed.select !== 'string'
    ) {
      return null;
    }
    return { extract: parsed.extract, select: parsed.select };
  } catch {
    return null;
  }
}

function recomputeDate(artwork: Artwork, config: AppConfig): Artwork {
  const resolved = resolveDate({
    candidates: artwork.candidates,
    birthtime: artwork.birthtime,
    mtime: artwork.mtime,
    minConfidence: config.dating.minConfidence,
    priority: config.dating.priority,
  });
  return {
    ...artwork,
    date: resolved.date,
    dateSource: resolved.source,
    dateConfidence: resolved.confidence,
    datePrecision: resolved.precision,
  };
}

function applyExclusions(
  artwork: Artwork,
  config: AppConfig,
  rootPath: string,
): Artwork {
  const policy = sketchbookPolicyForRoot(config, rootPath);
  const captureExcluded = artwork.isCapture && policy === 'exclude';
  const screenshotExcluded =
    artwork.isScreenshot &&
    (config.library.screenshots === 'exclude' ||
      (config.library.screenshots === 'auto' &&
        isScreenLikeScreenshot(artwork.width, artwork.height)));

  let excluded = false;
  let exclusionReason: string | null = null;
  if (captureExcluded) {
    excluded = true;
    exclusionReason = 'Sketchbook photo policy: excluded';
  } else if (screenshotExcluded) {
    excluded = true;
    exclusionReason = 'Screenshot excluded by settings';
  }

  return {
    ...artwork,
    excluded,
    exclusionReason,
    duplicateOf: null,
  };
}

function withUpdatedStat(
  artwork: Artwork,
  file: DiscoveredFile,
  config: AppConfig,
  rootPath: string,
): Artwork {
  const birthtime = toDayString(file.stat.birthtime);
  const mtime = toDayString(file.stat.mtime);
  const candidates = artwork.candidates.filter(
    (candidate) => candidate.source !== 'birthtime' && candidate.source !== 'mtime',
  );
  candidates.push({
    date: birthtime,
    source: 'birthtime',
    confidence: 0.6,
    precision: 'day',
    detail: 'File creation time',
  });
  candidates.push({
    date: mtime,
    source: 'mtime',
    confidence: 0.35,
    precision: 'day',
    detail: 'File modified time',
  });

  return applyExclusions(
    recomputeDate(
      {
        ...artwork,
        rootPath,
        path: file.filePath,
        relativePath: file.relativePath,
        fileName: path.basename(file.filePath),
        bytes: file.stat.size,
        birthtime,
        mtime,
        candidates,
      },
      config,
    ),
    config,
    rootPath,
  );
}

async function analyseFile(
  file: DiscoveredFile,
  rootPath: string,
  config: AppConfig,
  thumbsDir: string,
): Promise<Artwork | null> {
  const buffer = await fs.readFile(file.filePath);
  const artwork = await buildArtwork(
    rootPath,
    file.filePath,
    config,
    thumbsDir,
    file.stat,
    buffer,
  );
  if (!artwork) return null;
  artwork.id = artworkIdFor(rootKeyForPath(rootPath), file.relativePath);
  return applyExclusions(artwork, config, rootPath);
}

async function migrateLegacyThumb(
  contentHash: string,
  thumbsDir: string,
  legacyThumbs: Set<string>,
): Promise<void> {
  if (!legacyThumbs.has(contentHash)) return;
  try {
    await ensureThumbnail(null, thumbsDir, contentHash);
    legacyThumbs.delete(contentHash);
  } catch {
    // Best-effort: the protocol still falls back to the legacy thumbnail.
  }
}

async function classifyFile(
  file: DiscoveredFile,
  cached: StoredFile | undefined,
  rootPath: string,
  config: AppConfig,
  thumbsDir: string,
  legacyThumbs: Set<string>,
  fingerprint: Fingerprint,
  fingerprintValue: string,
): Promise<{ artwork: Artwork; record: ScanRecord; status: 'added' | 'updated' | 'unchanged' } | null> {
  const cachedFingerprint = cached
    ? parseFingerprint(cached.datingFingerprint)
    : null;
  const sameMetadata = cached?.metadataVersion === SCAN_METADATA_VERSION;
  const sameExtract = cachedFingerprint?.extract === fingerprint.extract;
  const sameSelect = cachedFingerprint?.select === fingerprint.select;
  const sameStat =
    cached !== undefined &&
    cached.artwork.bytes === file.stat.size &&
    cached.mtimeMs === file.stat.mtimeMs;

  if (cached && sameMetadata && sameExtract && sameSelect && sameStat) {
    await migrateLegacyThumb(cached.artwork.contentHash, thumbsDir, legacyThumbs);
    return {
      artwork: cached.artwork,
      record: {
        artwork: cached.artwork,
        mtimeMs: file.stat.mtimeMs,
        metadataVersion: SCAN_METADATA_VERSION,
        datingFingerprint: fingerprintValue,
        missing: false,
      },
      status: 'unchanged',
    };
  }

  if (cached && sameMetadata && sameExtract) {
    if (sameStat) {
      await migrateLegacyThumb(cached.artwork.contentHash, thumbsDir, legacyThumbs);
      const artwork = applyExclusions(
        sameSelect ? cached.artwork : recomputeDate(cached.artwork, config),
        config,
        rootPath,
      );
      return {
        artwork,
        record: {
          artwork,
          mtimeMs: file.stat.mtimeMs,
          metadataVersion: SCAN_METADATA_VERSION,
          datingFingerprint: fingerprintValue,
          missing: false,
        },
        status: 'updated',
      };
    }

    const buffer = await fs.readFile(file.filePath);
    if (contentHashFor(buffer) === cached.artwork.contentHash) {
      await migrateLegacyThumb(cached.artwork.contentHash, thumbsDir, legacyThumbs);
      const artwork = withUpdatedStat(cached.artwork, file, config, rootPath);
      return {
        artwork,
        record: {
          artwork,
          mtimeMs: file.stat.mtimeMs,
          metadataVersion: SCAN_METADATA_VERSION,
          datingFingerprint: fingerprintValue,
          missing: false,
        },
        status: 'updated',
      };
    }
  }

  const artwork = await analyseFile(file, rootPath, config, thumbsDir);
  if (!artwork) return null;
  return {
    artwork,
    record: {
      artwork,
      mtimeMs: file.stat.mtimeMs,
      metadataVersion: SCAN_METADATA_VERSION,
      datingFingerprint: fingerprintValue,
      missing: false,
    },
    status: cached ? 'updated' : 'added',
  };
}

async function scanRoot(
  rootPath: string,
  config: AppConfig,
  thumbsDir: string,
  legacyThumbs: Set<string>,
  store: LibraryStore,
  onProgress?: (progress: ScanProgress) => void,
  signal?: AbortSignal,
): Promise<{ records: ScanRecord[]; summary: IncrementalSummary }> {
  await fs.access(rootPath);
  const fingerprint = fingerprintFor(config, rootPath);
  const fingerprintValue = serialiseFingerprint(fingerprint);
  const existing = store.getRootFiles(rootPath);
  const runId = store.beginScanRun(rootPath);
  const files = await discoverFiles(rootPath, config);
  const seen = new Set<string>();
  const records: ScanRecord[] = [];
  const summary: IncrementalSummary = {
    added: 0,
    updated: 0,
    unchanged: 0,
    skipped: 0,
    missing: 0,
    restored: 0,
    errors: [],
  };

  onProgress?.({
    phase: 'discovering',
    done: 0,
    total: files.length,
    message: `Looking for artwork in ${rootPath}…`,
  });

  let cursor = 0;
  let done = 0;

  async function worker(): Promise<void> {
    while (true) {
      if (signal?.aborted) throw new ScanCancelledError();
      const position = cursor;
      cursor += 1;
      if (position >= files.length) return;
      const file = files[position];
      if (!file) return;
      seen.add(file.relativePath);

      try {
        const result = await classifyFile(
          file,
          existing.get(file.relativePath),
          rootPath,
          config,
          thumbsDir,
          legacyThumbs,
          fingerprint,
          fingerprintValue,
        );
        if (!result) {
          summary.skipped += 1;
        } else {
          records.push(result.record);
          summary[result.status] += 1;
        }
      } catch (error) {
        summary.errors.push(
          `${file.relativePath}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }

      done += 1;
      onProgress?.({
        phase: 'reading',
        done,
        total: files.length,
        currentFile: file.relativePath,
        message: `Reading artwork in ${rootPath}…`,
      });
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(INCREMENTAL_CONCURRENCY, Math.max(1, files.length)) },
      () => worker(),
    ),
  );

  const missing = store.reconcileMissing(rootPath, seen);
  summary.missing = missing.missing;
  summary.restored = missing.restored;

  const runSummary: ScanRunSummary = {
    status: 'complete',
    seen: files.length,
    added: summary.added,
    updated: summary.updated,
    unchanged: summary.unchanged,
    missing: summary.missing,
    errors: summary.errors.slice(0, 50),
  };
  store.finishScanRun(runId, runSummary);

  return { records, summary };
}

async function findLegacyThumbs(thumbsDir: string): Promise<Set<string>> {
  const hashes = new Set<string>();
  try {
    const entries = await fs.readdir(thumbsDir);
    for (const file of entries) {
      const match = /^([a-f0-9]{40})\.webp$/.exec(file);
      if (match?.[1]) hashes.add(match[1]);
    }
  } catch {
    // A missing or unreadable cache simply means nothing to migrate.
  }
  return hashes;
}

export async function scanLibraryIncremental(
  options: IncrementalScanOptions,
): Promise<IncrementalScanResult> {
  const { config, thumbsDir, store, onProgress } = options;
  const roots = Array.from(
    new Set(options.roots.map((root) => path.resolve(root))),
  );
  if (roots.length === 0) throw new Error('Choose at least one folder first.');
  await fs.mkdir(thumbsDir, { recursive: true });
  const legacyThumbs = await findLegacyThumbs(thumbsDir);

  const allRecords: ScanRecord[] = [];
  const summary: IncrementalSummary = {
    added: 0,
    updated: 0,
    unchanged: 0,
    skipped: 0,
    missing: 0,
    restored: 0,
    errors: [],
  };

  for (const rootPath of roots) {
    if (options.signal?.aborted) throw new ScanCancelledError();
    try {
      const result = await scanRoot(
        rootPath,
        config,
        thumbsDir,
        legacyThumbs,
        store,
        onProgress,
        options.signal,
      );
      allRecords.push(...result.records);
      summary.added += result.summary.added;
      summary.updated += result.summary.updated;
      summary.unchanged += result.summary.unchanged;
      summary.skipped += result.summary.skipped;
      summary.missing += result.summary.missing;
      summary.restored += result.summary.restored;
      summary.errors.push(...result.summary.errors);
    } catch (error) {
      if (error instanceof ScanCancelledError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      summary.errors.push(`${rootPath}: ${message}`);
      const existing = Array.from(store.getRootFiles(rootPath).values()).filter(
        (file) => !file.missing,
      );
      allRecords.push(...existing);
      summary.unchanged += existing.length;
    }
  }

  onProgress?.({
    phase: 'finishing',
    done: allRecords.length,
    total: allRecords.length,
    message: 'Tidying up…',
  });

  const artworks = allRecords.map((record) => record.artwork);
  applyDuplicates(artworks, config);
  const warnings = bulkCopyWarnings(artworks);
  if (summary.errors.length > 0) {
    warnings.push(
      `${summary.errors.length} file${summary.errors.length === 1 ? '' : 's'} could not be read during the scan.`,
    );
  }

  const byRoot = new Map<string, ScanRecord[]>();
  for (const record of allRecords) {
    const group = byRoot.get(record.artwork.rootPath);
    if (group) group.push(record);
    else byRoot.set(record.artwork.rootPath, [record]);
  }
  for (const [rootPath, records] of byRoot) {
    store.upsertScanBatch(rootPath, records);
  }
  store.setRootWarnings(roots[0] as string, warnings);

  artworks.sort((a, b) => {
    const rootOrder = a.rootPath.localeCompare(b.rootPath);
    return rootOrder || a.relativePath.localeCompare(b.relativePath);
  });

  const index: LibraryIndex = {
    rootPath: roots[0] as string,
    rootPaths: roots,
    scannedAt: new Date().toISOString(),
    artworks,
    warnings,
  };

  onProgress?.({
    phase: 'done',
    done: artworks.length,
    total: artworks.length,
    message: `${artworks.length} pieces indexed`,
  });

  return { index, summary };
}
