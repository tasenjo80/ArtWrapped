import type { ArtwrappedApi } from './ipc';

declare global {
  interface Window {
    artwrapped: ArtwrappedApi;
  }
}

export {};
