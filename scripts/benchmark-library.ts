import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import sharp from 'sharp';
import { parseConfig } from '@artwrapped/config';
import type { LibraryIndex } from '@artwrapped/core';
import { scanLibrary, scanLibraryIncremental } from '@artwrapped/scanner';
import { openLibraryStore } from '@artwrapped/store';

const WIDTH = 1200;
const HEIGHT = 1500;
const GENERATION_CONCURRENCY = 4;

const { values } = parseArgs({
  options: {
    counts: { type: 'string', default: '500' },
    'out-dir': { type: 'string', default: 'docs/benchmarks' },
    'changed-percent': { type: 'string', default: '5' },
    engine: { type: 'string', default: 'baseline' },
    keep: { type: 'boolean', default: false },
  },
});

const counts = String(values.counts)
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isInteger(value) && value > 0);

if (counts.length === 0) {
  throw new Error('Pass at least one positive file count, e.g. --counts 500,2000');
}

const rawChangedPercent = Number(values['changed-percent'] ?? 5);
const changedPercent = Number.isFinite(rawChangedPercent)
  ? Math.min(100, Math.max(0, rawChangedPercent))
  : 5;
const outDir = path.resolve(String(values['out-dir']));
const keep = Boolean(values.keep);
const engine = String(values.engine ?? 'baseline');
if (engine !== 'baseline' && engine !== 'incremental') {
  throw new Error(`Unknown engine "${engine}"; use baseline or incremental.`);
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

function formatMs(value: number): string {
  if (value < 1000) return `${Math.round(value)} ms`;
  if (value < 60_000) return `${(value / 1000).toFixed(1)} s`;
  return `${(value / 60_000).toFixed(1)} min`;
}

function mb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function mulberry32(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hsl(random: () => number, lightnessMin: number, lightnessMax: number): string {
  const hue = Math.floor(random() * 360);
  const saturation = 24 + Math.floor(random() * 52);
  const lightness =
    lightnessMin + Math.floor(random() * (lightnessMax - lightnessMin));
  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}

function makeSvg(seed: number): string {
  const random = mulberry32(seed);
  const shapes: string[] = [];
  const count = 7 + Math.floor(random() * 6);

  for (let index = 0; index < count; index += 1) {
    const kind = random();
    const fill = hsl(random, 22, 82);
    const opacity = (0.25 + random() * 0.7).toFixed(2);
    const x = Math.floor(random() * WIDTH);
    const y = Math.floor(random() * HEIGHT);
    const w = 80 + Math.floor(random() * 620);
    const h = 60 + Math.floor(random() * 720);

    if (kind < 0.45) {
      shapes.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.floor(
          random() * 48,
        )}" fill="${fill}" opacity="${opacity}" transform="rotate(${Math.floor(
          random() * 40 - 20,
        )} ${x + w / 2} ${y + h / 2})"/>`,
      );
    } else if (kind < 0.75) {
      shapes.push(
        `<circle cx="${x}" cy="${y}" r="${Math.floor(
          40 + random() * 260,
        )}" fill="${fill}" opacity="${opacity}"/>`,
      );
    } else {
      const x2 = Math.floor(random() * WIDTH);
      const y2 = Math.floor(random() * HEIGHT);
      shapes.push(
        `<path d="M ${x} ${y} Q ${x + w / 2} ${y - h / 2} ${x2} ${y2}" fill="none" stroke="${fill}" stroke-width="${Math.floor(
          8 + random() * 42,
        )}" opacity="${opacity}" stroke-linecap="round"/>`,
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
    <rect width="${WIDTH}" height="${HEIGHT}" fill="${hsl(random, 8, 24)}"/>
    ${shapes.join('')}
  </svg>`;
}

function makeNoiseBuffer(width: number, height: number): Buffer {
  const data = Buffer.alloc(width * height * 3);
  for (let index = 0; index < data.length; index += 1) {
    const value = 84 + Math.floor(Math.random() * 88);
    data[index] = value;
  }
  return data;
}

async function writeSyntheticImage(
  root: string,
  index: number,
  noise: Buffer,
): Promise<number> {
  const random = mulberry32(index + 1);
  const year = 2024 + (index % 3);
  const month = pad(1 + (index % 12));
  const dir = path.join(root, String(year), month);
  const file = path.join(dir, `piece-${pad(index, 5)}.jpg`);

  await fs.mkdir(dir, { recursive: true });
  await sharp({
    create: {
      width: WIDTH,
      height: HEIGHT,
      channels: 3,
      background: hsl(random, 10, 30),
    },
  })
    .composite([
      { input: Buffer.from(makeSvg(index + 1)) },
      {
        input: noise,
        raw: { width: WIDTH, height: HEIGHT, channels: 3 },
        blend: 'overlay',
      },
    ])
    .jpeg({ quality: 82 })
    .toFile(file);

  const stat = await fs.stat(file);
  return stat.size;
}

async function generateLibrary(
  root: string,
  count: number,
  noise: Buffer,
): Promise<{ bytes: number; durationMs: number }> {
  const started = performance.now();
  let next = 0;
  let bytes = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = next;
      next += 1;
      if (index >= count) return;
      bytes += await writeSyntheticImage(root, index, noise);
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(GENERATION_CONCURRENCY, Math.max(1, count)) },
      () => worker(),
    ),
  );

  return {
    bytes,
    durationMs: performance.now() - started,
  };
}

interface ScanTiming {
  label: string;
  durationMs: number;
  indexed: number;
  excluded: number;
  duplicate: number;
  undated: number;
  captures: number;
  peakRssBytes: number;
  maxRssBytes: number;
  heapUsedBytes: number;
  loopP50Ms: number;
  loopP99Ms: number;
  loopMaxMs: number;
  indexBytes: number;
}

async function timedScan(
  label: string,
  run: () => Promise<LibraryIndex>,
): Promise<ScanTiming> {
  const histogram = monitorEventLoopDelay({ resolution: 20 });
  histogram.enable();

  let peakRss = process.memoryUsage().rss;
  const sampler = setInterval(() => {
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }, 100);
  sampler.unref();

  const started = performance.now();
  const index = await run();
  const durationMs = performance.now() - started;

  clearInterval(sampler);
  histogram.disable();

  const json = JSON.stringify(index);
  return {
    label,
    durationMs,
    indexed: index.artworks.length,
    excluded: index.artworks.filter((artwork) => artwork.excluded).length,
    duplicate: index.artworks.filter((artwork) => artwork.duplicateOf).length,
    undated: index.artworks.filter((artwork) => !artwork.date).length,
    captures: index.artworks.filter((artwork) => artwork.isCapture).length,
    peakRssBytes: peakRss,
    maxRssBytes: process.resourceUsage().maxRSS * 1024,
    heapUsedBytes: process.memoryUsage().heapUsed,
    loopP50Ms: histogram.percentile(50) / 1e6,
    loopP99Ms: histogram.percentile(99) / 1e6,
    loopMaxMs: histogram.max / 1e6,
    indexBytes: Buffer.byteLength(json),
  };
}

async function thumbStats(
  thumbsDir: string,
): Promise<{ files: number; bytes: number }> {
  let files = 0;
  let bytes = 0;
  const entries = await fs.readdir(thumbsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const stat = await fs.stat(path.join(thumbsDir, entry.name));
    files += 1;
    bytes += stat.size;
  }
  return { files, bytes };
}

async function touchSubset(
  root: string,
  count: number,
  noise: Buffer,
): Promise<number> {
  const changed = Math.max(1, Math.round((count * changedPercent) / 100));
  for (let index = 0; index < changed; index += 1) {
    const year = 2024 + (index % 3);
    const month = pad(1 + (index % 12));
    const file = path.join(
      root,
      String(year),
      month,
      `piece-${pad(index, 5)}.jpg`,
    );
    const random = mulberry32(index + 9001);
    await sharp({
      create: {
        width: WIDTH,
        height: HEIGHT,
        channels: 3,
        background: hsl(random, 12, 32),
      },
    })
      .composite([
        { input: Buffer.from(makeSvg(index + 9001)) },
        {
          input: noise,
          raw: { width: WIDTH, height: HEIGHT, channels: 3 },
          blend: 'overlay',
        },
      ])
      .jpeg({ quality: 82 })
      .toFile(file);
  }
  return changed;
}

function markdownReport(
  count: number,
  engine: 'baseline' | 'incremental',
  report: {
    generatedAt: string;
    machine: {
      platform: string;
      release: string;
      cpu: string;
      cores: number;
      totalMemoryBytes: number;
    };
    runtime: { node: string; app: string };
    source: { bytes: number; durationMs: number };
    scenarios: ScanTiming[];
    thumbs: { files: number; bytes: number };
    changedFiles: number;
  },
): string {
  const rows = report.scenarios
    .map(
      (scenario) =>
        `| ${scenario.label} | ${scenario.indexed} | ${formatMs(
          scenario.durationMs,
        )} | ${(scenario.durationMs / Math.max(1, scenario.indexed)).toFixed(
          0,
        )} ms | ${mb(scenario.peakRssBytes)} | ${scenario.loopP99Ms.toFixed(
          0,
        )} ms |`,
    )
    .join('\n');

  return `# ${engine === 'incremental' ? 'v0.3 incremental' : 'v0.2'} library baseline — ${count} files

Generated ${report.generatedAt} on ${report.machine.platform} ${report.machine.release}.

- Node ${report.runtime.node} · app ${report.runtime.app}
- Benchmark runs under system Node; packaged Electron 45 uses Node 24.23.
- ${report.machine.cpu} · ${report.machine.cores} cores · ${mb(
    report.machine.totalMemoryBytes,
  )} RAM
- Synthetic JPEGs: ${WIDTH}×${HEIGHT}, ${mb(report.source.bytes)} total, generated in ${formatMs(
    report.source.durationMs,
  )}
- Thumbnails: ${report.thumbs.files} files, ${mb(report.thumbs.bytes)} total
- Changed subset: ${report.changedFiles} files

| Scenario | Indexed | Time | Per file | Peak RSS | Loop p99 |
|---|---:|---:|---:|---:|---:|
${rows}

## Notes

- ${
    engine === 'incremental'
      ? 'The incremental scanner uses the SQLite store, stat fast path and content-hash verification.'
      : 'The v0.2 scanner has no incremental path. “Warm thumbs” is a full re-read with thumbnails already cached, not an incremental rescan.'
  }
- “Changed subset” rewrites ${report.changedFiles} files before the ${engine === 'incremental' ? 'incremental' : 'full'} rescan.
- Source images are synthetic and unique to avoid content-hash deduplication. They have no EXIF; date resolution falls through to folder/filename/file times.
- Times are wall-clock on the benchmark machine, not a CI guarantee.
`;
}

async function runCount(count: number): Promise<void> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'artwrapped-bench-'));
  const thumbsDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'artwrapped-bench-thumbs-'),
  );
  const storeDir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'artwrapped-bench-store-'),
  );
  const store =
    engine === 'incremental'
      ? openLibraryStore(path.join(storeDir, 'library.sqlite'))
      : null;

  try {
    const noise = makeNoiseBuffer(WIDTH, HEIGHT);
    console.log(`\nGenerating ${count} synthetic images in ${root}`);
    const source = await generateLibrary(root, count, noise);
    console.log(`Generated ${mb(source.bytes)} in ${formatMs(source.durationMs)}`);

    const config = parseConfig({
      library: { roots: [{ path: root }] },
      photos: { sketchbook: 'capture-date' },
    });

    const runScan = async (): Promise<LibraryIndex> => {
      if (store) {
        const result = await scanLibraryIncremental({
          roots: [root],
          config,
          thumbsDir,
          store,
        });
        return result.index;
      }
      return scanLibrary({ rootPath: root, config, thumbsDir });
    };

    console.log(`Cold scan (${engine})…`);
    const cold = await timedScan('Cold', runScan);

    console.log(`Warm scan (${engine})…`);
    const warm = await timedScan(
      engine === 'incremental' ? 'Warm incremental' : 'Warm thumbs',
      runScan,
    );

    const changedFiles = await touchSubset(root, count, noise);
    console.log(`Changed ${changedFiles} files, rescanning…`);
    const changed = await timedScan(`Changed ${changedFiles} files`, runScan);

    const thumbs = await thumbStats(thumbsDir);
    const appVersion = JSON.parse(
      await fs.readFile(path.resolve('package.json'), 'utf8'),
    ).version as string;
    const cpus = os.cpus();
    const report = {
      engine,
      generatedAt: new Date().toISOString(),
      machine: {
        platform: process.platform,
        release: os.release(),
        cpu: cpus[0]?.model ?? 'unknown CPU',
        cores: cpus.length,
        totalMemoryBytes: os.totalmem(),
      },
      runtime: {
        node: process.versions.node,
        app: appVersion,
      },
      count,
      source,
      changedFiles,
      thumbs,
      scenarios: [cold, warm, changed],
    };

    await fs.mkdir(outDir, { recursive: true });
    const base = path.join(
      outDir,
      `${engine === 'incremental' ? 'v0.3-incremental' : 'v0.2-baseline'}-${count}`,
    );
    await fs.writeFile(`${base}.json`, `${JSON.stringify(report, null, 2)}\n`);
    await fs.writeFile(`${base}.md`, markdownReport(count, engine, report));

    console.log(`\n${markdownReport(count, engine, report)}`);
    console.log(`Wrote ${base}.json and ${base}.md`);

    if (keep) {
      console.log(`Kept benchmark files:\n  ${root}\n  ${thumbsDir}`);
    }
  } finally {
    store?.close();
    if (!keep) {
      await fs.rm(root, { recursive: true, force: true });
      await fs.rm(thumbsDir, { recursive: true, force: true });
      await fs.rm(storeDir, { recursive: true, force: true });
    }
  }
}

for (const count of counts) {
  await runCount(count);
}
