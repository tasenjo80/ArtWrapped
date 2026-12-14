import { describe, expect, it } from 'vitest';
import {
  isNewerVersion,
  parseRelease,
  selectBetaRelease,
  selectStableRelease,
  updateEndpoint,
} from '../src/main/network/updates';

const release = {
  tag_name: 'v0.4.0',
  html_url: 'https://github.com/tasenjo80/ArtWrapped/releases/tag/v0.4.0',
  published_at: '2026-12-14T18:00:00.000Z',
  draft: false,
  prerelease: false,
};

describe('update checker', () => {
  it('parses a stable GitHub release', () => {
    expect(selectStableRelease(release)).toEqual({
      version: '0.4.0',
      tag: 'v0.4.0',
      url: 'https://github.com/tasenjo80/ArtWrapped/releases/tag/v0.4.0',
      publishedAt: '2026-12-14T18:00:00.000Z',
      channel: 'stable',
    });
  });

  it('ignores drafts, stable prereleases and malformed tags', () => {
    expect(selectStableRelease({ ...release, draft: true })).toBeNull();
    expect(selectStableRelease({ ...release, prerelease: true })).toBeNull();
    expect(selectStableRelease({ ...release, tag_name: 'latest' })).toBeNull();
    expect(parseRelease({ ...release, html_url: 'javascript:alert(1)' }, 'stable')).toBeNull();
  });

  it('picks the highest beta release from a list', () => {
    const selected = selectBetaRelease([
      { ...release, tag_name: 'v0.4.0-beta.1', prerelease: true },
      { ...release, tag_name: 'v0.3.6', prerelease: false },
      { ...release, tag_name: 'v0.4.0', prerelease: false },
      { ...release, tag_name: 'v0.5.0-beta.1', prerelease: true },
      { ...release, tag_name: 'v0.9.0', draft: true },
    ]);
    expect(selected?.version).toBe('0.5.0-beta.1');
    expect(selected?.channel).toBe('beta');
  });

  it('compares versions and builds channel endpoints', () => {
    expect(isNewerVersion('0.4.0', '0.3.0')).toBe(true);
    expect(isNewerVersion('0.4.0-beta.1', '0.4.0')).toBe(false);
    expect(isNewerVersion('not-a-version', '0.3.0')).toBe(false);
    expect(updateEndpoint('stable', 'http://127.0.0.1:1234')).toBe(
      'http://127.0.0.1:1234/releases/latest',
    );
    expect(updateEndpoint('beta', 'http://127.0.0.1:1234')).toBe(
      'http://127.0.0.1:1234/releases?per_page=20',
    );
  });
});
