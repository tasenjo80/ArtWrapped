import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve('.');
const siteDir = path.join(root, 'apps/site');
const outputDir = process.env.ARTWRAPPED_SITE_SMOKE_DIR
  ? path.resolve(process.env.ARTWRAPPED_SITE_SMOKE_DIR)
  : path.join(os.tmpdir(), 'artwrapped-site-smoke');
const port = 4173;
const url = `http://localhost:${port}/ArtWrapped/`;

await mkdir(outputDir, { recursive: true });

const server = spawn(
  process.execPath,
  [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(port), '--strictPort'],
  { cwd: siteDir, stdio: ['ignore', 'pipe', 'pipe'] },
);

let serverOutput = '';
server.stdout.on('data', (chunk) => {
  serverOutput += String(chunk);
});
server.stderr.on('data', (chunk) => {
  serverOutput += String(chunk);
});

async function waitForServer() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Preview server did not start.\n${serverOutput}`);
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const consoleErrors = [];
  page.on('console', (message) => {
    console.log(`BROWSER ${message.type()}: ${message.text()}`);
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => {
    console.log(`PAGE ERROR: ${String(error)}`);
    consoleErrors.push(String(error));
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      console.log(`HTTP ${response.status()}: ${response.url()}`);
    }
  });

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForSelector('.hero-preview-title');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outputDir, '01-site-hero.png') });
  await page.screenshot({ path: path.join(outputDir, '01b-site-full.png'), fullPage: true });

  await page.locator('#demo').scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outputDir, '02-site-demo.png'), fullPage: false });

  // Change settings and confirm the URL state persists across reload.
  await page.locator('label.site-field', { hasText: 'Chapters' }).locator('select').selectOption('quarter');
  await page.locator('label.site-field', { hasText: 'Sketchbook photos' }).locator('select').selectOption('exclude');
  await page.waitForTimeout(300);
  const stateUrl = page.url();
  if (!stateUrl.includes('chapters=quarter') || !stateUrl.includes('sketchbook=exclude')) {
    throw new Error(`URL state did not update: ${stateUrl}`);
  }
  await page.reload({ waitUntil: 'networkidle' });
  const chaptersValue = await page
    .locator('label.site-field', { hasText: 'Chapters' })
    .locator('select')
    .inputValue();
  const sketchbookValue = await page
    .locator('label.site-field', { hasText: 'Sketchbook photos' })
    .locator('select')
    .inputValue();
  if (chaptersValue !== 'quarter' || sketchbookValue !== 'exclude') {
    throw new Error(`URL state did not restore: ${chaptersValue}, ${sketchbookValue}`);
  }

  // Pick a theme and play the demo.
  await page.locator('.theme-swatch', { hasText: 'Gallery Paper' }).click();
  await page.waitForTimeout(300);
  const paperSelected = await page.locator('.theme-swatch.is-active', { hasText: 'Gallery Paper' }).count();
  if (!paperSelected) throw new Error('Gallery Paper theme did not select.');
  await page.locator('.theme-swatch', { hasText: 'Studio Day' }).click();
  await page.waitForTimeout(300);
  const playdateSelected = await page.locator('.theme-swatch.is-active', { hasText: 'Studio Day' }).count();
  if (!playdateSelected) throw new Error('Studio Day theme did not select.');

  await page.locator('.demo-stage-card .site-button').click();
  await page.waitForSelector('.aw-player', { timeout: 10_000 });
  await page.waitForTimeout(1200);
  await page.locator('.aw-play-button').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outputDir, '03-site-player-intro.png') });

  // Walk to an artwork while paused, then verify the Ken Burns animation
  // freezes on pause and survives a playback-rate change without restarting.
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(350);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);

  await page.locator('.aw-play-button').click();
  await page.waitForTimeout(1000);
  const artImage = page.locator('.aw-art-frame img').first();
  const transformPlaying = await artImage.evaluate((el) => getComputedStyle(el).transform);

  await page.locator('.aw-play-button').click();
  await page.waitForTimeout(650);
  const transformPaused = await artImage.evaluate((el) => getComputedStyle(el).transform);
  if (transformPlaying === transformPaused) {
    throw new Error('Ken Burns animation did not advance while playing.');
  }

  await page.waitForTimeout(500);
  const transformStillPaused = await artImage.evaluate((el) => getComputedStyle(el).transform);
  if (transformStillPaused !== transformPaused) {
    throw new Error('Ken Burns animation did not freeze while paused.');
  }

  await page.locator('.aw-text-button').click();
  await page.waitForTimeout(350);
  const transformAfterSpeed = await artImage.evaluate((el) => getComputedStyle(el).transform);
  if (transformAfterSpeed !== transformPaused) {
    throw new Error('Changing playback speed restarted the zoom animation.');
  }

  await page.locator('.aw-play-button').click();
  await page.waitForTimeout(1000);
  const frameBox = await page.locator('.aw-art-frame').first().boundingBox();
  const captionBox = await page.locator('.aw-caption').first().boundingBox();
  if (frameBox && captionBox && frameBox.y + frameBox.height > captionBox.y + 2) {
    throw new Error('The artwork frame overlaps the date caption.');
  }
  await page.screenshot({ path: path.join(outputDir, '04-site-player-art.png') });

  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const backToSite = await page.locator('.hero-preview-title').count();
  if (!backToSite) throw new Error('Demo did not exit back to the site.');

  await page.screenshot({ path: path.join(outputDir, '05-site-themes.png'), fullPage: true });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(url, { waitUntil: 'networkidle' });
  await mobile.waitForSelector('.hero-preview-title');
  await mobile.waitForTimeout(500);
  await mobile.screenshot({ path: path.join(outputDir, '06-site-mobile.png'), fullPage: true });

  console.log(`Site smoke passed: ${url}`);
  console.log(`URL state: ${stateUrl}`);
  console.log(`Screenshots: ${outputDir}`);
  if (consoleErrors.length) {
    console.error('Console errors:\n' + consoleErrors.join('\n'));
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error);
  console.error(serverOutput);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.kill();
}
