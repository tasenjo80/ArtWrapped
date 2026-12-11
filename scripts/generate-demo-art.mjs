import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import piexif from 'piexifjs';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../fixtures/demo-art');

const PALETTES = [
  ['#101820', '#e0a86b', '#f2ede4', '#8a5a44', '#1f2d3a'],
  ['#171426', '#b9a6d4', '#efe9f7', '#5e4c79', '#241e35'],
  ['#0f1c18', '#7fb08a', '#e8f0e9', '#416b52', '#182d24'],
  ['#1d1210', '#e07a6b', '#ffe9e2', '#94483e', '#2d1b18'],
  ['#0d1726', '#7aa2ff', '#e5ecff', '#4a6794', '#182a42'],
  ['#1a1710', '#d8b25c', '#f6efdc', '#8a6a32', '#2a2416'],
  ['#edf0e6', '#356859', '#1b211e', '#b7c9b8', '#d9e3d6'],
  ['#f2e8d8', '#b84a2f', '#241b16', '#d8b48f', '#e8d7bf'],
  ['#111111', '#f2ede4', '#e0a86b', '#6f675d', '#242220'],
  ['#141b22', '#8fc3c9', '#eaf4f4', '#527a80', '#20313a'],
];

const pieces = [
  { slug: 'first-light', year: 2026, month: 1, day: 4, scenario: 'exif', format: 'jpg', width: 1200, height: 1500, palette: 0 },
  { slug: 'cold-start', year: 2026, month: 1, day: 19, scenario: 'filename', format: 'png', width: 1600, height: 1100, palette: 4 },
  { slug: 'red-thread', year: 2026, month: 2, day: 7, scenario: 'exif', format: 'jpg', width: 1400, height: 1400, palette: 3 },
  { slug: 'paper-moon', year: 2026, month: 2, day: 26, scenario: 'birthtime', format: 'png', width: 1100, height: 1600, palette: 1 },
  { slug: 'quiet-harbour', year: 2026, month: 3, day: 12, scenario: 'exif', format: 'jpg', width: 1600, height: 1100, palette: 9 },
  { slug: 'green-room', year: 2026, month: 3, day: 28, scenario: 'filename', format: 'png', width: 1400, height: 1400, palette: 2 },
  { slug: 'soft-machines', year: 2026, month: 4, day: 9, scenario: 'exif', format: 'jpg', width: 1200, height: 1500, palette: 8 },
  { slug: 'night-bus', year: 2026, month: 5, day: 18, scenario: 'exif', format: 'jpg', width: 1600, height: 1100, palette: 4 },
  { slug: 'tidal', year: 2026, month: 6, day: 2, scenario: 'filename', format: 'png', width: 1100, height: 1600, palette: 9 },
  { slug: 'warm-static', year: 2026, month: 7, day: 21, scenario: 'exif', format: 'jpg', width: 1400, height: 1400, palette: 5 },
  { slug: 'blue-hour', year: 2026, month: 8, day: 8, scenario: 'folder', format: 'png', width: 1600, height: 1100, palette: 4 },
  { slug: 'field-notes', year: 2026, month: 9, day: 14, scenario: 'exif', format: 'jpg', width: 1200, height: 1500, palette: 2 },
  { slug: 'slow-bloom', year: 2026, month: 10, day: 3, scenario: 'filename', format: 'png', width: 1400, height: 1400, palette: 7 },
  { slug: 'almost-winter', year: 2026, month: 11, day: 23, scenario: 'exif', format: 'jpg', width: 1600, height: 1100, palette: 0 },
  { slug: 'last-page', year: 2026, month: 12, day: 6, scenario: 'filename', format: 'png', width: 1100, height: 1600, palette: 5 },

  { slug: 'snow-study', year: 2025, month: 1, day: 12, scenario: 'exif', format: 'jpg', width: 1200, height: 1500, palette: 6 },
  { slug: 'threadbare', year: 2025, month: 3, day: 5, scenario: 'filename', format: 'png', width: 1400, height: 1400, palette: 1 },
  { slug: 'april-study', year: 2025, month: 4, day: 20, scenario: 'folder', format: 'png', width: 1600, height: 1100, palette: 2 },
  { slug: 'heatwave', year: 2025, month: 6, day: 18, scenario: 'exif', format: 'jpg', width: 1400, height: 1400, palette: 3 },
  { slug: 'low-tide', year: 2025, month: 8, day: 9, scenario: 'filename', format: 'png', width: 1600, height: 1100, palette: 9 },
  { slug: 'amber', year: 2025, month: 10, day: 30, scenario: 'exif', format: 'jpg', width: 1200, height: 1500, palette: 5 },
  { slug: 'year-end', year: 2025, month: 12, day: 21, scenario: 'folder', format: 'png', width: 1400, height: 1400, palette: 8 },

  { slug: 'early-days', year: 2024, month: 2, day: 14, scenario: 'exif', format: 'jpg', width: 1200, height: 1500, palette: 1 },
  { slug: 'green-shoots', year: 2024, month: 5, day: 3, scenario: 'filename', format: 'png', width: 1400, height: 1400, palette: 2 },
  { slug: 'summer-static', year: 2024, month: 7, day: 27, scenario: 'exif', format: 'jpg', width: 1600, height: 1100, palette: 7 },
  { slug: 'learning-curve', year: 2024, month: 9, day: 9, scenario: 'folder', format: 'png', width: 1100, height: 1600, palette: 0 },
  { slug: 'first-portrait', year: 2024, month: 11, day: 2, scenario: 'exif', format: 'jpg', width: 1200, height: 1500, palette: 3 },
  { slug: 'recent-copy', year: 2025, month: 3, day: 14, scenario: 'mtime-copy', format: 'png', width: 1200, height: 1500, palette: 4 },

  { slug: 'sketchbook-may', year: 2026, month: 5, day: 12, scenario: 'camera', format: 'jpg', width: 1400, height: 1050, palette: 6 },
  { slug: 'sketchbook-august', year: 2026, month: 8, day: 3, scenario: 'camera', format: 'jpg', width: 1050, height: 1400, palette: 7 },
  { slug: 'sketchbook-october', year: 2026, month: 10, day: 21, scenario: 'camera', format: 'jpg', width: 1400, height: 1050, palette: 8 },
  { slug: 'sketchbook-december', year: 2026, month: 12, day: 2, scenario: 'camera', format: 'jpg', width: 1050, height: 1400, palette: 0 },
  { slug: 'sketchbook-renamed', year: 2026, month: 6, day: 18, scenario: 'camera-renamed', format: 'jpg', width: 1400, height: 1050, palette: 5 },

  { slug: 'scan-001', year: 2026, month: 4, day: 1, scenario: 'undated', format: 'png', width: 1200, height: 1500, palette: 1 },
  { slug: 'notes-page', year: 2026, month: 7, day: 1, scenario: 'undated', format: 'png', width: 1400, height: 1100, palette: 7 },

  { slug: 'first-portrait-copy', year: 2024, month: 11, day: 2, scenario: 'copy', format: 'jpg', width: 1200, height: 1500, palette: 3 },
];

const DUPLICATE_SOURCE = { slug: 'quiet-harbour', year: 2026, month: 3, day: 12, scenario: 'exif', format: 'jpg', width: 1600, height: 1100, palette: 9 };

function pad(value) {
  return String(value).padStart(2, '0');
}

function dayString(piece) {
  return `${piece.year}-${pad(piece.month)}-${pad(piece.day)}`;
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rngFor(value) {
  let state = hashString(value) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSvg(piece, index) {
  const { width, height } = piece;
  const palette = PALETTES[piece.palette % PALETTES.length];
  const [bgA, accent, light, muted, bgB] = palette;
  const random = rngFor(piece.slug);
  const min = Math.min(width, height);

  let blobs = '';
  for (let i = 0; i < 4; i += 1) {
    const cx = Math.round(random() * width);
    const cy = Math.round(random() * height);
    const r = Math.round(min * (0.14 + random() * 0.3));
    const fill = [accent, light, muted, bgB][i % 4];
    const opacity = (0.24 + random() * 0.3).toFixed(2);
    blobs += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" opacity="${opacity}" />`;
  }

  let paths = '';
  for (let i = 0; i < 3; i += 1) {
    const x1 = Math.round(random() * width);
    const y1 = Math.round(random() * height);
    const x2 = Math.round(random() * width);
    const y2 = Math.round(random() * height);
    const x3 = Math.round(random() * width);
    const y3 = Math.round(random() * height);
    const x4 = Math.round(random() * width);
    const y4 = Math.round(random() * height);
    const stroke = [accent, light, muted][i % 3];
    const strokeWidth = Math.round(min * (0.008 + random() * 0.02));
    const opacity = (0.4 + random() * 0.4).toFixed(2);
    paths += `<path d="M ${x1} ${y1} C ${x2} ${y2}, ${x3} ${y3}, ${x4} ${y4}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linecap="round" opacity="${opacity}" />`;
  }

  let lines = '';
  for (let i = 0; i < 6; i += 1) {
    const y = Math.round((i + 1) * (height / 7));
    const x = Math.round(random() * width * 0.25);
    const length = Math.round(width * (0.2 + random() * 0.55));
    lines += `<line x1="${x}" y1="${y}" x2="${x + length}" y2="${y}" stroke="${light}" stroke-width="${Math.max(1, Math.round(min * 0.002))}" opacity="${(0.05 + random() * 0.09).toFixed(2)}" />`;
  }

  const blockX = Math.round(width * (0.52 + random() * 0.18));
  const blockY = Math.round(height * (0.12 + random() * 0.2));
  const blockW = Math.round(width * (0.16 + random() * 0.16));
  const blockH = Math.round(height * (0.1 + random() * 0.2));
  const rotation = Math.round(-24 + random() * 48);

  const ringX = Math.round(width * (0.18 + random() * 0.3));
  const ringY = Math.round(height * (0.62 + random() * 0.22));
  const ringR = Math.round(min * (0.06 + random() * 0.1));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bgA}" />
      <stop offset="1" stop-color="${bgB}" />
    </linearGradient>
    <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="${Math.round(min * 0.055)}" />
    </filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)" />
  <g filter="url(#soft)" opacity="0.9">
    ${blobs}
  </g>
  <rect x="${blockX}" y="${blockY}" width="${blockW}" height="${blockH}" rx="${Math.round(min * 0.02)}" fill="${accent}" opacity="0.5" transform="rotate(${rotation} ${blockX + blockW / 2} ${blockY + blockH / 2})" />
  <circle cx="${ringX}" cy="${ringY}" r="${ringR}" fill="none" stroke="${light}" stroke-width="${Math.max(2, Math.round(min * 0.006))}" opacity="0.55" />
  <circle cx="${ringX + Math.round(ringR * 0.4)}" cy="${ringY - Math.round(ringR * 0.3)}" r="${Math.round(ringR * 0.18)}" fill="${accent}" opacity="0.8" />
  ${paths}
  ${lines}
  <rect x="0" y="0" width="${width}" height="${height}" fill="${index % 3 === 0 ? light : bgA}" opacity="0.03" />
</svg>`;
}

function fileStem(piece) {
  const date = dayString(piece);
  const mm = pad(piece.month);
  const dd = pad(piece.day);
  switch (piece.scenario) {
    case 'filename':
      return `${piece.year}-${mm}-${dd}-${piece.slug}`;
    case 'camera':
      return `IMG_${piece.year}${mm}${dd}_194200`;
    case 'undated':
      return piece.slug;
    default:
      return piece.slug;
  }
}

function relativeDir(piece) {
  const mm = pad(piece.month);
  switch (piece.scenario) {
    case 'camera':
      return path.join('Sketchbook Photos', String(piece.year), mm);
    case 'camera-renamed':
      return path.join('Sketchbook Photos', String(piece.year), mm);
    case 'undated':
      return 'undated';
    case 'birthtime':
      return path.join(String(piece.year), 'singles');
    case 'copy':
      return 'copied';
    case 'mtime-copy':
      return 'copied';
    default:
      return path.join(String(piece.year), mm);
  }
}

function exifDate(date) {
  return date.replaceAll('-', ':') + ' 18:00:00';
}

function addExif(jpeg, piece) {
  const zeroth = {};
  const exif = {};
  if (piece.scenario === 'camera' || piece.scenario === 'camera-renamed') {
    zeroth[piexif.ImageIFD.Make] = 'FUJIFILM';
    zeroth[piexif.ImageIFD.Model] = 'X-T5';
  } else {
    zeroth[piexif.ImageIFD.Software] = 'Procreate';
  }
  exif[piexif.ExifIFD.DateTimeOriginal] = exifDate(dayString(piece));
  const bytes = piexif.dump({ '0th': zeroth, Exif: exif });
  const dataUri = `data:image/jpeg;base64,${jpeg.toString('base64')}`;
  const inserted = piexif.insert(bytes, dataUri);
  return Buffer.from(inserted.split(',')[1], 'base64');
}

function expectedFor(piece) {
  const date = dayString(piece);
  switch (piece.scenario) {
    case 'exif':
    case 'copy':
      return { date, source: 'exif', precision: 'day', kind: 'made' };
    case 'mtime-copy':
      return { date, source: 'mtime', precision: 'day', kind: 'made' };
    case 'camera':
      return { date, source: 'exif', precision: 'day', kind: 'captured' };
    case 'camera-renamed':
      return { date, source: 'exif', precision: 'day', kind: 'captured' };
    case 'filename':
      return { date, source: 'filename', precision: 'day', kind: 'made' };
    case 'folder':
      return { date: `${piece.year}-${pad(piece.month)}-01`, source: 'folder', precision: 'month', kind: 'made' };
    case 'birthtime':
      return { date, source: 'birthtime', precision: 'day', kind: 'made' };
    case 'undated':
    default:
      return { date: null, source: 'unknown', precision: 'unknown', kind: 'unknown' };
  }
}

function timesFor(piece) {
  const date = dayString(piece);
  switch (piece.scenario) {
    case 'folder':
      return { creation: '2026-12-15 12:00:00', modified: '2026-12-15 12:05:00' };
    case 'copy':
      return { creation: '2026-12-06 10:00:00', modified: '2026-12-06 10:01:00' };
    case 'mtime-copy':
      return { creation: '2026-12-01 09:00:00', modified: `${date} 18:00:00` };
    case 'undated':
      return { creation: '1989-06-01 12:00:00', modified: '1989-06-01 12:00:00' };
    default:
      return { creation: `${date} 18:00:00`, modified: `${date} 20:00:00` };
  }
}

async function main() {
  await fs.rm(ROOT, { recursive: true, force: true });
  await fs.mkdir(ROOT, { recursive: true });

  const manifest = [];
  const times = [];

  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index];
    const dir = path.join(ROOT, relativeDir(piece));
    await fs.mkdir(dir, { recursive: true });
    const ext = piece.format === 'jpg' ? 'jpg' : 'png';
    const fileName = `${fileStem(piece)}.${ext}`;
    const outPath = path.join(dir, fileName);
    const svg = Buffer.from(makeSvg(piece, index));
    const image = sharp(svg);
    let buffer = ext === 'jpg'
      ? await image.jpeg({ quality: 84, chromaSubsampling: '4:4:4' }).toBuffer()
      : await image.png({ compressionLevel: 9 }).toBuffer();

    const wantsExif = ['exif', 'camera', 'camera-renamed', 'copy'].includes(piece.scenario);
    if (wantsExif) buffer = addExif(buffer, piece);
    await fs.writeFile(outPath, buffer);

    const relative = path.relative(ROOT, outPath).replaceAll('\\', '/');
    const expected = expectedFor(piece);
    manifest.push({
      path: relative,
      note: piece.scenario,
      expected: {
        date: expected.date,
        source: expected.source,
        precision: expected.precision,
        kind: expected.kind,
        excluded: false,
        indexed: true,
      },
    });
    times.push({ path: relative, ...timesFor(piece) });
  }

  // A byte-identical duplicate: the scanner should keep one and exclude the copy.
  const duplicateDir = path.join(ROOT, 'duplicates');
  await fs.mkdir(duplicateDir, { recursive: true });
  const sourceRel = path.join(
    String(DUPLICATE_SOURCE.year),
    pad(DUPLICATE_SOURCE.month),
    `${DUPLICATE_SOURCE.slug}.jpg`,
  );
  const duplicateRel = 'duplicates/quiet-harbour-copy.jpg';
  await fs.copyFile(path.join(ROOT, sourceRel), path.join(ROOT, duplicateRel));
  manifest.push({
    path: duplicateRel,
    note: 'exact duplicate',
    expected: {
      date: dayString(DUPLICATE_SOURCE),
      source: 'exif',
      precision: 'day',
      kind: 'made',
      excluded: true,
      indexed: true,
    },
  });
  times.push({
    path: duplicateRel,
    creation: '2026-12-07 10:00:00',
    modified: '2026-12-07 10:01:00',
  });

  // A tiny file that should be skipped by the minimum-size rule.
  const tinyDir = path.join(ROOT, 'tiny');
  await fs.mkdir(tinyDir, { recursive: true });
  await sharp({
    create: {
      width: 120,
      height: 120,
      channels: 3,
      background: '#2b2420',
    },
  })
    .png()
    .toFile(path.join(tinyDir, 'icon.png'));
  manifest.push({
    path: 'tiny/icon.png',
    note: 'below minLongEdge',
    expected: {
      date: null,
      source: 'unknown',
      precision: 'unknown',
      kind: 'unknown',
      excluded: false,
      indexed: false,
    },
  });
  times.push({
    path: 'tiny/icon.png',
    creation: '2026-12-01 09:00:00',
    modified: '2026-12-01 09:00:00',
  });

  await fs.writeFile(
    path.join(ROOT, 'manifest.json'),
    `${JSON.stringify({ version: 1, pieces: manifest }, null, 2)}\n`,
  );
  await fs.writeFile(
    path.join(ROOT, 'README.md'),
    `# Demo art library

Generated by \`npm run fixtures\` (\`scripts/generate-demo-art.mjs\`). Do not hand-edit the images.

- \`manifest.json\` lists each generated file and the date/source/kind the scanner should produce. The scanner integration test reads it.
- The images are abstract placeholders, not real artwork.
- \`.fixture-times.json\` is a generator-side record of intended filesystem timestamps; it is committed so \`npm test\` can restore the copy/birthtime cases without regenerating images.

The library exercises:

- EXIF dates (with Procreate software tag)
- filename dates
- year/month folders
- filesystem birthtime
- camera photos in \`Sketchbook Photos/\` (captured)
- a copied file with old EXIF and recent filesystem times
- an exact duplicate (excluded by the scanner)
- undated pieces (filesystem dates set before 1990)
- a file below the minimum long edge (skipped)

Windows is required for fully deterministic birthtime/undated fixtures because the generator uses PowerShell to set creation times. On other platforms, run the generator and expect those two cases to be environment-dependent.
`,
  );
  await fs.writeFile(
    path.join(ROOT, '.fixture-times.json'),
    `${JSON.stringify(times, null, 2)}\n`,
  );

  if (process.platform === 'win32') {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        path.join(__dirname, 'apply-demo-times.ps1'),
        '-Root',
        ROOT,
      ],
      { stdio: 'inherit' },
    );
  } else {
    for (const entry of times) {
      const full = path.join(ROOT, entry.path);
      const modified = new Date(entry.modified.replace(' ', 'T'));
      await fs.utimes(full, modified, modified);
    }
  }

  console.log(`Generated ${pieces.length + 2} demo files in ${ROOT}`);
  console.log(`Indexed pieces: ${manifest.filter((entry) => entry.expected.indexed).length}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
