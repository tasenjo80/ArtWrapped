import { describe, expect, it } from 'vitest';
import {
  defaultConfig,
  mergeConfig,
  parseConfig,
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
});
