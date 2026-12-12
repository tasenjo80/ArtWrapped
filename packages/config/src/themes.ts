import type { ThemeConfig } from './schema';

const display = '"Bricolage Grotesque Variable", "Trebuchet MS", sans-serif';
const body = '"Instrument Sans Variable", "Segoe UI", system-ui, sans-serif';
const mono = '"DM Mono", Consolas, monospace';

export const studioDay: ThemeConfig = {
  id: 'studio-day',
  name: 'Studio Day',
  colors: {
    bg: '#ecece4',
    surface: '#f8f8f3',
    fg: '#1d1d19',
    muted: '#5f5a51',
    accent: '#cf3f2e',
  },
  fonts: { display, body, mono },
  backdrop: {
    mode: 'solid',
    blur: 64,
    dim: 0.62,
  },
  artwork: {
    fit: 'contain',
    radius: 14,
    shadow: 0.14,
  },
  effects: {
    grain: 0.04,
    vignette: 0.04,
  },
  progress: 'dots',
};

export const galleryPaper: ThemeConfig = {
  id: 'gallery-paper',
  name: 'Gallery Paper',
  colors: {
    bg: '#e8e9e2',
    surface: '#f6f7f1',
    fg: '#20221e',
    muted: '#5c615a',
    accent: '#2f6d64',
  },
  fonts: { display, body, mono },
  backdrop: {
    mode: 'blur',
    blur: 58,
    dim: 0.52,
  },
  artwork: {
    fit: 'contain',
    radius: 4,
    shadow: 0.18,
  },
  effects: {
    grain: 0.045,
    vignette: 0.1,
  },
  progress: 'bar',
};

export const nightStudio: ThemeConfig = {
  id: 'night-studio',
  name: 'Night Studio',
  colors: {
    bg: '#171512',
    surface: '#201d19',
    fg: '#f1ece1',
    muted: '#a79d8d',
    accent: '#ec6a4f',
  },
  fonts: { display, body, mono },
  backdrop: {
    mode: 'blur',
    blur: 48,
    dim: 0.46,
  },
  artwork: {
    fit: 'contain',
    radius: 10,
    shadow: 0.3,
  },
  effects: {
    grain: 0.055,
    vignette: 0.22,
  },
  progress: 'dots',
};

/** Old IDs remain valid for existing configs and shared URLs. */
export const THEME_ALIASES: Record<string, string> = {
  playdate: 'studio-day',
  paper: 'gallery-paper',
  'gallery-dark': 'night-studio',
};

export const builtInThemes: Record<string, ThemeConfig> = {
  [studioDay.id]: studioDay,
  [galleryPaper.id]: galleryPaper,
  [nightStudio.id]: nightStudio,
};

export function canonicalThemeId(id: string): string {
  return THEME_ALIASES[id] ?? id;
}

export function resolveTheme(theme: string | ThemeConfig): ThemeConfig {
  if (typeof theme === 'string') {
    return builtInThemes[canonicalThemeId(theme)] ?? studioDay;
  }
  return theme;
}
