import { createHash } from 'node:crypto';
import { promises as fs, type Stats } from 'node:fs';
import path from 'node:path';
import exifr from 'exifr';
import picomatch from 'picomatch';
import sharp from 'sharp';
import {
  detectCapture,
  extractFilenameDate,
  extractFolderDate,
  parseDateValue,
  resolveDate,
  toDayString,
  type Artwork,
  type DateCandidate,
  type DateSource,
  type LibraryIndex,
} from '@artwrapped/core';
import {
  sketchbookPolicyForRoot,
  type AppConfig,
} from '@artwrapped/config';

const SUPPORTED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.gif',
  '.tif',
  '.tiff',
  '.bmp',
]);

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  'thumbs',
  '$recycle.bin',
  'system volume information',
]);

const SCREENSHOT_PATTERN = /screenshot|screen shot|snip|screen capture/i;
const SCAN_CONCURRENCY = 6;

export const SCAN_METADATA_VERSION = 2;

export interface DiscoveredFile {
  filePath: string;
  relativePath: string;
  stat: Stats;
}

export function isScreenLikeScreenshot(width: number, height: number): boolean {
  const aspect = height > 0 ? width / height : 1;
  return (
    Math.max(width, height) >= 1200 &&
    (aspect >= 1.5 || aspect <= 0.7)
  );
}

export type ScanPhase = 'discovering' | 'reading' | 'finishing' | 'done';

export interface ScanProgress {
  phase: ScanPhase;
  done: number;
  total: number;
  currentFile?: string;
  message?: string;
}

export interface ScanOptions {
  rootPath: string;
  config: AppConfig;
  thumbsDir: string;
  onProgress?: (progress: ScanProgress) => void;
}

function normalizeRelative(value: string): string {
  return value.replace(/\\/g, '/');
}

function sha1Buffer(buffer: Buffer): string {
  return createHash('sha1').update(buffer).digest('hex');
}

export function contentHashFor(buffer: Buffer): string {
  return sha1Buffer(buffer);
}

async function differenceHash(source: Buffer): Promise<string | null> {
  try {
    const buffer = await sharp(source)
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize(9, 8, { fit: 'fill' })
      .grayscale()
      .raw()
      .toBuffer();
    let bits = '';
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        const left = buffer[y * 9 + x] ?? 0;
        const right = buffer[y * 9 + x + 1] ?? 0;
        bits += left > right ? '1' : '0';
      }
    }
    return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
  } catch {
    return null;
  }
}

const THUMBNAIL_LONG_EDGE = 480;
const thumbnailJobs = new Map<string, Promise<void>>();

export async function ensureThumbnail(
  source: Buffer | null,
  thumbsDir: string,
  contentHash: string,
): Promise<boolean> {
  const existingJob = thumbnailJobs.get(contentHash);
  if (existingJob) {
    await existingJob;
    return true;
  }

  let migrated = false;
  const job = (async () => {
    const target = path.join(thumbsDir, `${contentHash}-thumb.webp`);
    try {
      await fs.access(target);
      return;
    } catch {
      // Generate below.
    }

    const legacy = path.join(thumbsDir, `${contentHash}.webp`);
    const preview = path.join(thumbsDir, `${contentHash}-preview.webp`);
    let input: Buffer | null = source;
    let hasLegacy = false;
    try {
      input = await fs.readFile(legacy);
      hasLegacy = true;
    } catch {
      // No legacy image; use the source.
    }
    if (!input) return;

    await sharp(input, { failOn: 'none' })
      .rotate()
      .resize(THUMBNAIL_LONG_EDGE, THUMBNAIL_LONG_EDGE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80, effort: 4 })
      .toFile(target);

    if (hasLegacy) {
      let previewExists = false;
      try {
        await fs.access(preview);
        previewExists = true;
      } catch {
        // Move the old 1600 px image into the preview slot.
      }
      if (previewExists) await fs.rm(legacy, { force: true });
      else await fs.rename(legacy, preview);
      migrated = true;
    }
  })();

  thumbnailJobs.set(contentHash, job);
  try {
    await job;
  } finally {
    thumbnailJobs.delete(contentHash);
  }
  return migrated;
}

function pushCandidate(
  candidates: DateCandidate[],
  candidate: DateCandidate | null,
): void {
  if (!candidate) return;
  const duplicate = candidates.some(
    (existing) =>
      existing.date === candidate.date &&
      existing.source === candidate.source &&
      existing.precision === candidate.precision,
  );
  if (!duplicate) candidates.push(candidate);
}

function exifCandidate(
  value: unknown,
  source: DateSource,
  confidence: number,
  detail: string,
): DateCandidate | null {
  const parsed = parseDateValue(value);
  if (!parsed) return null;
  return {
    date: parsed.date,
    source,
    confidence,
    precision: parsed.precision,
    detail,
  };
}

interface WalkedFile {
  filePath: string;
  relativePath: string;
}

async function walkFiles(rootPath: string, config: AppConfig): Promise<WalkedFile[]> {
  const excludeMatchers = config.library.exclude.map((pattern) =>
    picomatch(pattern, { dot: true }),
  );
  const includeMatchers = config.library.include.length
    ? config.library.include.map((pattern) => picomatch(pattern, { dot: true }))
    : null;
  const files: WalkedFile[] = [];

  function includedByConfig(relative: string, ext: string): boolean {
    if (!includeMatchers) return SUPPORTED_EXTENSIONS.has(ext);
    return includeMatchers.some((match) => match(relative) || match(`/${relative}`));
  }

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const name = entry.name;
      if (!config.library.includeHidden && name.startsWith('.')) continue;
      const fullPath = path.join(dir, name);
      const relative = normalizeRelative(path.relative(rootPath, fullPath));

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(name.toLowerCase())) continue;
        if (excludeMatchers.some((match) => match(relative) || match(`/${relative}`))) {
          continue;
        }
        if (config.library.recursive) await walk(fullPath);
        continue;
      }

      if (entry.isSymbolicLink() && !config.library.followSymlinks) continue;
      if (!entry.isFile()) continue;
      if (excludeMatchers.some((match) => match(relative) || match(`/${relative}`))) {
        continue;
      }
      const ext = path.extname(name).toLowerCase();
      if (!includedByConfig(relative, ext)) continue;
      files.push({ filePath: fullPath, relativePath: relative });
    }
  }

  await walk(rootPath);
  return files;
}

async function collectFiles(rootPath: string, config: AppConfig): Promise<string[]> {
  return (await walkFiles(rootPath, config)).map((file) => file.filePath);
}

export async function discoverFiles(
  rootPath: string,
  config: AppConfig,
  concurrency = 8,
): Promise<DiscoveredFile[]> {
  const walked = await walkFiles(rootPath, config);
  const discovered: DiscoveredFile[] = [];
  let cursor = 0;

  async function worker(): Promise<void> {
    while (true) {
      const position = cursor;
      cursor += 1;
      if (position >= walked.length) return;
      const file = walked[position];
      if (!file) return;
      try {
        const stat = await fs.stat(file.filePath);
        discovered.push({ ...file, stat });
      } catch {
        // A file may disappear between discovery and stat. Skip it.
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(concurrency, Math.max(1, walked.length)) },
      () => worker(),
    ),
  );

  return discovered;
}

export async function buildArtwork(
  rootPath: string,
  filePath: string,
  config: AppConfig,
  thumbsDir: string,
  stat: Stats,
  fileBuffer: Buffer,
): Promise<Artwork | null> {
  const relativePath = normalizeRelative(path.relative(rootPath, filePath));
  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).toLowerCase();

  if (stat.size > config.library.maxFileMB * 1024 * 1024) return null;

  let meta;
  try {
    meta = await sharp(fileBuffer, { failOn: 'none' }).metadata();
  } catch {
    return null;
  }
  if (!meta.width || !meta.height) return null;

  const orientation = meta.orientation ?? 1;
  const swapped = orientation >= 5 && orientation <= 8;
  const width = swapped ? meta.height : meta.width;
  const height = swapped ? meta.width : meta.height;
  if (Math.max(width, height) < config.library.minLongEdge) return null;

  const contentHash = sha1Buffer(fileBuffer);
  const perceptualHash = await differenceHash(fileBuffer);
  const birthtime = toDayString(stat.birthtime);
  const mtime = toDayString(stat.mtime);

  const candidates: DateCandidate[] = [];
  let make: string | null = null;
  let model: string | null = null;
  let software: string | null = null;

  try {
    const exif = await exifr.parse(fileBuffer, {
      reviveValues: false,
      translateValues: false,
      tiff: true,
      exif: true,
      xmp: true,
      iptc: true,
      gps: false,
      interop: false,
      makerNote: false,
      userComment: false,
      icc: false,
      jfif: false,
      ihdr: false,
    });
    if (exif) {
      make = typeof exif.Make === 'string' ? exif.Make : null;
      model = typeof exif.Model === 'string' ? exif.Model : null;
      software = typeof exif.Software === 'string' ? exif.Software : null;

      pushCandidate(
        candidates,
        exifCandidate(
          exif.DateTimeOriginal,
          'exif',
          0.95,
          'EXIF DateTimeOriginal',
        ),
      );
      pushCandidate(
        candidates,
        exifCandidate(exif.CreateDate, 'exif', 0.9, 'EXIF CreateDate'),
      );
      pushCandidate(
        candidates,
        exifCandidate(exif.DateCreated, 'xmp', 0.9, 'XMP DateCreated'),
      );
      pushCandidate(
        candidates,
        exifCandidate(exif.DateTimeDigitized, 'exif', 0.85, 'EXIF DateTimeDigitized'),
      );
    }
  } catch {
    // Metadata is optional; filesystem dates and names still work.
  }

  const detection = detectCapture({
    make,
    model,
    software,
    relativePath,
    folderHints: config.photos.folderHints,
  });

  pushCandidate(candidates, extractFilenameDate(fileName));
  pushCandidate(candidates, extractFolderDate(relativePath));

  pushCandidate(candidates, {
    date: birthtime,
    source: 'birthtime',
    confidence: 0.6,
    precision: 'day',
    detail: 'File creation time',
  });
  pushCandidate(candidates, {
    date: mtime,
    source: 'mtime',
    confidence: 0.35,
    precision: 'day',
    detail: 'File modified time',
  });

  const policy = sketchbookPolicyForRoot(config, rootPath);
  if (detection.isCapture) {
    for (const candidate of candidates) {
      if (candidate.source !== 'exif' && candidate.source !== 'xmp') continue;
      if (policy === 'include') {
        // "Include, normal dating": capture time is only a weak fallback, so
        // folder/filename dates take precedence for photographed work.
        candidate.confidence = Math.min(candidate.confidence, 0.58);
      } else if (policy === 'capture-date') {
        candidate.confidence = Math.max(candidate.confidence, 0.98);
      }
    }
  }

  const resolved = resolveDate({
    candidates,
    birthtime,
    mtime,
    minConfidence: config.dating.minConfidence,
    priority: config.dating.priority,
  });

  const isScreenshot = SCREENSHOT_PATTERN.test(fileName);
  const screenLike = isScreenLikeScreenshot(width, height);
  const screenshotExcluded =
    isScreenshot &&
    (config.library.screenshots === 'exclude' ||
      (config.library.screenshots === 'auto' && screenLike));
  const captureExcluded = detection.isCapture && policy === 'exclude';

  let excluded = false;
  let exclusionReason: string | null = null;
  if (captureExcluded) {
    excluded = true;
    exclusionReason = 'Sketchbook photo policy: excluded';
  } else if (screenshotExcluded) {
    excluded = true;
    exclusionReason = 'Screenshot excluded by settings';
  }

  await ensureThumbnail(fileBuffer, thumbsDir, contentHash);

  const id = createHash('sha1')
    .update(`${relativePath}|${contentHash}|${stat.mtimeMs}`)
    .digest('hex');

  const dateKind = !resolved.date
    ? 'unknown'
    : detection.isScanner
      ? 'scanned'
      : detection.isCapture
        ? 'captured'
        : 'made';

  return {
    id,
    rootPath,
    path: filePath,
    relativePath,
    fileName,
    ext,
    format: ext.replace(/^\./, ''),
    bytes: stat.size,
    width,
    height,
    contentHash,
    perceptualHash,
    date: resolved.date,
    dateSource: resolved.source,
    dateConfidence: resolved.confidence,
    datePrecision: resolved.precision,
    dateKind,
    candidates,
    birthtime,
    mtime,
    isScreenshot,
    isCapture: detection.isCapture,
    camera: detection.camera,
    excluded,
    exclusionReason,
    duplicateOf: null,
    hidden: false,
    favorite: false,
  };
}

export function bulkCopyWarnings(artworks: Artwork[]): string[] {
  const included = artworks.filter((artwork) => !artwork.excluded);
  if (included.length === 0) return [];
  const counts = new Map<string, number>();
  for (const artwork of included) {
    if (!artwork.birthtime) continue;
    counts.set(artwork.birthtime, (counts.get(artwork.birthtime) ?? 0) + 1);
  }
  const threshold = Math.max(5, Math.ceil(included.length * 0.1));
  return Array.from(counts.entries())
    .filter(([, count]) => count >= threshold)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(
      ([date, count]) =>
        `${count} pieces share the creation date ${date}. This often means they were copied together; check those dates before sharing.`,
    );
}

export function applyDuplicates(artworks: Artwork[], config: AppConfig): void {
  for (const artwork of artworks) {
    if (
      artwork.duplicateOf ||
      artwork.exclusionReason?.startsWith('Duplicate of ')
    ) {
      artwork.duplicateOf = null;
      artwork.excluded = false;
      artwork.exclusionReason = null;
    }
  }

  if (config.library.duplicates === 'all') return;
  const groups = new Map<string, Artwork[]>();
  for (const artwork of artworks) {
    const group = groups.get(artwork.contentHash);
    if (group) group.push(artwork);
    else groups.set(artwork.contentHash, [artwork]);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sorted = group.slice().sort((a, b) => {
      if (config.library.duplicates === 'first') {
        return a.relativePath.localeCompare(b.relativePath);
      }
      if (b.bytes !== a.bytes) return b.bytes - a.bytes;
      if (b.dateConfidence !== a.dateConfidence) {
        return b.dateConfidence - a.dateConfidence;
      }
      return a.relativePath.localeCompare(b.relativePath);
    });
    const keeper = sorted[0];
    if (!keeper) continue;
    for (const duplicate of sorted.slice(1)) {
      if (duplicate.excluded) continue;
      duplicate.excluded = true;
      duplicate.exclusionReason = `Duplicate of ${keeper.relativePath}`;
      duplicate.duplicateOf = keeper.id;
    }
  }
}

export async function scanLibrary(options: ScanOptions): Promise<LibraryIndex> {
  const { rootPath, config, thumbsDir, onProgress } = options;
  await fs.access(rootPath);
  await fs.mkdir(thumbsDir, { recursive: true });

  onProgress?.({
    phase: 'discovering',
    done: 0,
    total: 0,
    message: 'Looking for artwork…',
  });

  const files = await collectFiles(rootPath, config);
  const artworks: Artwork[] = [];
  let cursor = 0;
  let done = 0;

  async function worker(): Promise<void> {
    while (true) {
      const position = cursor;
      cursor += 1;
      if (position >= files.length) return;
      const file = files[position];
      if (!file) return;
      const relative = normalizeRelative(path.relative(rootPath, file));

      onProgress?.({
        phase: 'reading',
        done,
        total: files.length,
        currentFile: relative,
        message: 'Reading artwork…',
      });

      try {
        const stat = await fs.stat(file);
        if (stat.size <= config.library.maxFileMB * 1024 * 1024) {
          const fileBuffer = await fs.readFile(file);
          const artwork = await buildArtwork(
            rootPath,
            file,
            config,
            thumbsDir,
            stat,
            fileBuffer,
          );
          if (artwork) artworks.push(artwork);
        }
      } catch (error) {
        console.warn(`[scanner] skipped ${relative}:`, error);
      }

      done += 1;
      onProgress?.({
        phase: 'reading',
        done,
        total: files.length,
        currentFile: relative,
        message: 'Reading artwork…',
      });
    }
  }

  const workers = Array.from(
    { length: Math.min(SCAN_CONCURRENCY, Math.max(1, files.length)) },
    () => worker(),
  );
  await Promise.all(workers);

  onProgress?.({
    phase: 'finishing',
    done,
    total: files.length,
    message: 'Tidying up…',
  });

  applyDuplicates(artworks, config);
  artworks.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  const index: LibraryIndex = {
    rootPath,
    scannedAt: new Date().toISOString(),
    artworks,
    warnings: bulkCopyWarnings(artworks),
  };

  onProgress?.({
    phase: 'done',
    done,
    total: files.length,
    message: `${artworks.length} pieces indexed`,
  });

  return index;
}

export {
  scanLibraryIncremental,
  ScanCancelledError,
  type IncrementalScanOptions,
  type IncrementalScanResult,
  type IncrementalSummary,
} from './incremental';
