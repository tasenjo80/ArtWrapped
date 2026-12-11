export interface CaptureSignals {
  make?: string | null;
  model?: string | null;
  software?: string | null;
  relativePath?: string;
  folderHints?: string[];
}

export interface CaptureDetection {
  isCapture: boolean;
  isScanner: boolean;
  camera: string | null;
  reason: string | null;
}

const SCANNER_PATTERN =
  /scanner|scan\b|epson|canoscan|canon scan|silverfast|vuescan|nikon scan|wia|twain/i;

/**
 * Camera photos and scans carry a capture date, not necessarily a creation date.
 * Detection is a hint for the sketchbook policy; it never hard-deletes a file.
 */
export function detectCapture(signals: CaptureSignals): CaptureDetection {
  const make = signals.make?.trim() ?? '';
  const model = signals.model?.trim() ?? '';
  const software = signals.software?.trim() ?? '';
  const camera = [make, model].filter(Boolean).join(' ').trim() || null;

  const path = (signals.relativePath ?? '').toLowerCase();
  const hints = (signals.folderHints ?? ['sketchbook', 'sketch book', 'photos of art', 'scans', 'camera']).map(
    (hint) => hint.toLowerCase(),
  );
  const folderHint = hints.find((hint) => hint && path.includes(hint)) ?? null;

  const isScanner = SCANNER_PATTERN.test(software) || SCANNER_PATTERN.test(model);
  const hasCamera = Boolean(camera) && !isScanner;
  const isCapture = hasCamera || isScanner || Boolean(folderHint);

  let reason: string | null = null;
  if (isScanner) reason = 'Scanner metadata';
  else if (hasCamera) reason = `Camera metadata${camera ? ` (${camera})` : ''}`;
  else if (folderHint) reason = `Folder hint (${folderHint})`;

  return { isCapture, isScanner, camera, reason };
}
