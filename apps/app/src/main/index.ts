import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  session,
  shell,
  utilityProcess,
} from 'electron';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import {
  createOverridesFile,
  createProfile,
  configScanImpact,
  defaultConfig,
  mergeConfig,
  parseConfig,
  parseProfile,
  profileSummary,
  serializeConfig,
  CONFIG_SCHEMA_URL,
  type AppConfig,
} from '@artwrapped/config';
import type { Artwork, LibraryIndex } from '@artwrapped/core';
import {
  applyArtworkOverride,
  buildShow,
  getAvailableYears,
  isValidDayString,
  summarizeLibrary,
  type ArtworkOverride,
  type BulkCopyGroup,
  type DateKind,
  type DatePrecision,
  type LibraryFilter,
  type LibraryPage,
  type LibraryQuery,
  type LibrarySnapshot,
  type ReviewFilter,
  type ReviewQuery,
  type Show,
} from '@artwrapped/core';
import type {
  Bootstrap,
  OverrideUpdate,
  ProfileExportMode,
  ProfileImportResult,
  ScanProgress,
  ScanRequest,
} from '../shared/ipc';
import type {
  NetworkActivityEntry,
  NetworkOnboardingChoice,
  NetworkStatus,
  UpdateInfo,
} from '../shared/network';
import { NetworkService } from './network';
import {
  scanLibrary,
  scanLibraryIncremental,
  ScanCancelledError,
} from '@artwrapped/scanner';
import { openLibraryStore, type LibraryStore } from '@artwrapped/store';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'artwrapped',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

let config: AppConfig = defaultConfig;
let libraryIndex: LibraryIndex | null = null;
let rawLibraryIndex: LibraryIndex | null = null;
let overrides: Record<string, ArtworkOverride> = {};
let dataDir = '';
let thumbsDir = '';
let scanning = false;
let libraryStore: LibraryStore | null = null;
let activeScan: { cancel: () => void } | null = null;
let libraryRevision = 0;
let artworkById = new Map<string, Artwork>();
let network: NetworkService | null = null;

function configPath(): string {
  return path.join(dataDir, 'config.json');
}

function indexPath(): string {
  return path.join(dataDir, 'index.json');
}

function overridesPath(): string {
  return path.join(dataDir, 'overrides.json');
}

function storePath(): string {
  return path.join(dataDir, 'library.sqlite');
}

function normalizeRoot(value: string): string {
  return value.replace(/\\/g, '/');
}

function overrideKey(rootPath: string, relativePath: string): string {
  return `${normalizeRoot(rootPath)}|${relativePath}`;
}

function sanitizeOverride(input: unknown): ArtworkOverride | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Partial<ArtworkOverride>;
  const date =
    typeof value.date === 'string' && isValidDayString(value.date) ? value.date : null;
  const precision: DatePrecision =
    value.precision === 'month' || value.precision === 'year' ? value.precision : 'day';
  const dateKind: DateKind =
    value.dateKind === 'captured' || value.dateKind === 'scanned'
      ? value.dateKind
      : 'made';
  return {
    date,
    precision: date ? precision : 'unknown',
    dateKind,
    hidden: Boolean(value.hidden),
    favorite: Boolean(value.favorite),
    note: typeof value.note === 'string' ? value.note.slice(0, 500) : undefined,
    updatedAt: new Date().toISOString(),
  };
}

function applyOverrides(raw: LibraryIndex): LibraryIndex {
  const rootPaths = raw.rootPaths ?? [raw.rootPath];
  const warnings = [...(raw.warnings ?? [])];
  const present = new Set(
    raw.artworks.map(
      (artwork) => `${normalizeRoot(artwork.rootPath)}|${artwork.relativePath}`,
    ),
  );
  const missing = Object.keys(overrides).filter((key) => {
    const separator = key.indexOf('|');
    if (separator <= 0) return false;
    const overrideRoot = key.slice(0, separator);
    if (!rootPaths.some((root) => normalizeRoot(root) === overrideRoot)) {
      return false;
    }
    return !present.has(key);
  }).length;
  if (missing > 0) {
    warnings.push(
      `${missing} saved date override${missing === 1 ? '' : 's'} refer to files no longer in this library.`,
    );
  }

  return {
    ...raw,
    warnings,
    artworks: raw.artworks.map((artwork) => {
      const saved =
        overrides[overrideKey(artwork.rootPath, artwork.relativePath)];
      return saved ? applyArtworkOverride(artwork, saved) : artwork;
    }),
  };
}

function setLibraryIndex(raw: LibraryIndex | null): void {
  rawLibraryIndex = raw;
  libraryIndex = raw ? applyOverrides(raw) : null;
  artworkById = new Map(
    (libraryIndex?.artworks ?? []).map((artwork) => [artwork.id, artwork]),
  );
}

function fallbackSnapshot(): LibrarySnapshot | null {
  if (!libraryIndex) return null;
  const artworks = libraryIndex.artworks;
  const included = artworks.filter((artwork) => !artwork.excluded);
  const attention = included.filter(
    (artwork) =>
      !artwork.date ||
      artwork.dateConfidence < 0.7 ||
      artwork.dateSource === 'birthtime' ||
      artwork.dateSource === 'mtime',
  );
  const counts = {
    included: included.filter((artwork) => !artwork.hidden).length,
    undated: included.filter((artwork) => !artwork.hidden && !artwork.date).length,
    captures: included.filter((artwork) => !artwork.hidden && artwork.isCapture).length,
    hidden: included.filter((artwork) => artwork.hidden).length,
    favorites: included.filter((artwork) => artwork.favorite).length,
    excluded: artworks.length - included.length,
    all: artworks.length,
  } satisfies LibrarySnapshot['counts'];
  const reviewCounts = {
    attention: attention.length,
    undated: included.filter((artwork) => !artwork.date).length,
    captured: included.filter((artwork) => artwork.isCapture).length,
    hidden: included.filter((artwork) => artwork.hidden).length,
    favorites: included.filter((artwork) => artwork.favorite).length,
    all: included.length,
  } satisfies LibrarySnapshot['reviewCounts'];

  return {
    revision: libraryRevision,
    rootPaths: libraryIndex.rootPaths ?? [libraryIndex.rootPath],
    scannedAt: libraryIndex.scannedAt,
    summary: summarizeLibrary(artworks),
    years: getAvailableYears(artworks),
    counts,
    reviewCounts,
    warnings: libraryIndex.warnings ?? [],
  };
}

function currentSnapshot(): LibrarySnapshot | null {
  if (libraryStore) {
    const snapshot = libraryStore.getSnapshot(libraryRevision);
    return snapshot.rootPaths.length > 0 ? snapshot : null;
  }
  return fallbackSnapshot();
}

function networkStatus(): NetworkStatus {
  return (
    network?.status() ?? {
      onboardingComplete: false,
      checkForUpdates: config.network.checkForUpdates,
      offlineMode: config.network.offlineMode,
      updateChannel: config.network.updateChannel,
      lastUpdateCheckAt: null,
      activityCount: 0,
    }
  );
}

function broadcastUpdate(update: UpdateInfo): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send('network:update-available', update);
    }
  }
}

function registerRendererNetworkGuard(): void {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    if (typeof details.webContentsId !== 'number') {
      callback({});
      return;
    }
    try {
      const url = new URL(details.url);
      if (
        url.protocol === 'file:' ||
        url.protocol === 'artwrapped:' ||
        url.protocol === 'data:' ||
        url.protocol === 'blob:' ||
        url.protocol === 'devtools:'
      ) {
        callback({});
        return;
      }
      if (
        process.env.ELECTRON_RENDERER_URL &&
        (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
      ) {
        callback({});
        return;
      }
    } catch {
      // Malformed renderer URLs are blocked below.
    }
    callback({ cancel: true });
  });
}

function showForYear(year: number | 'latest'): Show | null {
  if (!config || !libraryIndex) return null;
  const eligible = config.show.includeCaptured
    ? libraryIndex.artworks
    : libraryIndex.artworks.filter((artwork) => !artwork.isCapture);

  return buildShow(eligible, {
    year,
    chapters: config.show.chapters,
    maxPieces: config.show.maxPieces,
    sampling: config.show.sampling,
    seed:
      config.show.seed === 'auto'
        ? `${year}-${libraryIndex.scannedAt}`
        : config.show.seed,
    includeUndated: config.show.includeUndated,
    stats: config.scenes.stats,
    compare: config.scenes.compare,
    scenes: {
      intro: config.scenes.intro,
      chapter: config.scenes.chapter,
      outro: config.scenes.outro,
    },
    copy: {
      artistName: config.copy.artistName,
      showTitle: config.copy.showTitle,
      intro: config.copy.intro,
      outro: config.copy.outro,
    },
  });
}

async function persistOverrides(): Promise<void> {
  await writeAtomic(
    overridesPath(),
    JSON.stringify({ version: 1, entries: overrides }, null, 2),
  );
}

async function saveOverrideEntries(updates: OverrideUpdate[]): Promise<LibraryIndex | null> {
  if (!rawLibraryIndex) return null;
  for (const update of updates) {
    if (typeof update.artworkId !== 'string' || !update.artworkId) continue;
    const artwork = rawLibraryIndex.artworks.find(
      (entry) => entry.id === update.artworkId,
    );
    if (!artwork) continue;
    const key = overrideKey(artwork.rootPath, artwork.relativePath);
    const next = sanitizeOverride(update.override);
    if (next) overrides[key] = next;
    else delete overrides[key];
  }
  await persistOverrides();
  try {
    libraryStore?.syncOverrides(overrides);
  } catch (error) {
    console.warn('[store] could not mirror overrides:', error);
  }
  libraryIndex = applyOverrides(rawLibraryIndex);
  artworkById = new Map(
    (libraryIndex?.artworks ?? []).map((artwork) => [artwork.id, artwork]),
  );
  libraryRevision += 1;
  return libraryIndex;
}

async function writeAtomic(filePath: string, data: string): Promise<void> {
  const temporary = `${filePath}.tmp`;
  await fs.writeFile(temporary, data, 'utf8');
  await fs.rename(temporary, filePath);
}

async function archiveLegacyIndex(): Promise<void> {
  try {
    await fs.copyFile(indexPath(), path.join(dataDir, 'index.v0.2.json'));
    await fs.rm(indexPath(), { force: true });
  } catch (error) {
    console.warn('[store] could not archive legacy index:', error);
  }
}

async function archiveBrokenStore(): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const suffix of ['', '-wal', '-shm']) {
    const source = `${storePath()}${suffix}`;
    const target = path.join(dataDir, `library.corrupt-${stamp}.sqlite${suffix}`);
    try {
      await fs.rename(source, target);
    } catch {
      // The file may not exist, or the failed connection may still hold it.
    }
  }
}

async function loadState(): Promise<void> {
  dataDir = process.env.ARTWRAPPED_DATA_DIR
    ? path.resolve(process.env.ARTWRAPPED_DATA_DIR)
    : app.getPath('userData');
  thumbsDir = path.join(dataDir, 'thumbs');
  await fs.mkdir(thumbsDir, { recursive: true });

  try {
    libraryStore = openLibraryStore(storePath());
  } catch (error) {
    console.error('[store] could not open library database:', error);
    await archiveBrokenStore();
    try {
      libraryStore = openLibraryStore(storePath());
      console.warn('[store] recreated the library database after a failed open');
    } catch (retryError) {
      console.error('[store] could not recreate library database:', retryError);
      libraryStore = null;
    }
  }

  try {
    const raw = await fs.readFile(configPath(), 'utf8');
    config = parseConfig(JSON.parse(raw));
  } catch (error) {
    console.warn('[config] using defaults:', error);
    config = defaultConfig;
    await writeAtomic(configPath(), serializeConfig(config));
  }

  try {
    const raw = await fs.readFile(overridesPath(), 'utf8');
    const parsed = JSON.parse(raw) as { entries?: Record<string, ArtworkOverride> };
    overrides = parsed?.entries && typeof parsed.entries === 'object' ? parsed.entries : {};
  } catch {
    overrides = {};
  }

  try {
    libraryStore?.syncOverrides(overrides);
  } catch (error) {
    console.warn('[store] could not mirror overrides:', error);
  }

  try {
    const stored = libraryStore?.loadLibraryIndex() ?? null;
    if (stored) {
      setLibraryIndex(stored);
      libraryRevision = 1;
      try {
        await fs.access(indexPath());
        await archiveLegacyIndex();
      } catch {
        // No legacy JSON left to archive.
      }
      return;
    }

    const raw = await fs.readFile(indexPath(), 'utf8');
    const parsed = JSON.parse(raw) as LibraryIndex;
    if (parsed && typeof parsed.rootPath === 'string' && Array.isArray(parsed.artworks)) {
      if (libraryStore) {
        const imported = libraryStore.importLibraryIndex(parsed);
        setLibraryIndex(imported);
        libraryRevision = 1;
        await archiveLegacyIndex();
      } else {
        setLibraryIndex(parsed);
        libraryRevision = 1;
      }
    }
  } catch {
    setLibraryIndex(null);
    libraryRevision = 0;
  }
}

async function persistConfig(): Promise<void> {
  await writeAtomic(configPath(), serializeConfig(config));
}

async function loadDemoRoot(): Promise<void> {
  const demoRoot = process.env.ARTWRAPPED_DEMO_ROOT;
  if (!demoRoot) return;
  const resolved = path.resolve(demoRoot);
  config = parseConfig(
    mergeConfig(config, {
      library: { roots: [{ path: resolved }] },
    }),
  );
  await persistConfig();
  if (rawLibraryIndex?.rootPath === resolved) return;
  const nextRaw = await runLibraryScan([resolved]);
  setLibraryIndex(nextRaw);
  libraryRevision += 1;
  await persistIndex(nextRaw);
}

async function persistIndex(index: LibraryIndex | null): Promise<void> {
  if (!index) return;
  await writeAtomic(indexPath(), JSON.stringify(index));
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

const previewJobs = new Map<string, Promise<string>>();
const PREVIEW_CACHE_BYTES = 2 * 1024 * 1024 * 1024;
let lastPreviewTrim = 0;

async function trimPreviewCache(): Promise<void> {
  const now = Date.now();
  if (now - lastPreviewTrim < 10 * 60_000) return;
  lastPreviewTrim = now;

  try {
    const entries = await fs.readdir(thumbsDir);
    const previews: Array<{ file: string; size: number; mtimeMs: number }> = [];
    let total = 0;
    for (const file of entries) {
      if (!file.endsWith('-preview.webp')) continue;
      const stat = await fs.stat(path.join(thumbsDir, file));
      previews.push({ file, size: stat.size, mtimeMs: stat.mtimeMs });
      total += stat.size;
    }
    if (total <= PREVIEW_CACHE_BYTES) return;
    previews.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const entry of previews) {
      if (total <= PREVIEW_CACHE_BYTES) break;
      await fs.rm(path.join(thumbsDir, entry.file), { force: true });
      total -= entry.size;
    }
  } catch (error) {
    console.warn('[thumbs] preview cache trim failed:', error);
  }
}

async function cleanupOrphanThumbs(activeHashes: Set<string>): Promise<void> {
  try {
    const entries = await fs.readdir(thumbsDir);
    for (const file of entries) {
      const match = /^([a-f0-9]{40})(?:-(?:thumb|preview))?\.webp$/.exec(file);
      if (!match) continue;
      const hash = match[1];
      if (hash && !activeHashes.has(hash)) {
        await fs.rm(path.join(thumbsDir, file), { force: true });
      }
    }
  } catch (error) {
    console.warn('[thumbs] orphan cleanup failed:', error);
  }
}

async function ensurePreview(artwork: Artwork): Promise<string> {
  const target = path.join(thumbsDir, `${artwork.contentHash}-preview.webp`);
  try {
    await fs.access(target);
    return target;
  } catch {
    // Generate below.
  }

  const existing = previewJobs.get(artwork.contentHash);
  if (existing) return existing;

  const job = sharp(artwork.path, { failOn: 'none' })
    .rotate()
    .resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 86, effort: 3 })
    .toFile(target)
    .then(() => {
      void trimPreviewCache();
      return target;
    })
    .finally(() => {
      previewJobs.delete(artwork.contentHash);
    });

  previewJobs.set(artwork.contentHash, job);
  return job;
}

function registerProtocol(): void {
  protocol.handle('artwrapped', async (request) => {
    const url = new URL(request.url);
    const id = decodeURIComponent(url.pathname.replace(/^\//, ''));
    const artwork =
      artworkById.get(id) ??
      libraryIndex?.artworks.find((entry) => entry.id === id);
    if (!artwork) return new Response('Not found', { status: 404 });

    let filePath: string;
    if (url.host === 'thumb') {
      const thumb = path.join(thumbsDir, `${artwork.contentHash}-thumb.webp`);
      const legacy = path.join(thumbsDir, `${artwork.contentHash}.webp`);
      try {
        await fs.access(thumb);
        filePath = thumb;
      } catch {
        filePath = legacy;
      }
    } else if (url.host === 'art') {
      if (!isInside(artwork.rootPath, artwork.path)) {
        return new Response('Forbidden', { status: 403 });
      }
      try {
        filePath = await ensurePreview(artwork);
      } catch (error) {
        console.warn('[thumbs] preview generation failed:', error);
        filePath = artwork.path;
      }
    } else {
      return new Response('Not found', { status: 404 });
    }

    try {
      await fs.access(filePath);
      if (url.host === 'art' && filePath.endsWith('-preview.webp')) {
        const now = new Date();
        void fs.utimes(filePath, now, now).catch(() => undefined);
      }
      return net.fetch(pathToFileURL(filePath).toString());
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

function sendProgress(sender: Electron.WebContents, progress: ScanProgress): void {
  sender.send('scan:progress', progress);
}

function runUtilityScan(
  roots: string[],
  onProgress?: (progress: ScanProgress) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const workerPath = path.join(__dirname, 'scan-worker.js');
    let settled = false;
    let cancelTimer: NodeJS.Timeout | null = null;

    let worker: Electron.UtilityProcess;
    try {
      worker = utilityProcess.fork(workerPath, [], {
        serviceName: 'ArtWrapped Scanner',
        env: process.env,
      });
    } catch (error) {
      reject(error);
      return;
    }

    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      if (cancelTimer) clearTimeout(cancelTimer);
      activeScan = null;
      if (error) reject(error);
      else resolve();
    };

    activeScan = {
      cancel: () => {
        worker.postMessage({ type: 'cancel' });
        cancelTimer = setTimeout(() => {
          if (!settled) {
            worker.kill();
            finish(new ScanCancelledError());
          }
        }, 2000);
      },
    };

    worker.on('message', (message) => {
      const data = message as {
        type?: string;
        progress?: ScanProgress;
        message?: string;
      };
      if (data.type === 'progress' && data.progress) {
        onProgress?.(data.progress);
      } else if (data.type === 'done') {
        finish();
      } else if (data.type === 'cancelled') {
        finish(new ScanCancelledError());
      } else if (data.type === 'error') {
        finish(new Error(data.message ?? 'Scan worker failed.'));
      }
    });

    worker.on('exit', (code) => {
      if (!settled) {
        finish(
          code === 0
            ? undefined
            : new Error(`Scan worker exited with code ${code ?? 'unknown'}.`),
        );
      }
    });

    worker.postMessage({
      type: 'start',
      roots,
      config,
      thumbsDir,
      dbPath: storePath(),
    });
  });
}

async function runLibraryScan(
  roots: string[],
  onProgress?: (progress: ScanProgress) => void,
): Promise<LibraryIndex> {
  if (!libraryStore) {
    return scanLibrary({
      rootPath: roots[0] as string,
      config,
      thumbsDir,
      onProgress,
    });
  }

  try {
    await runUtilityScan(roots, onProgress);
    const stored = libraryStore.loadLibraryIndex();
    if (!stored) throw new Error('The scan completed without a library index.');
    return stored;
  } catch (error) {
    if (error instanceof ScanCancelledError) throw error;
    if (app.isPackaged) throw error;
    console.warn('[scan] utility process failed; falling back to inline scan:', error);
  }

  const result = await scanLibraryIncremental({
    roots,
    config,
    thumbsDir,
    store: libraryStore,
    onProgress,
  });
  return result.index;
}

function registerIpc(): void {
  ipcMain.handle('app:bootstrap', (): Bootstrap => ({
    config,
    snapshot: currentSnapshot(),
    network: networkStatus(),
    appVersion: app.getVersion(),
    platform: process.platform,
    dataDir,
  }));

  ipcMain.handle('library:snapshot', (): LibrarySnapshot | null =>
    currentSnapshot(),
  );

  ipcMain.handle('library:query', (_event, query: LibraryQuery) => {
    if (!libraryStore) throw new Error('Library store is not available.');
    return libraryStore.queryLibrary(query);
  });

  ipcMain.handle('library:review', (_event, query: ReviewQuery) => {
    if (!libraryStore) throw new Error('Library store is not available.');
    return libraryStore.queryReview(query);
  });

  ipcMain.handle('library:artwork', (_event, id: string) => {
    if (!libraryStore) throw new Error('Library store is not available.');
    return libraryStore.getArtwork(id);
  });

  ipcMain.handle('library:bulk-groups', (): BulkCopyGroup[] => {
    if (!libraryStore) return [];
    return libraryStore.getBulkCopyGroups();
  });

  ipcMain.handle('show:build', (_event, year: number | 'latest') =>
    showForYear(year),
  );

  ipcMain.handle('library:choose', async (): Promise<string | null> => {
    const testFolder = !app.isPackaged ? process.env.ARTWRAPPED_TEST_FOLDER : undefined;
    if (testFolder) return path.resolve(testFolder);
    const result = await dialog.showOpenDialog({
      title: 'Choose a folder of artwork',
      defaultPath: config.library.roots[0]?.path,
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0] ?? null;
  });

  ipcMain.handle('library:add-root', async (): Promise<AppConfig | null> => {
    const testFolder = !app.isPackaged
      ? process.env.ARTWRAPPED_TEST_ADD_FOLDER
      : undefined;
    let folder: string | undefined;
    if (testFolder) {
      folder = path.resolve(testFolder);
    } else {
      const result = await dialog.showOpenDialog({
        title: 'Add a folder of artwork',
        defaultPath: config.library.roots[0]?.path,
        properties: ['openDirectory'],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      folder = result.filePaths[0];
    }
    if (!folder) return null;
    const folderKey = path.resolve(folder).replace(/\\/g, '/');
    const exists = config.library.roots.some((root) => {
      const rootKey = path.resolve(root.path).replace(/\\/g, '/');
      return process.platform === 'win32'
        ? rootKey.toLowerCase() === folderKey.toLowerCase()
        : rootKey === folderKey;
    });
    if (!exists) {
      config = parseConfig(
        mergeConfig(config, {
          library: {
            roots: [...config.library.roots, { path: folder }],
          },
        }),
      );
      await persistConfig();
    }
    return config;
  });

  ipcMain.handle('library:cancel-scan', (): boolean => {
    activeScan?.cancel();
    return Boolean(activeScan);
  });

  ipcMain.handle('library:scan', async (event, request: ScanRequest = {}) => {
    if (scanning) throw new Error('A scan is already running.');

    if (request.rootPath) {
      config = parseConfig(
        mergeConfig(config, {
          library: {
            roots: [{ path: request.rootPath }],
          },
        }),
      );
      await persistConfig();
    }

    const roots = config.library.roots.map((root) => root.path);
    if (roots.length === 0) throw new Error('Choose a folder first.');
    if (!libraryStore && roots.length > 1) {
      roots.splice(1);
    }

    scanning = true;
    try {
      const nextRaw = await runLibraryScan(roots, (progress) =>
        sendProgress(event.sender, progress),
      );
      setLibraryIndex(nextRaw);
      libraryRevision += 1;
      await persistIndex(nextRaw);
      void cleanupOrphanThumbs(
        new Set(nextRaw.artworks.map((artwork) => artwork.contentHash)),
      );
      return currentSnapshot() as LibrarySnapshot;
    } finally {
      scanning = false;
    }
  });

  ipcMain.handle('config:save', async (_event, patch: unknown) => {
    const previous = config;
    const next = parseConfig(mergeConfig(config, patch));
    config = next;
    await persistConfig();
    libraryRevision += 1;
    network?.applyConfig(next);
    return { config, impact: configScanImpact(previous, next) };
  });

  ipcMain.handle(
    'config:export',
    async (_event, mode: ProfileExportMode = 'profile'): Promise<string | null> => {
      const selected = mode === 'config' || mode === 'overrides' ? mode : 'profile';
      const fileNames = {
        profile: 'artwrapped-profile.json',
        config: 'artwrapped-config.json',
        overrides: 'artwrapped-overrides.json',
      };
      const titles = {
        profile: 'Export ArtWrapped profile',
        config: 'Export ArtWrapped config',
        overrides: 'Export ArtWrapped date overrides',
      };
      const result = await dialog.showSaveDialog({
        title: titles[selected],
        defaultPath: fileNames[selected],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (result.canceled || !result.filePath) return null;
      const payload =
        selected === 'config'
          ? { $schema: CONFIG_SCHEMA_URL, ...config }
          : selected === 'overrides'
            ? createOverridesFile(overrides)
            : createProfile(config, overrides);
      await fs.writeFile(result.filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
      return result.filePath;
    },
  );

  ipcMain.handle('config:import', async (): Promise<ProfileImportResult | null> => {
    const result = await dialog.showOpenDialog({
      title: 'Import ArtWrapped profile',
      filters: [{ name: 'ArtWrapped profile', extensions: ['json'] }],
      properties: ['openFile'],
    });
    const filePath = result.filePaths[0];
    if (result.canceled || !filePath) return null;
    const raw = await fs.readFile(filePath, 'utf8');
    const profile = parseProfile(JSON.parse(raw) as unknown);

    const missingRoots: string[] = [];
    for (const root of profile.config.library.roots) {
      try {
        await fs.access(root.path);
      } catch {
        missingRoots.push(root.path);
      }
    }

    const confirmation = await dialog.showMessageBox({
      type: missingRoots.length > 0 ? 'warning' : 'question',
      title: 'Import ArtWrapped profile',
      message: 'Replace the current settings and date overrides?',
      detail: profileSummary(profile, missingRoots),
      buttons: ['Import', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (confirmation.response !== 0) return null;

    const nextOverrides: Record<string, ArtworkOverride> = {};
    for (const [key, value] of Object.entries(profile.overrides)) {
      const sanitized = sanitizeOverride(value);
      if (sanitized) nextOverrides[key] = sanitized;
    }

    const previousConfig = config;
    const previousOverrides = overrides;
    const importedConfig = parseConfig(
      mergeConfig(profile.config, { network: config.network }),
    );
    config = importedConfig;
    overrides = nextOverrides;
    try {
      await persistConfig();
      await persistOverrides();
    } catch (error) {
      config = previousConfig;
      overrides = previousOverrides;
      await persistConfig().catch(() => undefined);
      await persistOverrides().catch(() => undefined);
      throw error;
    }

    try {
      libraryStore?.syncOverrides(overrides);
    } catch (error) {
      console.warn('[store] could not mirror imported overrides:', error);
    }
    network?.applyConfig(config);
    setLibraryIndex(rawLibraryIndex);
    libraryRevision += 1;
    return {
      config,
      snapshot: currentSnapshot(),
      missingRoots,
    };
  });

  ipcMain.handle('overrides:update', async (_event, update: OverrideUpdate) => {
    const next = await saveOverrideEntries([update]);
    if (!next) throw new Error('Scan a library before editing dates.');
    return currentSnapshot() as LibrarySnapshot;
  });

  ipcMain.handle('overrides:update-many', async (_event, updates: OverrideUpdate[]) => {
    const next = await saveOverrideEntries(Array.isArray(updates) ? updates : []);
    if (!next) throw new Error('Scan a library before editing dates.');
    return currentSnapshot() as LibrarySnapshot;
  });

  ipcMain.handle('network:status', (): NetworkStatus => networkStatus());

  ipcMain.handle('network:check', () => {
    if (!network) throw new Error('Network service is not ready.');
    return network.checkForUpdates(true);
  });

  ipcMain.handle('network:activity', (): NetworkActivityEntry[] =>
    network?.activity() ?? [],
  );

  ipcMain.handle(
    'network:complete-onboarding',
    async (_event, choice: NetworkOnboardingChoice): Promise<NetworkStatus> => {
      if (!network) throw new Error('Network service is not ready.');
      const checkForUpdates = Boolean(choice?.checkForUpdates);
      const next = parseConfig(
        mergeConfig(config, { network: { checkForUpdates } }),
      );
      config = next;
      await persistConfig();
      libraryRevision += 1;
      await network.completeOnboarding();
      network.applyConfig(config);
      return networkStatus();
    },
  );

  ipcMain.handle('app:openExternal', async (_event, url: string): Promise<void> => {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') throw new Error('Only https links are allowed.');
    await shell.openExternal(url);
  });
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#0d0c0b',
    title: 'ArtWrapped',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  window.once('ready-to-show', () => window.show());

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  window.webContents.on('will-navigate', (event, url) => {
    const allowed = process.env.ELECTRON_RENDERER_URL
      ? url.startsWith(process.env.ELECTRON_RENDERER_URL)
      : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.commandLine.appendSwitch('disable-background-networking');
  app.on('second-instance', () => {
    const windows = BrowserWindow.getAllWindows();
    const window = windows[0];
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setName('ArtWrapped');
    await loadState();
    await loadDemoRoot();
    network = new NetworkService(dataDir, broadcastUpdate);
    await network.init();
    network.applyConfig(config);
    void trimPreviewCache();
    registerProtocol();
    registerRendererNetworkGuard();
    registerIpc();
    createWindow();
    network.start();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('will-quit', () => {
    activeScan?.cancel();
    network?.stop();
    libraryStore?.close();
    libraryStore = null;
  });
}
