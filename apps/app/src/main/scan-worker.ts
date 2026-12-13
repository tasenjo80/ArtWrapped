import type { AppConfig } from '@artwrapped/config';
import {
  scanLibraryIncremental,
  ScanCancelledError,
  type IncrementalSummary,
  type ScanProgress,
} from '@artwrapped/scanner';
import { openLibraryStore } from '@artwrapped/store';

interface StartMessage {
  type: 'start';
  roots: string[];
  config: AppConfig;
  thumbsDir: string;
  dbPath: string;
}

interface CancelMessage {
  type: 'cancel';
}

type WorkerMessage = StartMessage | CancelMessage;

const parentPort = process.parentPort;
if (!parentPort) throw new Error('Scan worker must run as an Electron utility process.');

let controller: AbortController | null = null;
let started = false;

async function runScan(message: StartMessage): Promise<void> {
  controller = new AbortController();
  const store = openLibraryStore(message.dbPath);
  let lastProgressAt = 0;
  let lastPhase = '';

  const onProgress = (progress: ScanProgress): void => {
    const now = Date.now();
    if (progress.phase !== lastPhase || now - lastProgressAt >= 100) {
      lastProgressAt = now;
      lastPhase = progress.phase;
      parentPort.postMessage({ type: 'progress', progress });
    }
  };

  try {
    const result = await scanLibraryIncremental({
      roots: message.roots,
      config: message.config,
      thumbsDir: message.thumbsDir,
      store,
      onProgress,
      signal: controller.signal,
    });
    parentPort.postMessage({
      type: 'done',
      summary: result.summary satisfies IncrementalSummary,
    });
  } catch (error) {
    if (error instanceof ScanCancelledError) {
      parentPort.postMessage({ type: 'cancelled' });
    } else {
      parentPort.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  } finally {
    store.close();
    controller = null;
    setImmediate(() => process.exit(0));
  }
}

parentPort.on('message', (event) => {
  const message = event.data as WorkerMessage;
  if (message.type === 'cancel') {
    controller?.abort();
    return;
  }
  if (message.type === 'start' && !started) {
    started = true;
    void runScan(message);
  }
});
