import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const root = path.resolve('.');
const fixtureRoot = path.join(root, 'fixtures/demo-art');
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'artwrapped-onboarding-'));
const outputDir = process.env.ARTWRAPPED_SMOKE_DIR
  ? path.resolve(process.env.ARTWRAPPED_SMOKE_DIR)
  : os.tmpdir();

const errors = [];

async function launch() {
  const app = await electron.launch({
    args: [path.join(root, 'apps/app')],
    cwd: root,
    env: {
      ...process.env,
      ARTWRAPPED_DATA_DIR: dataDir,
      ARTWRAPPED_TEST_FOLDER: fixtureRoot,
      ARTWRAPPED_TEST_ADD_FOLDER: path.join(fixtureRoot, '2025'),
    },
  });
  const page = await app.firstWindow();
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return { app, page };
}

let app;
try {
  const first = await launch();
  app = first.app;
  const page = first.page;

  await page.waitForSelector('.onboarding-shell', { timeout: 30_000 });
  const boot = await page.evaluate(() => window.artwrapped.bootstrap());
  console.log(
    `ONBOARDING BOOT: roots=${boot.config.library.roots.length} snapshot=${boot.snapshot ? 'yes' : 'no'} mode=${boot.network.onboardingComplete ? 'done' : 'new'}`,
  );
  await page.screenshot({ path: path.join(outputDir, 'onboarding-welcome.png') });
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  await page.waitForSelector('.onboarding-root', { timeout: 60_000 });
  await page.waitForSelector('.scan-overlay', { state: 'detached', timeout: 60_000 });
  await page.getByRole('button', { name: 'Add another folder' }).click();
  await page.locator('.onboarding-root').nth(1).waitFor({ timeout: 60_000 });
  await page.waitForSelector('.scan-overlay', { state: 'detached', timeout: 60_000 });
  const rootCount = await page.locator('.onboarding-root').count();
  console.log(`ONBOARDING: ${rootCount} folders`);
  if (rootCount !== 2) errors.push('Onboarding did not add a second folder.');

  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page
    .locator('.onboarding-form')
    .getByLabel('Theme')
    .selectOption('gallery-paper');
  await page
    .locator('.onboarding-form')
    .getByLabel('Artist name (optional)')
    .fill('Setup Artist');
  await page.screenshot({ path: path.join(outputDir, 'onboarding-show.png') });
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  const updateCheck = page.locator('.onboarding-choice input');
  if (await updateCheck.isChecked()) await updateCheck.uncheck();
  await page.screenshot({ path: path.join(outputDir, 'onboarding-updates.png') });
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await page.waitForSelector('.onboarding-overlay', {
    state: 'detached',
    timeout: 30_000,
  });
  await page.waitForSelector('.library-title', { timeout: 30_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(outputDir, 'onboarding-library.png') });

  const state = JSON.parse(
    await readFile(path.join(dataDir, 'network.json'), 'utf8'),
  );
  const savedConfig = JSON.parse(
    await readFile(path.join(dataDir, 'config.json'), 'utf8'),
  );
  console.log(
    `ONBOARDING STATE: version=${state.onboardingVersion} updates=${savedConfig.network.checkForUpdates} theme=${savedConfig.theme} artist=${savedConfig.copy.artistName}`,
  );
  if (state.onboardingVersion !== 1) errors.push('Onboarding version was not stored.');
  if (savedConfig.network.checkForUpdates !== false) {
    errors.push('Update choice was not persisted.');
  }
  if (savedConfig.theme !== 'gallery-paper') errors.push('Theme was not persisted.');
  if (savedConfig.copy.artistName !== 'Setup Artist') {
    errors.push('Artist name was not persisted.');
  }
  if (savedConfig.library.roots.length !== 2) {
    errors.push('Both onboarding folders were not persisted.');
  }

  await app.close();
  app = undefined;

  const second = await launch();
  app = second.app;
  await second.page.waitForSelector('.library-title', { timeout: 30_000 });
  await second.page.waitForTimeout(500);
  const reopened = await second.page.locator('.onboarding-overlay').count();
  console.log(`ONBOARDING RELAUNCH: ${reopened === 0 ? 'no prompt' : 'prompt repeated'}`);
  if (reopened !== 0) errors.push('Onboarding prompt repeated after completion.');
  if (errors.length) {
    console.error('ONBOARDING ERRORS:\n' + errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('Onboarding smoke passed.');
  }
} finally {
  if (app) await app.close();
  await rm(dataDir, { recursive: true, force: true });
}
