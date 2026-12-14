import type { AppConfig } from '@artwrapped/config';
import type {
  Artwork,
  ArtworkOverride,
  BulkCopyGroup,
  LibraryPage,
  LibraryQuery,
  LibrarySnapshot,
  ReviewQuery,
  Show,
} from '@artwrapped/core';
import type { ScanProgress } from '@artwrapped/scanner';
import type {
  NetworkActivityEntry,
  NetworkOnboardingChoice,
  NetworkStatus,
  UpdateCheckResult,
  UpdateInfo,
} from './network';

export type { ScanPhase, ScanProgress } from '@artwrapped/scanner';
export type {
  NetworkActivityEntry,
  NetworkOnboardingChoice,
  NetworkStatus,
  UpdateChannel,
  UpdateCheckResult,
  UpdateCheckStatus,
  UpdateInfo,
} from './network';

export interface Bootstrap {
  config: AppConfig;
  snapshot: LibrarySnapshot | null;
  network: NetworkStatus;
  appVersion: string;
  platform: string;
  dataDir: string;
}

export interface ScanRequest {
  rootPath?: string;
}

export interface OverrideUpdate {
  artworkId: string;
  override: ArtworkOverride | null;
}

export type ConfigImpact = 'none' | 'scan';

export interface ConfigSaveResult {
  config: AppConfig;
  impact: ConfigImpact;
}

export type ProfileExportMode = 'profile' | 'config' | 'overrides';

export interface ProfileImportResult {
  config: AppConfig;
  snapshot: LibrarySnapshot | null;
  missingRoots: string[];
}

export interface ArtwrappedApi {
  bootstrap(): Promise<Bootstrap>;
  chooseFolder(): Promise<string | null>;
  addRoot(): Promise<AppConfig | null>;
  scan(request?: ScanRequest): Promise<LibrarySnapshot>;
  cancelScan(): Promise<boolean>;
  saveConfig(patch: unknown): Promise<ConfigSaveResult>;
  exportProfile(mode?: ProfileExportMode): Promise<string | null>;
  importProfile(): Promise<ProfileImportResult | null>;
  queryLibrary(query: LibraryQuery): Promise<LibraryPage>;
  queryReview(query: ReviewQuery): Promise<LibraryPage>;
  getArtwork(id: string): Promise<Artwork | null>;
  getSnapshot(): Promise<LibrarySnapshot | null>;
  getBulkCopyGroups(): Promise<BulkCopyGroup[]>;
  buildShow(year: number | 'latest'): Promise<Show | null>;
  saveOverride(update: OverrideUpdate): Promise<LibrarySnapshot>;
  saveOverrides(updates: OverrideUpdate[]): Promise<LibrarySnapshot>;
  getNetworkStatus(): Promise<NetworkStatus>;
  checkForUpdates(): Promise<UpdateCheckResult>;
  getNetworkActivity(): Promise<NetworkActivityEntry[]>;
  completeNetworkOnboarding(
    choice: NetworkOnboardingChoice,
  ): Promise<NetworkStatus>;
  imageUrl(artworkId: string, variant: 'thumb' | 'full'): string;
  onScanProgress(listener: (progress: ScanProgress) => void): () => void;
  onUpdateAvailable(listener: (update: UpdateInfo) => void): () => void;
  openExternal(url: string): Promise<void>;
}
