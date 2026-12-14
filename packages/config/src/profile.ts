import type { ArtworkOverride } from '@artwrapped/core';
import { type AppConfig } from './schema';
import { parseConfig } from './merge';

export const PROFILE_KIND = 'artwrapped-profile';
export const OVERRIDES_KIND = 'artwrapped-overrides';
export const PROFILE_VERSION = 1;
export const CONFIG_SCHEMA_URL =
  'https://raw.githubusercontent.com/tasenjo80/ArtWrapped/main/docs/schema/config.schema.json';

export interface ProfileFile {
  kind: typeof PROFILE_KIND;
  version: typeof PROFILE_VERSION;
  exportedAt: string;
  config: AppConfig;
  overrides: Record<string, ArtworkOverride>;
}

export interface OverridesFile {
  kind: typeof OVERRIDES_KIND;
  version: typeof PROFILE_VERSION;
  exportedAt: string;
  overrides: Record<string, ArtworkOverride>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readHeader(raw: unknown, kind: string): Record<string, unknown> {
  if (!isRecord(raw)) throw new Error('That file is not an ArtWrapped profile.');
  if (raw.kind !== kind) throw new Error('That file is not an ArtWrapped profile.');
  if (raw.version !== PROFILE_VERSION) {
    throw new Error(`Profile version ${String(raw.version)} is not supported.`);
  }
  return raw;
}

export function createProfile(
  config: AppConfig,
  overrides: Record<string, ArtworkOverride>,
  exportedAt = new Date().toISOString(),
): ProfileFile {
  return {
    kind: PROFILE_KIND,
    version: PROFILE_VERSION,
    exportedAt,
    config,
    overrides,
  };
}

export function parseProfile(raw: unknown): ProfileFile {
  const header = readHeader(raw, PROFILE_KIND);
  if (!isRecord(header.config)) {
    throw new Error('That ArtWrapped profile is missing its config.');
  }
  const config = parseConfig(header.config);
  const overrides = isRecord(header.overrides)
    ? (header.overrides as Record<string, ArtworkOverride>)
    : {};
  return {
    kind: PROFILE_KIND,
    version: PROFILE_VERSION,
    exportedAt:
      typeof header.exportedAt === 'string'
        ? header.exportedAt
        : new Date().toISOString(),
    config,
    overrides,
  };
}

export function createOverridesFile(
  overrides: Record<string, ArtworkOverride>,
  exportedAt = new Date().toISOString(),
): OverridesFile {
  return {
    kind: OVERRIDES_KIND,
    version: PROFILE_VERSION,
    exportedAt,
    overrides,
  };
}

export function themeLabel(config: AppConfig): string {
  return typeof config.theme === 'string' ? config.theme : config.theme.name;
}

export function profileSummary(
  profile: ProfileFile,
  missingRoots: string[] = [],
): string {
  const roots = profile.config.library.roots.length;
  const overrides = Object.keys(profile.overrides).length;
  const lines = [
    `Artist: ${profile.config.copy.artistName || 'not set'}`,
    `Theme: ${themeLabel(profile.config)}`,
    `Folders: ${roots}`,
    `Date overrides: ${overrides}`,
  ];
  if (missingRoots.length > 0) {
    lines.push(
      '',
      'Missing folders (kept in the profile, needs relocating):',
      ...missingRoots.map((root) => `- ${root}`),
    );
  }
  return lines.join('\n');
}
