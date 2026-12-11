import type { ThemeConfig } from './schema';

export const playdate: ThemeConfig = {
  id: 'playdate',
  name: 'Playdate',
  colors: {
    bg: '#fbf3e7',
    surface: '#fffaf1',
    fg: '#2b241d',
    muted: '#786b5b',
    accent: '#f25f45',
  },
  fonts: {
    display: '"Fredoka", "Trebuchet MS", sans-serif',
    body: '"Inter", "Segoe UI", system-ui, sans-serif',
  },
  backdrop: {
    mode: 'solid',
    blur: 64,
    dim: 0.72,
  },
  artwork: {
    fit: 'contain',
    radius: 18,
    shadow: 0.16,
  },
  effects: {
    grain: 0.03,
    vignette: 0.05,
  },
  progress: 'dots',
};

export const galleryDark: ThemeConfig = {
  id: 'gallery-dark',
  name: 'Gallery Dark',
  colors: {
    bg: '#0d0c0b',
    surface: '#171513',
    fg: '#f2ede4',
    muted: '#9c9488',
    accent: '#e0a86b',
  },
  fonts: {
    display: '"Fraunces", Georgia, "Times New Roman", serif',
    body: '"Inter", "Segoe UI", system-ui, sans-serif',
  },
  backdrop: {
    mode: 'blur',
    blur: 48,
    dim: 0.42,
  },
  artwork: {
    fit: 'contain',
    radius: 6,
    shadow: 0.32,
  },
  effects: {
    grain: 0.05,
    vignette: 0.24,
  },
  progress: 'dots',
};

export const paper: ThemeConfig = {
  id: 'paper',
  name: 'Paper',
  colors: {
    bg: '#f3ede2',
    surface: '#e8dfd0',
    fg: '#211c17',
    muted: '#5f564a',
    accent: '#b84a2f',
  },
  fonts: {
    display: '"Fraunces", Georgia, "Times New Roman", serif',
    body: '"Inter", "Segoe UI", system-ui, sans-serif',
  },
  backdrop: {
    mode: 'blur',
    blur: 58,
    dim: 0.46,
  },
  artwork: {
    fit: 'contain',
    radius: 4,
    shadow: 0.18,
  },
  effects: {
    grain: 0.06,
    vignette: 0.14,
  },
  progress: 'dots',
};

export const builtInThemes: Record<string, ThemeConfig> = {
  [playdate.id]: playdate,
  [galleryDark.id]: galleryDark,
  [paper.id]: paper,
};

export function resolveTheme(theme: string | ThemeConfig): ThemeConfig {
  if (typeof theme === 'string') return builtInThemes[theme] ?? galleryDark;
  return theme;
}
