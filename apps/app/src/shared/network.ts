export type UpdateChannel = 'stable' | 'beta';

export interface UpdateInfo {
  version: string;
  tag: string;
  url: string;
  publishedAt: string | null;
  channel: UpdateChannel;
}

export interface NetworkActivityEntry {
  at: string;
  kind: 'update';
  method: 'GET';
  url: string;
  status?: number;
  durationMs: number;
  bytes?: number;
  summary?: string;
  error?: string;
}

export interface NetworkStatus {
  onboardingComplete: boolean;
  checkForUpdates: boolean;
  offlineMode: boolean;
  updateChannel: UpdateChannel;
  lastUpdateCheckAt: string | null;
  activityCount: number;
}

export type UpdateCheckStatus = 'update' | 'current' | 'skipped' | 'error';

export interface UpdateCheckResult {
  status: UpdateCheckStatus;
  checkedAt: string;
  update?: UpdateInfo;
  error?: string;
}

export interface NetworkOnboardingChoice {
  checkForUpdates: boolean;
}
