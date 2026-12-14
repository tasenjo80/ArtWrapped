import { describe, expect, it } from 'vitest';
import {
  createOverridesFile,
  createProfile,
  configScanImpact,
  defaultConfig,
  mergeConfig,
  parseConfig,
  parseProfile,
  profileSummary,
  resolveTheme,
  sketchbookPolicyForRoot,
} from '../src';

describe('config', () => {
  it('fills defaults from a partial config', () => {
    const config = parseConfig({
      library: { roots: [{ path: 'D:/Art' }] },
      photos: { sketchbook: 'exclude' },
    });
    expect(config.library.roots[0]?.path).toBe('D:/Art');
    expect(config.library.minLongEdge).toBe(200);
    expect(config.photos.sketchbook).toBe('exclude');
    expect(config.playback.artSeconds).toBe(4.5);
    expect(config.network.telemetry).toBe(false);
  });

  it('replaces arrays rather than concatenating them', () => {
    const merged = mergeConfig(defaultConfig, {
      library: { exclude: ['**/private/**'] },
    });
    expect(merged.library.exclude).toEqual(['**/private/**']);
    expect(merged.library.minLongEdge).toBe(200);
  });

  it('supports per-root sketchbook overrides', () => {
    const config = parseConfig({
      library: {
        roots: [
          { path: 'D:/Art/Digital' },
          {
            path: 'D:/Art/Sketchbook Photos',
            photos: { sketchbook: 'exclude' },
          },
        ],
      },
      photos: { sketchbook: 'capture-date' },
    });
    expect(sketchbookPolicyForRoot(config, 'D:/Art/Digital')).toBe('capture-date');
    expect(sketchbookPolicyForRoot(config, 'D:\\Art\\Sketchbook Photos')).toBe('exclude');
  });

  it('rejects invalid values', () => {
    expect(() =>
      parseConfig({
        library: { roots: [{ path: 'D:/Art' }] },
        photos: { sketchbook: 'sometimes' },
      }),
    ).toThrow();
    expect(() =>
      parseConfig({
        playback: { artSeconds: 0 },
      }),
    ).toThrow();
  });

  it('resolves renamed themes through old aliases', () => {
    expect(resolveTheme('playdate').id).toBe('studio-day');
    expect(resolveTheme('paper').id).toBe('gallery-paper');
    expect(resolveTheme('gallery-dark').id).toBe('night-studio');
    expect(resolveTheme('studio-day').name).toBe('Studio Day');
  });

  it('round-trips config and overrides through a profile file', () => {
    const config = parseConfig({
      library: { roots: [{ path: 'D:/Art' }] },
      copy: { artistName: 'Sam' },
      photos: { sketchbook: 'include' },
    });
    const profile = createProfile(
      config,
      {
        'D:/Art/piece.png': {
          date: '2026-02-03',
          precision: 'day',
          dateKind: 'made',
          hidden: false,
          favorite: true,
        },
      },
      '2026-12-14T12:00:00.000Z',
    );

    const parsed = parseProfile(JSON.parse(JSON.stringify(profile)));
    expect(parsed.config).toEqual(config);
    expect(parsed.overrides).toEqual(profile.overrides);
    expect(parsed.exportedAt).toBe('2026-12-14T12:00:00.000Z');
  });

  it('rejects profiles with the wrong kind or version', () => {
    expect(() =>
      parseProfile({ kind: 'something-else', version: 1, config: defaultConfig }),
    ).toThrow(/not an ArtWrapped profile/i);
    expect(() =>
      parseProfile({ kind: 'artwrapped-profile', version: 2, config: defaultConfig }),
    ).toThrow(/not supported/i);
    expect(() =>
      parseProfile({ kind: 'artwrapped-profile', version: 1 }),
    ).toThrow(/missing its config/i);
    expect(() =>
      parseProfile({
        kind: 'artwrapped-profile',
        version: 1,
        config: { playback: { artSeconds: 0 } },
      }),
    ).toThrow();
  });

  it('summarizes a profile and flags missing roots', () => {
    const config = parseConfig({
      library: { roots: [{ path: 'D:/Missing' }, { path: 'D:/Here' }] },
      copy: { artistName: 'Sam' },
    });
    const profile = createProfile(
      config,
      {
        'D:/Here/a.png': {
          date: '2026-01-01',
          precision: 'day',
          dateKind: 'made',
          hidden: false,
          favorite: false,
        },
      },
      '2026-12-14T12:00:00.000Z',
    );
    const summary = profileSummary(profile, ['D:/Missing']);
    expect(summary).toContain('Artist: Sam');
    expect(summary).toContain('Folders: 2');
    expect(summary).toContain('Date overrides: 1');
    expect(summary).toContain('D:/Missing');
  });

  it('writes an overrides-only export without config', () => {
    const file = createOverridesFile({}, '2026-12-14T12:00:00.000Z');
    expect(file.kind).toBe('artwrapped-overrides');
    expect(file).not.toHaveProperty('config');
  });

  it('classifies which saves need a re-scan', () => {
    expect(
      configScanImpact(
        defaultConfig,
        mergeConfig(defaultConfig, { copy: { artistName: 'Sam' } }),
      ),
    ).toBe('none');
    expect(
      configScanImpact(
        defaultConfig,
        mergeConfig(defaultConfig, { theme: 'gallery-paper' }),
      ),
    ).toBe('none');
    expect(
      configScanImpact(
        defaultConfig,
        mergeConfig(defaultConfig, { library: { minLongEdge: 300 } }),
      ),
    ).toBe('scan');
    expect(
      configScanImpact(
        defaultConfig,
        mergeConfig(defaultConfig, { photos: { sketchbook: 'exclude' } }),
      ),
    ).toBe('scan');
    expect(
      configScanImpact(
        defaultConfig,
        mergeConfig(defaultConfig, { dating: { minConfidence: 0.8 } }),
      ),
    ).toBe('scan');
  });
});
