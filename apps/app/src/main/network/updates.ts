import { gt, valid, rcompare } from 'semver';
import type { UpdateChannel, UpdateInfo } from '../../shared/network';

export const DEFAULT_UPDATE_BASE_URL =
  'https://api.github.com/repos/tasenjo80/ArtWrapped';

export interface GitHubRelease {
  tag_name?: unknown;
  html_url?: unknown;
  published_at?: unknown;
  draft?: unknown;
  prerelease?: unknown;
}

function releaseVersion(tag: unknown): string | null {
  if (typeof tag !== 'string') return null;
  const normalized = tag.trim().replace(/^v/i, '');
  return valid(normalized) ?? null;
}

function releaseUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return url.toString();
    if (
      url.protocol === 'http:' &&
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
    ) {
      return url.toString();
    }
  } catch {
    // Ignore malformed release URLs.
  }
  return '';
}

export function parseRelease(
  raw: unknown,
  channel: UpdateChannel,
): UpdateInfo | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const release = raw as GitHubRelease;
  if (release.draft === true) return null;
  if (channel === 'stable' && release.prerelease === true) return null;

  const version = releaseVersion(release.tag_name);
  if (!version) return null;
  if (typeof release.tag_name !== 'string') return null;
  const url = releaseUrl(release.html_url);
  if (!url) return null;

  return {
    version,
    tag: release.tag_name,
    url,
    publishedAt:
      typeof release.published_at === 'string' ? release.published_at : null,
    channel,
  };
}

export function selectStableRelease(raw: unknown): UpdateInfo | null {
  return parseRelease(raw, 'stable');
}

export function selectBetaRelease(raw: unknown): UpdateInfo | null {
  if (!Array.isArray(raw)) return null;
  const releases = raw
    .map((entry) => parseRelease(entry, 'beta'))
    .filter((entry): entry is UpdateInfo => entry !== null)
    .sort((left, right) => rcompare(left.version, right.version));
  return releases[0] ?? null;
}

export function isNewerVersion(version: string, current: string): boolean {
  const next = valid(version);
  const running = valid(current);
  return Boolean(next && running && gt(next, running));
}

export function updateBaseUrl(): string {
  return process.env.ARTWRAPPED_UPDATE_BASE_URL?.trim() || DEFAULT_UPDATE_BASE_URL;
}

export function updateEndpoint(
  channel: UpdateChannel,
  base = updateBaseUrl(),
): string {
  const normalized = base.replace(/\/+$/, '');
  return channel === 'beta'
    ? `${normalized}/releases?per_page=20`
    : `${normalized}/releases/latest`;
}
