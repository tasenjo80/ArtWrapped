import type { ThemeConfig } from './schema';

const display = '"Bricolage Grotesque Variable", "Trebuchet MS", sans-serif';
const body = '"Instrument Sans Variable", "Segoe UI", system-ui, sans-serif';
const mono = '"DM Mono", Consolas, monospace';

export const studioDay: ThemeConfig = {
  id: 'studio-day',
  name: 'Studio Day',
  colors: {
    bg: '#f6eedf',
    surface: '#fffaf1',
    fg: '#241f1a',
    muted: '#6f6253',
    accent: '#e85d44',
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
    bg: '#f1eee6',
    surface: '#faf7ef',
    fg: '#25231f',
    muted: '#6b655a',
    accent: '#2a7f74',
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
    bg: '#161513',
    surface: '#211e1a',
    fg: '#f4ede2',
    muted: '#a79b8b',
    accent: '#ff6b4a',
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
