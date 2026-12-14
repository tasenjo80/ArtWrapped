import { app, net } from 'electron';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '@artwrapped/config';
import type {
  NetworkActivityEntry,
  NetworkStatus,
  UpdateCheckResult,
  UpdateInfo,
} from '../../shared/network';
import {
  isNewerVersion,
  selectBetaRelease,
  selectStableRelease,
  updateEndpoint,
} from './updates';

const STATE_SCHEMA = 1;
const ONBOARDING_VERSION = 1;
const PRIVACY_VERSION = 1;
const ACTIVITY_LIMIT = 50;
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const STARTUP_DELAY_MS = 8_000;
const MANUAL_DEBOUNCE_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;

interface NetworkState {
  schema: number;
  onboardingVersion: number;
  privacyVersion: number;
  completedAt: string | null;
  lastUpdateCheckAt: string | null;
  lastSeenVersion: string | null;
  activity: NetworkActivityEntry[];
}

function defaultState(): NetworkState {
  return {
    schema: STATE_SCHEMA,
    onboardingVersion: 0,
    privacyVersion: 0,
    completedAt: null,
    lastUpdateCheckAt: null,
    lastSeenVersion: null,
    activity: [],
  };
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function normalizeActivity(value: unknown): NetworkActivityEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is Record<string, unknown> => {
      return Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry);
    })
    .map((entry) => ({
      at: typeof entry.at === 'string' ? entry.at : new Date(0).toISOString(),
      kind: 'update' as const,
      method: 'GET' as const,
      url: typeof entry.url === 'string' ? entry.url : '',
      status: typeof entry.status === 'number' ? entry.status : undefined,
      durationMs:
        typeof entry.durationMs === 'number' ? Math.max(0, entry.durationMs) : 0,
      bytes: typeof entry.bytes === 'number' ? entry.bytes : undefined,
      summary: typeof entry.summary === 'string' ? entry.summary : undefined,
      error: typeof entry.error === 'string' ? entry.error : undefined,
    }))
    .filter((entry) => entry.url)
    .slice(0, ACTIVITY_LIMIT);
}

function parseState(raw: unknown): NetworkState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaultState();
  }
  const value = raw as Partial<NetworkState>;
  return {
    schema: STATE_SCHEMA,
    onboardingVersion:
      typeof value.onboardingVersion === 'number' ? value.onboardingVersion : 0,
    privacyVersion:
      typeof value.privacyVersion === 'number' ? value.privacyVersion : 0,
    completedAt: stringOrNull(value.completedAt),
    lastUpdateCheckAt: stringOrNull(value.lastUpdateCheckAt),
    lastSeenVersion: stringOrNull(value.lastSeenVersion),
    activity: normalizeActivity(value.activity),
  };
}

async function writeAtomic(filePath: string, data: string): Promise<void> {
  const temporary = `${filePath}.tmp`;
  await fs.writeFile(temporary, data, 'utf8');
  await fs.rename(temporary, filePath);
}

export async function loadNetworkState(dataDir: string): Promise<NetworkState> {
  try {
    const raw = await fs.readFile(path.join(dataDir, 'network.json'), 'utf8');
    return parseState(JSON.parse(raw) as unknown);
  } catch {
    return defaultState();
  }
}

export class NetworkService {
  private state: NetworkState = defaultState();
  private config: AppConfig | null = null;
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<UpdateCheckResult> | null = null;
  private controller: AbortController | null = null;
  private lastManualCheckAt = 0;
  private saveChain: Promise<void> = Promise.resolve();

  constructor(
    private readonly dataDir: string,
    private readonly onUpdate: (update: UpdateInfo) => void,
    private readonly currentVersion: () => string = () => app.getVersion(),
  ) {}

  async init(): Promise<void> {
    this.state = await loadNetworkState(this.dataDir);
  }

  applyConfig(config: AppConfig): void {
    this.config = config;
    if (!this.enabled()) {
      this.clearTimer();
      this.controller?.abort();
      return;
    }
    this.scheduleStartup();
  }

  start(): void {
    if (this.enabled()) this.scheduleStartup();
  }

  stop(): void {
    this.clearTimer();
    this.controller?.abort();
  }

  status(): NetworkStatus {
    return {
      onboardingComplete: this.state.onboardingVersion >= ONBOARDING_VERSION,
      checkForUpdates: this.config?.network.checkForUpdates ?? false,
      offlineMode: this.config?.network.offlineMode ?? true,
      updateChannel: this.config?.network.updateChannel ?? 'stable',
      lastUpdateCheckAt: this.state.lastUpdateCheckAt,
      activityCount: this.state.activity.length,
    };
  }

  activity(): NetworkActivityEntry[] {
    return this.state.activity.map((entry) => ({ ...entry }));
  }

  async completeOnboarding(): Promise<NetworkStatus> {
    const now = new Date().toISOString();
    this.state.onboardingVersion = ONBOARDING_VERSION;
    this.state.privacyVersion = PRIVACY_VERSION;
    this.state.completedAt = now;
    await this.saveState();
    if (this.config) this.applyConfig(this.config);
    return this.status();
  }

  checkForUpdates(manual: boolean): Promise<UpdateCheckResult> {
    if (this.inFlight) return this.inFlight;
    const checkedAt = new Date().toISOString();
    if (!this.enabled()) {
      return Promise.resolve({ status: 'skipped', checkedAt });
    }
    if (!manual && this.checkedRecently()) {
      return Promise.resolve({ status: 'skipped', checkedAt });
    }
    if (manual && Date.now() - this.lastManualCheckAt < MANUAL_DEBOUNCE_MS) {
      return Promise.resolve({ status: 'skipped', checkedAt });
    }
    if (manual) this.lastManualCheckAt = Date.now();
    this.clearTimer();
    this.inFlight = this.runCheck(manual, checkedAt).finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private enabled(): boolean {
    return Boolean(
      this.state.onboardingVersion >= ONBOARDING_VERSION &&
        this.config?.network.checkForUpdates &&
        !this.config.network.offlineMode,
    );
  }

  private checkedRecently(): boolean {
    if (!this.state.lastUpdateCheckAt) return false;
    const last = Date.parse(this.state.lastUpdateCheckAt);
    return Number.isFinite(last) && Date.now() - last < CHECK_INTERVAL_MS;
  }

  private scheduleStartup(): void {
    if (this.timer || !this.enabled() || this.checkedRecently()) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.checkForUpdates(false);
    }, STARTUP_DELAY_MS);
  }

  private clearTimer(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  private async runCheck(
    manual: boolean,
    checkedAt: string,
  ): Promise<UpdateCheckResult> {
    const config = this.config;
    if (!config) return { status: 'skipped', checkedAt };
    const channel = config.network.updateChannel;
    const url = updateEndpoint(channel);
    const started = Date.now();
    const previousSeen = this.state.lastSeenVersion;
    const controller = new AbortController();
    this.controller = controller;

    try {
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      let response: Response;
      try {
        response = await net.fetch(url, {
          headers: { 'User-Agent': 'ArtWrapped' },
          signal: controller.signal,
          cache: 'no-store',
          credentials: 'omit',
        });
      } finally {
        clearTimeout(timeout);
      }

      const body = await response.text();
      const bytes = Buffer.byteLength(body, 'utf8');
      if (!response.ok) {
        const message = `GitHub returned ${response.status}`;
        this.recordActivity({
          at: checkedAt,
          kind: 'update',
          method: 'GET',
          url,
          status: response.status,
          durationMs: Date.now() - started,
          bytes,
          error: message,
        });
        this.state.lastUpdateCheckAt = checkedAt;
        await this.saveState();
        return { status: 'error', checkedAt, error: message };
      }

      let payload: unknown;
      try {
        payload = JSON.parse(body) as unknown;
      } catch {
        const message = 'Update response was not valid JSON.';
        this.recordActivity({
          at: checkedAt,
          kind: 'update',
          method: 'GET',
          url,
          status: response.status,
          durationMs: Date.now() - started,
          bytes,
          error: message,
        });
        this.state.lastUpdateCheckAt = checkedAt;
        await this.saveState();
        return { status: 'error', checkedAt, error: message };
      }

      const update =
        channel === 'beta'
          ? selectBetaRelease(payload)
          : selectStableRelease(payload);
      this.state.lastUpdateCheckAt = checkedAt;
      this.recordActivity({
        at: checkedAt,
        kind: 'update',
        method: 'GET',
        url,
        status: response.status,
        durationMs: Date.now() - started,
        bytes,
        summary: update ? `v${update.version}` : 'No release found',
      });

      if (!update) {
        await this.saveState();
        return { status: 'current', checkedAt };
      }
      this.state.lastSeenVersion = update.version;
      await this.saveState();
      if (
        isNewerVersion(update.version, this.currentVersion()) &&
        (manual || previousSeen !== update.version)
      ) {
        this.onUpdate(update);
        return { status: 'update', checkedAt, update };
      }
      return { status: 'current', checkedAt };
    } catch (error) {
      if (!this.enabled()) return { status: 'skipped', checkedAt };
      const message = error instanceof Error ? error.message : String(error);
      this.recordActivity({
        at: checkedAt,
        kind: 'update',
        method: 'GET',
        url,
        durationMs: Date.now() - started,
        error: message,
      });
      this.state.lastUpdateCheckAt = checkedAt;
      await this.saveState();
      return { status: 'error', checkedAt, error: message };
    } finally {
      if (this.controller === controller) this.controller = null;
    }
  }

  private recordActivity(entry: NetworkActivityEntry): void {
    this.state.activity = [entry, ...this.state.activity].slice(0, ACTIVITY_LIMIT);
  }

  private saveState(): Promise<void> {
    const snapshot = `${JSON.stringify(this.state, null, 2)}\n`;
    this.saveChain = this.saveChain.then(
      () => writeAtomic(path.join(this.dataDir, 'network.json'), snapshot),
      () => writeAtomic(path.join(this.dataDir, 'network.json'), snapshot),
    );
    return this.saveChain;
  }
}
