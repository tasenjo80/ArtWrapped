import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { parseConfig } from '@artwrapped/config';
import { summarizeLibrary } from '@artwrapped/core';
import { scanLibrary } from '@artwrapped/scanner';

const fixtureRoot = path.resolve('fixtures/demo-art');
const siteDemoDir = path.resolve('apps/site/public/demo');
const artDir = path.join(siteDemoDir, 'art');

async function main(): Promise<void> {
  const thumbsDir = await fs.mkdtemp(path.join(os.tmpdir(), 'artwrapped-demo-thumbs-'));
  const config = parseConfig({
    library: { roots: [{ path: fixtureRoot }] },
    photos: { sketchbook: 'capture-date' },
  });

  try {
    const index = await scanLibrary({ rootPath: fixtureRoot, config, thumbsDir });
    await fs.rm(siteDemoDir, { recursive: true, force: true });
    await fs.mkdir(artDir, { recursive: true });

    const copied = new Set<string>();
    for (const artwork of index.artworks) {
      if (copied.has(artwork.contentHash)) continue;
      copied.add(artwork.contentHash);
      const target = path.join(artDir, `${artwork.contentHash}.webp`);
      await sharp(artwork.path, { failOn: 'none' })
        .rotate()
        .resize(2000, 2000, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 86, effort: 4 })
        .toFile(target);
    }

    const artworks = index.artworks.map((artwork) => ({
      ...artwork,
      path: '',
      rootPath: '',
      image: `demo/art/${artwork.contentHash}.webp`,
    }));

    const summary = summarizeLibrary(index.artworks);
    const bySource: Record<string, number> = {};
    for (const artwork of index.artworks) {
      if (artwork.excluded) continue;
      const key = artwork.dateSource;
      bySource[key] = (bySource[key] ?? 0) + 1;
    }

    const bundle = {
      generatedAt: new Date().toISOString(),
      summary: {
        ...summary,
        images: copied.size,
        bySource,
      },
      artworks,
    };

    await fs.writeFile(
      path.join(siteDemoDir, 'demo.json'),
      `${JSON.stringify(bundle, null, 2)}\n`,
    );

    console.log(
      `Demo bundle: ${artworks.length} pieces, ${copied.size} images, ${summary.years.join(', ')}`,
    );
    console.log(`Written to ${siteDemoDir}`);
  } finally {
    await fs.rm(thumbsDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
