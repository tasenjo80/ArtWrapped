import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@artwrapped/core': resolve('packages/core/src/index.ts'),
      '@artwrapped/config': resolve('packages/config/src/index.ts'),
      '@artwrapped/player': resolve('packages/player/src/index.ts'),
      '@artwrapped/scanner': resolve('packages/scanner/src/index.ts'),
      '@artwrapped/store': resolve('packages/store/src/index.ts'),
    },
  },
  test: {
    include: ['packages/**/*.test.ts', 'apps/**/*.test.ts'],
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
