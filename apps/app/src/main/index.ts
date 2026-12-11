import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  defaultConfig,
  mergeConfig,
  parseConfig,
  serializeConfig,
  type AppConfig,
} from '@artwrapped/config';
import type { LibraryIndex } from '@artwrapped/core';
import type { Bootstrap, ScanProgress, ScanRequest } from '../shared/ipc';
import { scanLibrary } from '@artwrapped/scanner';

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
let dataDir = '';
let thumbsDir = '';
let scanning = false;

function configPath(): string {
  return path.join(dataDir, 'config.json');
}

function indexPath(): string {
  return path.join(dataDir, 'index.json');
}

async function writeAtomic(filePath: string, data: string): Promise<void> {
  const temporary = `${filePath}.tmp`;
  await fs.writeFile(temporary, data, 'utf8');
  await fs.rename(temporary, filePath);
}

async function loadState(): Promise<void> {
  dataDir = process.env.ARTWRAPPED_DATA_DIR
    ? path.resolve(process.env.ARTWRAPPED_DATA_DIR)
    : app.getPath('userData');
  thumbsDir = path.join(dataDir, 'thumbs');
  await fs.mkdir(thumbsDir, { recursive: true });

  try {
    const raw = await fs.readFile(configPath(), 'utf8');
    config = parseConfig(JSON.parse(raw));
  } catch (error) {
    console.warn('[config] using defaults:', error);
    config = defaultConfig;
    await writeAtomic(configPath(), serializeConfig(config));
  }

  try {
    const raw = await fs.readFile(indexPath(), 'utf8');
    const parsed = JSON.parse(raw) as LibraryIndex;
    if (parsed && typeof parsed.rootPath === 'string' && Array.isArray(parsed.artworks)) {
      libraryIndex = parsed;
    }
  } catch {
    libraryIndex = null;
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
  if (libraryIndex?.rootPath === resolved) return;
  libraryIndex = await scanLibrary({ rootPath: resolved, config, thumbsDir });
  await persistIndex(libraryIndex);
}

async function persistIndex(index: LibraryIndex | null): Promise<void> {
  if (!index) return;
  await writeAtomic(indexPath(), JSON.stringify(index));
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function registerProtocol(): void {
  protocol.handle('artwrapped', async (request) => {
    const url = new URL(request.url);
    const id = decodeURIComponent(url.pathname.replace(/^\//, ''));
    const artwork = libraryIndex?.artworks.find((entry) => entry.id === id);
    if (!artwork) return new Response('Not found', { status: 404 });

    let filePath: string;
    if (url.host === 'thumb') {
      filePath = path.join(thumbsDir, `${artwork.contentHash}.webp`);
    } else if (url.host === 'art') {
      filePath = artwork.path;
      if (!isInside(artwork.rootPath, filePath)) {
        return new Response('Forbidden', { status: 403 });
      }
    } else {
      return new Response('Not found', { status: 404 });
    }

    try {
      await fs.access(filePath);
      return net.fetch(pathToFileURL(filePath).toString());
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

function sendProgress(sender: Electron.WebContents, progress: ScanProgress): void {
  sender.send('scan:progress', progress);
}

function registerIpc(): void {
  ipcMain.handle('app:bootstrap', (): Bootstrap => ({
    config,
    library: libraryIndex,
    appVersion: app.getVersion(),
    platform: process.platform,
    dataDir,
  }));

  ipcMain.handle('library:choose', async (): Promise<string | null> => {
    const result = await dialog.showOpenDialog({
      title: 'Choose a folder of artwork',
      defaultPath: config.library.roots[0]?.path,
      properties: ['openDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0] ?? null;
  });

  ipcMain.handle('library:scan', async (event, request: ScanRequest = {}) => {
    if (scanning) throw new Error('A scan is already running.');
    const rootPath = request.rootPath ?? config.library.roots[0]?.path;
    if (!rootPath) throw new Error('Choose a folder first.');

    scanning = true;
    try {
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

      const index = await scanLibrary({
        rootPath,
        config,
        thumbsDir,
        onProgress: (progress) => sendProgress(event.sender, progress),
      });
      libraryIndex = index;
      await persistIndex(index);
      return index;
    } finally {
      scanning = false;
    }
  });

  ipcMain.handle('config:save', async (_event, patch: unknown): Promise<AppConfig> => {
    config = parseConfig(mergeConfig(config, patch));
    await persistConfig();
    return config;
  });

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
    registerProtocol();
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
