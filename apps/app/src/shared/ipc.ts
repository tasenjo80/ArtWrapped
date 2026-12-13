import type { AppConfig } from '@artwrapped/config';
import type { ArtworkOverride, LibraryIndex } from '@artwrapped/core';
import type { ScanProgress } from '@artwrapped/scanner';

export type { ScanPhase, ScanProgress } from '@artwrapped/scanner';

export interface Bootstrap {
  config: AppConfig;
  library: LibraryIndex | null;
  appVersion: string;
  platform: string;
  dataDir: string;
}

export interface ScanRequest {
  rootPath?: string;
}

export interface OverrideUpdate {
  relativePath: string;
  override: ArtworkOverride | null;
}

export interface ArtwrappedApi {
  bootstrap(): Promise<Bootstrap>;
  chooseFolder(): Promise<string | null>;
  addRoot(): Promise<AppConfig | null>;
  scan(request?: ScanRequest): Promise<LibraryIndex>;
  cancelScan(): Promise<boolean>;
  saveConfig(patch: unknown): Promise<AppConfig>;
  saveOverride(update: OverrideUpdate): Promise<LibraryIndex>;
  saveOverrides(updates: OverrideUpdate[]): Promise<LibraryIndex>;
  imageUrl(artworkId: string, variant: 'thumb' | 'full'): string;
  onScanProgress(listener: (progress: ScanProgress) => void): () => void;
  openExternal(url: string): Promise<void>;
}
