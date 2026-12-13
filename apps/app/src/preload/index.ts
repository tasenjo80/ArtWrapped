import { contextBridge, ipcRenderer } from 'electron';
import type {
  ArtwrappedApi,
  Bootstrap,
  OverrideUpdate,
  ScanProgress,
  ScanRequest,
} from '../shared/ipc';
import type { AppConfig } from '@artwrapped/config';
import type { LibraryIndex } from '@artwrapped/core';

const api: ArtwrappedApi = {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap') as Promise<Bootstrap>,
  chooseFolder: () => ipcRenderer.invoke('library:choose') as Promise<string | null>,
  addRoot: () => ipcRenderer.invoke('library:add-root') as Promise<AppConfig | null>,
  scan: (request?: ScanRequest) =>
    ipcRenderer.invoke('library:scan', request ?? {}) as Promise<LibraryIndex>,
  cancelScan: () => ipcRenderer.invoke('library:cancel-scan') as Promise<boolean>,
  saveConfig: (patch: unknown) =>
    ipcRenderer.invoke('config:save', patch) as Promise<AppConfig>,
  saveOverride: (update: OverrideUpdate) =>
    ipcRenderer.invoke('overrides:update', update) as Promise<LibraryIndex>,
  saveOverrides: (updates: OverrideUpdate[]) =>
    ipcRenderer.invoke('overrides:update-many', updates) as Promise<LibraryIndex>,
  imageUrl: (artworkId: string, variant: 'thumb' | 'full') =>
    `artwrapped://${variant === 'thumb' ? 'thumb' : 'art'}/${encodeURIComponent(artworkId)}`,
  onScanProgress: (listener: (progress: ScanProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: ScanProgress) => {
      listener(progress);
    };
    ipcRenderer.on('scan:progress', handler);
    return () => ipcRenderer.removeListener('scan:progress', handler);
  },
  openExternal: (url: string) => ipcRenderer.invoke('app:openExternal', url) as Promise<void>,
};

contextBridge.exposeInMainWorld('artwrapped', api);
