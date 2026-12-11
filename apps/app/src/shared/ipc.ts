import type { AppConfig } from '@artwrapped/config';
import type { LibraryIndex } from '@artwrapped/core';

export type ScanPhase = 'discovering' | 'reading' | 'finishing' | 'done';

export interface ScanProgress {
  phase: ScanPhase;
  done: number;
  total: number;
  currentFile?: string;
  message?: string;
}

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

export interface ArtwrappedApi {
  bootstrap(): Promise<Bootstrap>;
  chooseFolder(): Promise<string | null>;
  scan(request?: ScanRequest): Promise<LibraryIndex>;
  saveConfig(patch: unknown): Promise<AppConfig>;
  imageUrl(artworkId: string, variant: 'thumb' | 'full'): string;
  onScanProgress(listener: (progress: ScanProgress) => void): () => void;
  openExternal(url: string): Promise<void>;
}
