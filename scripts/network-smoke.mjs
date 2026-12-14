import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const root = path.resolve('.');
const fixtureRoot = path.join(root, 'fixtures/demo-art');

const requests = [];
const server = http.createServer((request, response) => {
  requests.push({ url: request.url, headers: request.headers });
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/releases/latest') {
    response.end(
      JSON.stringify({
        tag_name: 'v9.9.9',
        html_url: 'https://github.com/tasenjo80/ArtWrapped/releases/tag/v9.9.9',
        published_at: '2026-12-14T18:00:00.000Z',
        draft: false,
        prerelease: false,
      }),
    );
    return;
  }
  response.statusCode = 404;
  response.end('{}');
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const address = server.address();
if (!address || typeof address === 'string') throw new Error('No server port.');
const baseUrl = `http://127.0.0.1:${address.port}`;

async function launch(dataDir, enableUpdates) {
  const app = await electron.launch({
    args: [path.join(root, 'apps/app')],
    cwd: root,
    env: {
      ...process.env,
      ARTWRAPPED_DATA_DIR: dataDir,
      ARTWRAPPED_DEMO_ROOT: fixtureRoot,
      ARTWRAPPED_UPDATE_BASE_URL: baseUrl,
    },
  });
  const page = await app.firstWindow();
  await page.waitForSelector('.library-title', { timeout: 60_000 });
  const overlay = page.locator('.onboarding-overlay');
  if ((await overlay.count()) > 0) {
    const updateCheck = page.locator('.onboarding-choice input');
    await updateCheck.setChecked(enableUpdates);
    await page.getByRole('button', { name: 'Done' }).click();
    await overlay.waitFor({ state: 'detached', timeout: 10_000 });
  }
  return { app, page };
}

const offDir = await mkdtemp(path.join(os.tmpdir(), 'artwrapped-network-off-'));
const onDir = await mkdtemp(path.join(os.tmpdir(), 'artwrapped-network-on-'));
let app;
try {
  const off = await launch(offDir, false);
  app = off.app;
  await off.page.waitForTimeout(10_000);
  const offRequests = requests.length;
  await app.close();
  app = undefined;
  console.log(`NETWORK OFF: ${offRequests} requests`);
  if (offRequests !== 0) {
    throw new Error(`Updates off made ${offRequests} request(s).`);
  }

  requests.length = 0;
  const on = await launch(onDir, true);
  app = on.app;
  const page = on.page;
  await page.waitForSelector('.update-banner', { timeout: 20_000 });
  const banner = await page.locator('.update-banner').innerText();
  const updateRequests = requests.filter((entry) => entry.url === '/releases/latest');
  console.log(`NETWORK ON: ${updateRequests.length} update request(s)`);
  console.log(`NETWORK BANNER: ${banner.replace(/\s+/g, ' ').slice(0, 120)}`);
  if (updateRequests.length !== 1) {
    throw new Error(
      `Expected one update request, got ${updateRequests.map((entry) => entry.url).join(', ')}`,
    );
  }
  if (requests.length !== updateRequests.length) {
    throw new Error('Unexpected request while checking for updates.');
  }
  const state = JSON.parse(
    await readFile(path.join(onDir, 'network.json'), 'utf8'),
  );
  if (!state.lastUpdateCheckAt) throw new Error('Update timestamp was not stored.');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.waitForSelector('.settings-shell', { timeout: 5000 });
  await page.getByRole('button', { name: 'Privacy', exact: true }).click();
  await page.waitForTimeout(300);
  const activity = await page.locator('.network-activity').innerText();
  if (!activity.includes('9.9.9')) {
    throw new Error('Network activity did not record the update check.');
  }
  console.log(`NETWORK ACTIVITY: ${activity.replace(/\s+/g, ' ').slice(0, 100)}`);

  await page.getByRole('button', { name: 'Check now' }).click();
  await page.waitForTimeout(800);
  const manualNotice = await page.locator('.settings-status').innerText();
  const manualRequests = requests.filter((entry) => entry.url === '/releases/latest');
  console.log(`NETWORK MANUAL: ${manualNotice}`);
  if (manualRequests.length !== 2) {
    throw new Error(`Expected two update requests after manual check, got ${manualRequests.length}.`);
  }
  if (!manualNotice.includes('9.9.9')) {
    throw new Error('Manual check did not report the available update.');
  }

  const rendererAttempt = await page.evaluate(async (url) => {
    try {
      await fetch(url);
      return 'allowed';
    } catch {
      return 'blocked';
    }
  }, `${baseUrl}/renderer-test`);
  if (rendererAttempt !== 'blocked' || requests.some((entry) => entry.url === '/renderer-test')) {
    throw new Error('Renderer was able to make a network request.');
  }
  console.log('NETWORK RENDERER: blocked');
  console.log('Network smoke passed.');
} finally {
  if (app) await app.close();
  server.close();
  await rm(offDir, { recursive: true, force: true });
  await rm(onDir, { recursive: true, force: true });
}
