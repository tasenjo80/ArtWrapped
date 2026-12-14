import { mkdtemp, mkdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const root = path.resolve('.');
const fixtureRoot = path.join(root, 'fixtures/demo-art');
const outputDir = process.env.ARTWRAPPED_SMOKE_DIR
  ? path.resolve(process.env.ARTWRAPPED_SMOKE_DIR)
  : path.join(os.tmpdir(), 'artwrapped-smoke');
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'artwrapped-data-'));

await mkdir(outputDir, { recursive: true });

const consoleMessages = [];
const pageErrors = [];

let app;
try {
  app = await electron.launch({
    args: [path.join(root, 'apps/app')],
    cwd: root,
    env: {
      ...process.env,
      ARTWRAPPED_DATA_DIR: dataDir,
      ARTWRAPPED_DEMO_ROOT: fixtureRoot,
    },
  });

  const page = await app.firstWindow();
  page.on('console', (message) => {
    consoleMessages.push(`${message.type()}: ${message.text()}`);
  });
  page.on('pageerror', (error) => {
    pageErrors.push(String(error));
  });

  await page.waitForSelector('.library-title', { timeout: 60_000 });
  const consent = page.locator('.onboarding-overlay');
  if ((await consent.count()) > 0) {
    await page.screenshot({ path: path.join(outputDir, '00-network-choice.png') });
    const updateCheck = page.locator('.onboarding-choice input');
    if (await updateCheck.isChecked()) await updateCheck.uncheck();
    await page.getByRole('button', { name: 'Done' }).click();
    await consent.waitFor({ state: 'detached', timeout: 10_000 });
  }
  await page.waitForTimeout(1200);
  const db = await stat(path.join(dataDir, 'library.sqlite'));
  console.log(`LIBRARY DB: ${db.size} bytes`);
  await page.screenshot({ path: path.join(outputDir, '01-library.png'), fullPage: true });

  const cardDebug = await page.locator('.artwork-card').first().evaluate((card) => {
    const image = card.querySelector('img');
    return {
      text: card.textContent,
      imageHeight: image?.getBoundingClientRect().height,
      thumbHeight: card.querySelector('.thumb-wrap')?.getBoundingClientRect().height,
      infoHeight: card.querySelector('.artwork-info')?.getBoundingClientRect().height,
    };
  });
  console.log('FIRST CARD\n' + JSON.stringify(cardDebug, null, 2));

  const summary = await page.locator('.summary-panel').innerText();
  console.log('LIBRARY SUMMARY\n' + summary);

  await page.getByRole('button', { name: 'Review dates' }).click();
  await page.waitForSelector('.review-shell', { timeout: 10000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outputDir, '09-date-review.png') });
  const reviewPiece = await page.locator('.review-row.is-selected .review-row-name').innerText();
  await page.locator('.review-form input[type="date"]').fill('2025-02-02');
  await page.getByRole('button', { name: 'Save override' }).click();
  await page.waitForTimeout(500);
  const saveNotice = await page.locator('.review-notice').innerText();
  console.log(`DATE REVIEW: saved ${reviewPiece} -> ${saveNotice}`);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outputDir, '09b-library-after-override.png'), fullPage: true });

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.waitForSelector('.settings-shell', { timeout: 5000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outputDir, '10-settings-library.png') });
  const settingsText = await page.locator('.settings-content').innerText();
  console.log(`SETTINGS: ${settingsText.split('\n').slice(0, 4).join(' / ')}`);

  await page.getByRole('button', { name: 'Privacy', exact: true }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outputDir, '10b-settings-privacy.png') });
  const privacyText = await page.locator('.settings-content').innerText();
  console.log(
    `SETTINGS PRIVACY: ${privacyText.includes('No network requests yet') ? 'zero requests' : 'activity present'}`,
  );

  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  const artistField = page
    .locator('.settings-shell')
    .getByLabel('Artist name', { exact: true });
  await artistField.fill('Smoke Artist');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.waitForTimeout(600);
  console.log(`SETTINGS SAVE: ${await page.locator('.settings-status').innerText()}`);

  await page.getByRole('button', { name: 'Advanced', exact: true }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(outputDir, '11-settings-advanced.png') });

  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await page
    .locator('.settings-shell')
    .getByLabel('Artist name', { exact: true })
    .fill('');
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Close' }).last().click();
  await page.waitForTimeout(300);
  const artistValue = await page.locator('.field--artist input').inputValue();
  console.log(`SETTINGS ROUNDTRIP: artist value is ${JSON.stringify(artistValue)}`);

  await page.getByRole('button', { name: /Play the show/i }).click();
  await page.waitForSelector('.aw-player', { timeout: 10_000 });
  await page.waitForTimeout(1200);
  await page.locator('.aw-play-button').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outputDir, '02-player-intro.png') });

  async function pressUntil(selector, max = 60) {
    for (let i = 0; i < max; i += 1) {
      if ((await page.locator(selector).count()) > 0) return true;
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(700);
    }
    return false;
  }

  async function pressUntilText(text, max = 60) {
    for (let i = 0; i < max; i += 1) {
      const body = await page.locator('.aw-player').innerText();
      if (body.includes(text)) return true;
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(700);
    }
    return false;
  }

  await pressUntil('.aw-chapter');
  await page.screenshot({ path: path.join(outputDir, '03-player-chapter.png') });

  await pressUntil('.aw-stat');
  await page.screenshot({ path: path.join(outputDir, '04-player-stat.png') });

  await pressUntilText('First to last');
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(outputDir, '05-player-compare.png') });

  await page.keyboard.press('ArrowRight');
  await page.waitForSelector('.aw-outro', { timeout: 5000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outputDir, '06-player-outro.png') });

  const playerText = await page.locator('.aw-player').innerText();
  console.log('\nPLAYER TEXT\n' + playerText.slice(0, 800));

  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const backOnLibrary = await page.locator('.library-title').count();
  console.log(`\nEXIT TO LIBRARY: ${backOnLibrary > 0 ? 'yes' : 'no'}`);

  await page.locator('label.field', { hasText: 'Theme' }).locator('select').selectOption('gallery-paper');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(outputDir, '07-paper-library.png'), fullPage: true });
  await page.getByRole('button', { name: /Play the show/i }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outputDir, '08-paper-intro.png') });

  console.log('\nSCREENSHOTS: ' + outputDir);
  if (consoleMessages.length) {
    console.log('\nCONSOLE\n' + consoleMessages.slice(-30).join('\n'));
  }
  if (pageErrors.length) {
    console.log('\nPAGE ERRORS\n' + pageErrors.join('\n'));
  }
  if (pageErrors.length) process.exitCode = 1;
} finally {
  if (app) await app.close();
  await rm(dataDir, { recursive: true, force: true });
}
