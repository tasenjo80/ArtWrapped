import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pngToIco from 'png-to-ico';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'apps/app/resources');
const tempDir = path.join(root, 'node_modules/.cache/artwrapped-icon');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="15" fill="#f25f45"/>
  <path d="M14 48 27.5 17h7L48 48h-8.6l-1.8-5H25.1l-1.8 5h-8.2Zm12.8-12.2h6.3l-3.1-8.6-3.2 8.6Z" fill="#fffaf3"/>
  <circle cx="49" cy="15" r="4.5" fill="#f3b63f"/>
</svg>`;

const sizes = [16, 24, 32, 48, 64, 128, 256];

await fs.mkdir(outDir, { recursive: true });
await fs.mkdir(tempDir, { recursive: true });

const files = [];
for (const size of sizes) {
  const file = path.join(tempDir, `icon-${size}.png`);
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(file);
  files.push(file);
}
const large = path.join(tempDir, 'icon-512.png');
await sharp(Buffer.from(svg)).resize(512, 512).png().toFile(large);

await fs.copyFile(large, path.join(outDir, 'icon.png'));
const ico = await pngToIco(files);
await fs.writeFile(path.join(outDir, 'icon.ico'), ico);

console.log(`Generated ${path.join(outDir, 'icon.ico')}`);
