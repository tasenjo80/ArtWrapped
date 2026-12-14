import { contextBridge, ipcRenderer } from 'electron';
import type {
  ArtwrappedApi,
  Bootstrap,
  ConfigSaveResult,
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
  UpdateCheckResult,
  UpdateInfo,
} from '../shared/network';
import type { AppConfig } from '@artwrapped/config';
import type {
  Artwork,
  BulkCopyGroup,
  LibraryPage,
  LibraryQuery,
  LibrarySnapshot,
  ReviewQuery,
  Show,
} from '@artwrapped/core';

const api: ArtwrappedApi = {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap') as Promise<Bootstrap>,
  chooseFolder: () => ipcRenderer.invoke('library:choose') as Promise<string | null>,
  addRoot: () => ipcRenderer.invoke('library:add-root') as Promise<AppConfig | null>,
  scan: (request?: ScanRequest) =>
    ipcRenderer.invoke('library:scan', request ?? {}) as Promise<LibrarySnapshot>,
  cancelScan: () => ipcRenderer.invoke('library:cancel-scan') as Promise<boolean>,
  saveConfig: (patch: unknown) =>
    ipcRenderer.invoke('config:save', patch) as Promise<ConfigSaveResult>,
  exportProfile: (mode?: ProfileExportMode) =>
    ipcRenderer.invoke('config:export', mode) as Promise<string | null>,
  importProfile: () =>
    ipcRenderer.invoke('config:import') as Promise<ProfileImportResult | null>,
  queryLibrary: (query: LibraryQuery) =>
    ipcRenderer.invoke('library:query', query) as Promise<LibraryPage>,
  queryReview: (query: ReviewQuery) =>
    ipcRenderer.invoke('library:review', query) as Promise<LibraryPage>,
  getArtwork: (id: string) =>
    ipcRenderer.invoke('library:artwork', id) as Promise<Artwork | null>,
  getSnapshot: () =>
    ipcRenderer.invoke('library:snapshot') as Promise<LibrarySnapshot | null>,
  getBulkCopyGroups: () =>
    ipcRenderer.invoke('library:bulk-groups') as Promise<BulkCopyGroup[]>,
  buildShow: (year: number | 'latest') =>
    ipcRenderer.invoke('show:build', year) as Promise<Show | null>,
  saveOverride: (update: OverrideUpdate) =>
    ipcRenderer.invoke('overrides:update', update) as Promise<LibrarySnapshot>,
  saveOverrides: (updates: OverrideUpdate[]) =>
    ipcRenderer.invoke('overrides:update-many', updates) as Promise<LibrarySnapshot>,
  getNetworkStatus: () =>
    ipcRenderer.invoke('network:status') as Promise<NetworkStatus>,
  checkForUpdates: () =>
    ipcRenderer.invoke('network:check') as Promise<UpdateCheckResult>,
  getNetworkActivity: () =>
    ipcRenderer.invoke('network:activity') as Promise<NetworkActivityEntry[]>,
  completeNetworkOnboarding: (choice: NetworkOnboardingChoice) =>
    ipcRenderer.invoke('network:complete-onboarding', choice) as Promise<NetworkStatus>,
  imageUrl: (artworkId: string, variant: 'thumb' | 'full') =>
    `artwrapped://${variant === 'thumb' ? 'thumb' : 'art'}/${encodeURIComponent(artworkId)}`,
  onScanProgress: (listener: (progress: ScanProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: ScanProgress) => {
      listener(progress);
    };
    ipcRenderer.on('scan:progress', handler);
    return () => ipcRenderer.removeListener('scan:progress', handler);
  },
  onUpdateAvailable: (listener: (update: UpdateInfo) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, update: UpdateInfo) => {
      listener(update);
    };
    ipcRenderer.on('network:update-available', handler);
    return () => ipcRenderer.removeListener('network:update-available', handler);
  },
  openExternal: (url: string) => ipcRenderer.invoke('app:openExternal', url) as Promise<void>,
};

contextBridge.exposeInMainWorld('artwrapped', api);
