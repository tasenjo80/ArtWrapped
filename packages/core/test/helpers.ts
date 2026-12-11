import type { Artwork } from '../src';

export function artwork(overrides: Partial<Artwork> = {}): Artwork {
  const date = overrides.date ?? '2026-01-01';
  return {
    id: overrides.id ?? `art-${Math.random().toString(36).slice(2)}`,
    rootPath: 'D:/Art',
    path: `D:/Art/${overrides.relativePath ?? 'piece.png'}`,
    relativePath: 'piece.png',
    fileName: 'piece.png',
    ext: '.png',
    format: 'png',
    bytes: 1000,
    width: 1400,
    height: 1400,
    contentHash: `hash-${overrides.id ?? Math.random()}`,
    perceptualHash: null,
    date,
    dateSource: 'filename',
    dateConfidence: 0.8,
    datePrecision: 'day',
    dateKind: 'made',
    candidates: [],
    birthtime: date,
    mtime: date,
    isScreenshot: false,
    isCapture: false,
    camera: null,
    excluded: false,
    exclusionReason: null,
    duplicateOf: null,
    hidden: false,
    favorite: false,
    ...overrides,
  };
}
