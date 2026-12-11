import { createHash } from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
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

function sha1File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha1');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function differenceHash(filePath: string): Promise<string | null> {
  try {
    const buffer = await sharp(filePath)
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

async function ensureThumbnail(
  filePath: string,
  thumbsDir: string,
  contentHash: string,
): Promise<void> {
  const target = path.join(thumbsDir, `${contentHash}.webp`);
  try {
    await fs.access(target);
    return;
  } catch {
    // Generate below.
  }
  await sharp(filePath, { failOn: 'none' })
    .rotate()
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82, effort: 4 })
    .toFile(target);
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

async function collectFiles(rootPath: string, config: AppConfig): Promise<string[]> {
  const excludeMatchers = config.library.exclude.map((pattern) =>
    picomatch(pattern, { dot: true }),
  );
  const files: string[] = [];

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
      if (!SUPPORTED_EXTENSIONS.has(ext)) continue;
      files.push(fullPath);
    }
  }

  await walk(rootPath);
  return files;
}

async function buildArtwork(
  rootPath: string,
  filePath: string,
  config: AppConfig,
  thumbsDir: string,
): Promise<Artwork | null> {
  const relativePath = normalizeRelative(path.relative(rootPath, filePath));
  const fileName = path.basename(filePath);
  const ext = path.extname(fileName).toLowerCase();
  const stat = await fs.stat(filePath);

  if (stat.size > config.library.maxFileMB * 1024 * 1024) return null;

  let meta;
  try {
    meta = await sharp(filePath, { failOn: 'none' }).metadata();
  } catch {
    return null;
  }
  if (!meta.width || !meta.height) return null;

  const orientation = meta.orientation ?? 1;
  const swapped = orientation >= 5 && orientation <= 8;
  const width = swapped ? meta.height : meta.width;
  const height = swapped ? meta.width : meta.height;
  if (Math.max(width, height) < config.library.minLongEdge) return null;

  const contentHash = await sha1File(filePath);
  const perceptualHash = await differenceHash(filePath);
  const birthtime = toDayString(stat.birthtime);
  const mtime = toDayString(stat.mtime);

  const candidates: DateCandidate[] = [];
  let make: string | null = null;
  let model: string | null = null;
  let software: string | null = null;

  try {
    const exif = await exifr.parse(filePath, {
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
  const resolved = resolveDate({
    candidates,
    birthtime,
    mtime,
    minConfidence: config.dating.minConfidence,
    priority: config.dating.priority,
  });

  const isScreenshot = SCREENSHOT_PATTERN.test(fileName);
  const screenshotExcluded =
    isScreenshot &&
    (config.library.screenshots === 'exclude' || config.library.screenshots === 'auto');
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

  await ensureThumbnail(filePath, thumbsDir, contentHash);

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
  };
}

function applyDuplicates(artworks: Artwork[], config: AppConfig): void {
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
  let done = 0;

  for (const file of files) {
    const relative = normalizeRelative(path.relative(rootPath, file));
    onProgress?.({
      phase: 'reading',
      done,
      total: files.length,
      currentFile: relative,
      message: 'Reading artwork…',
    });

    try {
      const artwork = await buildArtwork(rootPath, file, config, thumbsDir);
      if (artwork) artworks.push(artwork);
    } catch (error) {
      console.warn(`[scanner] skipped ${relative}:`, error);
    }

    done += 1;
  }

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
  };

  onProgress?.({
    phase: 'done',
    done,
    total: files.length,
    message: `${artworks.length} pieces indexed`,
  });

  return index;
}
