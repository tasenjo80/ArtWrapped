import { describe, expect, it } from 'vitest';
import {
  detectCapture,
  extractFilenameDate,
  extractFolderDate,
  parseDateValue,
  resolveDate,
  type DateCandidate,
} from '../src';

describe('parseDateValue', () => {
  it('parses EXIF timestamps', () => {
    expect(parseDateValue('2026:05:12 19:42:00')).toEqual({
      date: '2026-05-12',
      precision: 'day',
    });
  });

  it('parses ISO dates', () => {
    expect(parseDateValue('2024-11-02T08:30:00Z')).toEqual({
      date: '2024-11-02',
      precision: 'day',
    });
  });

  it('parses month and year precision', () => {
    expect(parseDateValue('2025-03')).toEqual({ date: '2025-03-01', precision: 'month' });
    expect(parseDateValue('2026')).toEqual({ date: '2026-01-01', precision: 'year' });
  });

  it('rejects invalid dates', () => {
    expect(parseDateValue('2026-02-30')).toBeNull();
    expect(parseDateValue('2026:13:01 10:00:00')).toBeNull();
    expect(parseDateValue('not a date')).toBeNull();
  });
});

describe('filename and folder dates', () => {
  it('extracts compact camera filenames', () => {
    expect(extractFilenameDate('IMG_20260214_194200.jpg')).toMatchObject({
      date: '2026-02-14',
      source: 'filename',
      precision: 'day',
    });
  });

  it('extracts separated filename dates', () => {
    expect(extractFilenameDate('2026-03-28-green-room.png')).toMatchObject({
      date: '2026-03-28',
    });
  });

  it('does not invent dates', () => {
    expect(extractFilenameDate('quiet-harbour.png')).toBeNull();
    expect(extractFilenameDate('2026-13-01.png')).toBeNull();
  });

  it('extracts year/month folders', () => {
    expect(extractFolderDate('2025/04/april-study.png')).toMatchObject({
      date: '2025-04-01',
      precision: 'month',
      source: 'folder',
    });
    expect(extractFolderDate('Sketchbook Photos/2026/05/IMG_1.jpg')).toMatchObject({
      date: '2026-05-01',
    });
  });

  it('extracts year-only folders as a weak fallback', () => {
    expect(extractFolderDate('2026/singles/paper-moon.png')).toMatchObject({
      date: '2026-01-01',
      precision: 'year',
      source: 'folder',
    });
    expect(extractFolderDate('2025/04/april-study.png')).toMatchObject({
      date: '2025-04-01',
      precision: 'month',
    });
  });
});

describe('resolveDate', () => {
  const exif: DateCandidate = {
    date: '2026-05-12',
    source: 'exif',
    confidence: 0.95,
    precision: 'day',
  };
  const filename: DateCandidate = {
    date: '2026-05-10',
    source: 'filename',
    confidence: 0.8,
    precision: 'day',
  };
  const folder: DateCandidate = {
    date: '2025-04-01',
    source: 'folder',
    confidence: 0.65,
    precision: 'month',
  };

  it('prefers EXIF over filename', () => {
    const result = resolveDate({
      candidates: [filename, exif],
      birthtime: '2026-05-12',
      mtime: '2026-05-14',
    });
    expect(result).toMatchObject({ date: '2026-05-12', source: 'exif', precision: 'day' });
  });

  it('prefers an explicit filename date over copy-time filesystem dates', () => {
    const result = resolveDate({
      candidates: [filename],
      birthtime: '2026-12-05',
      mtime: '2026-12-05',
    });
    expect(result).toMatchObject({ date: '2026-05-10', source: 'filename' });
  });

  it('downgrades filesystem dates on a copied folder-dated file', () => {
    const result = resolveDate({
      candidates: [folder],
      birthtime: '2026-12-15',
      mtime: '2026-12-15',
    });
    expect(result).toMatchObject({ date: '2025-04-01', source: 'folder', precision: 'month' });
  });

  it('treats creation-after-modification as a copy and uses the modified time', () => {
    const result = resolveDate({
      candidates: [
        { date: '2026-12-01', source: 'birthtime', confidence: 0.6, precision: 'day' },
        { date: '2025-03-14', source: 'mtime', confidence: 0.35, precision: 'day' },
      ],
      birthtime: '2026-12-01',
      mtime: '2025-03-14',
    });
    expect(result).toMatchObject({ date: '2025-03-14', source: 'mtime', precision: 'day' });
    expect(result.confidence).toBeGreaterThanOrEqual(0.6);
  });

  it('returns unknown when everything is below the confidence floor', () => {
    const result = resolveDate({
      candidates: [],
      birthtime: '1989-06-01',
      mtime: '1989-06-02',
    });
    expect(result).toMatchObject({ date: null, source: 'unknown', precision: 'unknown' });
  });

  it('rejects future dates', () => {
    const result = resolveDate({
      candidates: [{ ...exif, date: '2099-01-01' }],
      now: new Date('2026-12-10T12:00:00Z'),
    });
    expect(result.date).toBeNull();
  });
});

describe('detectCapture', () => {
  it('detects camera photos', () => {
    expect(detectCapture({ make: 'FUJIFILM', model: 'X-T5' })).toMatchObject({
      isCapture: true,
      isScanner: false,
    });
  });

  it('detects scanners', () => {
    expect(detectCapture({ software: 'Epson Scan 2' })).toMatchObject({
      isCapture: true,
      isScanner: true,
    });
  });

  it('detects sketchbook folders', () => {
    expect(detectCapture({ relativePath: 'Sketchbook Photos/2026/05/IMG_1.jpg' })).toMatchObject({
      isCapture: true,
    });
  });

  it('leaves digital exports alone', () => {
    expect(detectCapture({ software: 'Procreate' })).toMatchObject({ isCapture: false });
  });
});
