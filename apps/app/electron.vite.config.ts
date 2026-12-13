import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

const root = resolve(__dirname, '../..');
const coreSrc = resolve(root, 'packages/core/src/index.ts');
const configSrc = resolve(root, 'packages/config/src/index.ts');
const playerSrc = resolve(root, 'packages/player/src/index.ts');
const playerStyles = resolve(root, 'packages/player/src/styles.css');
const scannerSrc = resolve(root, 'packages/scanner/src/index.ts');
const storeSrc = resolve(root, 'packages/store/src/index.ts');

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin({
        exclude: ['@artwrapped/core', '@artwrapped/config', '@artwrapped/scanner', '@artwrapped/store'],
      }),
    ],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          'scan-worker': resolve(__dirname, 'src/main/scan-worker.ts'),
        },
        external: ['node:sqlite'],
      },
    },
    resolve: {
      alias: {
        '@artwrapped/core': coreSrc,
        '@artwrapped/config': configSrc,
        '@artwrapped/scanner': scannerSrc,
        '@artwrapped/store': storeSrc,
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    plugins: [react()],
    resolve: {
      alias: {
        '@artwrapped/core': coreSrc,
        '@artwrapped/config': configSrc,
        '@artwrapped/player/styles.css': playerStyles,
        '@artwrapped/player': playerSrc,
      },
    },
  },
});
