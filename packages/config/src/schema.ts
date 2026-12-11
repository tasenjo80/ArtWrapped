import { z } from 'zod';
import { DATE_SOURCES, STAT_IDS } from '@artwrapped/core';

export const sketchbookPolicySchema = z.enum([
  'exclude',
  'include',
  'capture-date',
]);

export type SketchbookPolicy = z.infer<typeof sketchbookPolicySchema>;

export const themeSchema = z.object({
  id: z.string(),
  name: z.string(),
  colors: z.object({
    bg: z.string(),
    surface: z.string(),
    fg: z.string(),
    muted: z.string(),
    accent: z.string(),
  }),
  fonts: z.object({
    display: z.string(),
    body: z.string(),
    mono: z.string().default('"DM Mono", Consolas, monospace'),
  }),
  backdrop: z.object({
    mode: z.enum(['blur', 'solid', 'gradient', 'none']),
    blur: z.number().min(0).max(120),
    dim: z.number().min(0).max(1),
  }),
  artwork: z.object({
    fit: z.enum(['contain', 'cover']),
    radius: z.number().min(0).max(48),
    shadow: z.number().min(0).max(1),
  }),
  effects: z.object({
    grain: z.number().min(0).max(1),
    vignette: z.number().min(0).max(1),
  }),
  progress: z.enum(['dots', 'bar', 'none']),
});

export type ThemeConfig = z.infer<typeof themeSchema>;

const rootSchema = z.object({
  path: z.string().min(1),
  label: z.string().optional(),
  photos: z
    .object({
      sketchbook: sketchbookPolicySchema.optional(),
    })
    .optional(),
});

export type LibraryRoot = z.infer<typeof rootSchema>;

export const configSchema = z.object({
  version: z.literal(1),
  library: z.object({
    roots: z.array(rootSchema),
    include: z.array(z.string()),
    exclude: z.array(z.string()),
    recursive: z.boolean(),
    followSymlinks: z.boolean(),
    minLongEdge: z.number().int().positive(),
    maxFileMB: z.number().positive(),
    includeHidden: z.boolean(),
    duplicates: z.enum(['best', 'all', 'first']),
    screenshots: z.enum(['include', 'exclude', 'auto']),
  }),
  photos: z.object({
    sketchbook: sketchbookPolicySchema,
    detectCamera: z.boolean(),
    folderHints: z.array(z.string()),
    includeInStats: z.boolean(),
  }),
  dating: z.object({
    priority: z.array(z.enum(DATE_SOURCES)),
    minConfidence: z.number().min(0).max(1),
    unknown: z.enum(['show', 'hide', 'separate-chapter']),
    timezone: z.enum(['local', 'exif-offset', 'fixed']),
    fixedTimezone: z.string().nullable(),
    creativeYearStartMonth: z.number().int().min(1).max(12),
    filenamePatterns: z.array(z.string()),
    folderPatterns: z.array(z.string()),
    allowFutureDates: z.boolean(),
  }),
  show: z.object({
    year: z.union([z.literal('latest'), z.number().int()]),
    chapters: z.enum(['month', 'quarter', 'season', 'none', 'custom']),
    maxPieces: z.number().int().min(0),
    sampling: z.enum(['proportional', 'even', 'random', 'first']),
    seed: z.union([z.literal('auto'), z.number().int(), z.string()]),
    order: z.enum(['chronological', 'shuffle']),
    includeUndated: z.boolean(),
    includeCaptured: z.boolean(),
  }),
  scenes: z.object({
    intro: z.boolean(),
    chapter: z.boolean(),
    stats: z.array(z.enum(STAT_IDS)),
    compare: z.boolean(),
    outro: z.boolean(),
  }),
  copy: z.object({
    artistName: z.string(),
    showTitle: z.string(),
    intro: z.string(),
    outro: z.string(),
    locale: z.string(),
    dateFormat: z.string(),
  }),
  playback: z.object({
    artSeconds: z.number().min(1).max(30),
    statSeconds: z.number().min(1).max(30),
    chapterSeconds: z.number().min(1).max(30),
    introSeconds: z.number().min(1).max(30),
    outroSeconds: z.number().min(1).max(30),
    transition: z.enum(['fade', 'cut', 'slide', 'zoom']),
    kenBurns: z.number().min(0).max(1),
    speedOptions: z.array(z.number().positive()).min(1),
    loop: z.boolean(),
    autoplay: z.boolean(),
    showControls: z.boolean(),
    progress: z.enum(['dots', 'bar', 'none']),
    preload: z.number().int().min(1).max(5),
    reducedMotion: z.enum(['auto', 'on', 'off']),
  }),
  theme: z.union([z.string(), themeSchema]),
  audio: z.object({
    file: z.string().nullable(),
    volume: z.number().min(0).max(1),
    fadeSeconds: z.number().min(0).max(10),
    muteDefault: z.boolean(),
  }),
  network: z.object({
    offlineMode: z.boolean(),
    checkForUpdates: z.boolean(),
    updateChannel: z.enum(['stable', 'beta']),
    telemetry: z.boolean(),
    telemetryEndpoint: z.string().url().nullable(),
  }),
});

export type AppConfig = z.infer<typeof configSchema>;
export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[]
    ? T[K]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};
