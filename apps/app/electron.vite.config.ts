import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';

const root = resolve(__dirname, '../..');
const coreSrc = resolve(root, 'packages/core/src/index.ts');
const configSrc = resolve(root, 'packages/config/src/index.ts');
const playerSrc = resolve(root, 'packages/player/src/index.ts');
const playerStyles = resolve(root, 'packages/player/src/styles.css');
const scannerSrc = resolve(root, 'packages/scanner/src/index.ts');
const storeSrc = resolve(root, 'packages/store/src/index.ts');

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' artwrapped: data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' artwrapped: blob:",
].join('; ');

const DEVELOPMENT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' artwrapped: data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws://localhost:* http://localhost:* ws://127.0.0.1:* http://127.0.0.1:*",
  "media-src 'self' artwrapped: blob:",
].join('; ');

function cspPlugin(development: boolean): Plugin {
  return {
    name: 'artwrapped-csp',
    transformIndexHtml(html) {
      return html.replace(
        '__ARTWRAPPED_CSP__',
        development ? DEVELOPMENT_CSP : PRODUCTION_CSP,
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const development = mode === 'development';

  return {
    main: {
      plugins: [
        externalizeDepsPlugin({
          exclude: [
            '@artwrapped/core',
            '@artwrapped/config',
            '@artwrapped/scanner',
            '@artwrapped/store',
          ],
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
      plugins: [react(), cspPlugin(development)],
      resolve: {
        alias: {
          '@artwrapped/core': coreSrc,
          '@artwrapped/config': configSrc,
          '@artwrapped/player/styles.css': playerStyles,
          '@artwrapped/player': playerSrc,
        },
      },
    },
  };
});
