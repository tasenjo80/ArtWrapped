import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const packageDir = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(packageDir, '../..');

export default defineConfig(({ mode }) => ({
  base:
    mode === 'development'
      ? '/'
      : (process.env.SITE_BASE ?? '/ArtWrapped/'),
  plugins: [react()],
  resolve: {
    alias: {
      '@artwrapped/core': resolve(root, 'packages/core/src/index.ts'),
      '@artwrapped/config': resolve(root, 'packages/config/src/index.ts'),
      '@artwrapped/player/styles.css': resolve(root, 'packages/player/src/styles.css'),
      '@artwrapped/player': resolve(root, 'packages/player/src/index.ts'),
    },
  },
}));
