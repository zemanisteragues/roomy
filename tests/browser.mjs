// Full Chrome integration with the same local services used by the viewer.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { launch, url } from './chrome.mjs';
import { checkTerrain } from './v006-browser.mjs';
import { checkCampus } from './v005-umass-browser.mjs';
import { checkFreeRoam, checkExpandedUpload } from './v005-browser.mjs';
import { checkAtlas } from './v004-browser.mjs';
import { checkBoston } from './v002-browser.mjs';
import { checkReconstruction } from './v001-browser.mjs';

const errors = [];
let browser, server, storage;
const healthy = () =>
  fetch(url + '/service/health', { signal: AbortSignal.timeout(3000) })
    .then(async (r) => r.ok && (await r.json()).status === 'ok')
    .catch(() => false);
async function ensureServer() {
  if (await healthy()) return;
  assert.ok(!process.env.ROAM_URL, 'The specified server is unavailable');
  storage = mkdtempSync(join(tmpdir(), 'roam-test-'));
  server = spawn(
    process.execPath,
    ['scripts/serve.mjs', ...(existsSync('.next/BUILD_ID') ? ['--production'] : [])],
    {
      env: { ...process.env, PORT: '3000', NEXT_TELEMETRY_DISABLED: '1', ROAM_UPLOAD_DIR: storage },
      stdio: 'inherit',
    },
  );
  for (let i = 0; i < 60; i++) {
    await wait(400);
    assert.equal(server.exitCode, null, 'Could not start the app');
    if (await healthy()) return;
  }
  throw new Error('Server did not become healthy');
}
function monitor(page) {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const ready = async (page, model) => {
  await page.locator('main[data-ready=true][data-model="' + model + '"]').waitFor({ timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(320);
};
const shot = async (page, name) => {
  const bytes = await page.screenshot({ path: 'screenshots/' + name + '.jpg', quality: 95 });
  assert.ok(bytes.length > 25000, 'Unexpectedly blank screenshot');
  console.log('Saved ' + name);
};
const attr = (page, key) => page.locator('main').getAttribute('data-' + key);
const position = (page, dist) =>
  page.waitForFunction((d) => {
    const { x, z } = document.querySelector('main').dataset;
    return Math.hypot(+x, +z) > d;
  }, dist);
async function checkDesktop(page) {
  monitor(page);
  await page.goto(url);
  await ready(page, 'villa.glb');
  await shot(page, 'villa');
  await page.keyboard.down('w');
  await position(page, 0.2);
  await page.keyboard.up('w');
  await page.keyboard.press('r');
  await button(page, 'Daylight Suite').click();
  await ready(page, 'daylight.glb');
  await shot(page, 'daylight');
  await page.keyboard.press('v');
  await page.waitForTimeout(450);
  await shot(page, 'daylight-drive');
  await page.keyboard.down('w');
  await position(page, 0.15);
  await page.keyboard.up('w');
  await button(page, 'Azure Loft').click();
  await ready(page, 'loft.glb');
  await shot(page, 'loft');
  assert.equal(await attr(page, 'mode'), 'walk');
  await button(page, 'Gallery Lounge').click();
  await ready(page, 'lounge.glb');
  await shot(page, '01-lounge');
  await button(page, 'Walk forward').click();
  await position(page, 0.65);
  await page.waitForTimeout(640);
  await page.mouse.move(735, 410);
  await shot(page, '02-walking');
  await button(page, 'Reset view').click();
  await page.waitForFunction(() => document.querySelector('main').dataset.x === '0.000');
  const angle = Number(await attr(page, 'heading'));
  await page.mouse.move(940, 390);
  await page.mouse.down();
  await page.mouse.move(525, 430, { steps: 7 });
  await page.mouse.up();
  await page.waitForFunction(
    (start) => Math.abs(+document.querySelector('main').dataset.heading - start) > 0.4,
    angle,
  );
  await page.keyboard.press('r');
  await button(page, 'Drive').click();
  assert.equal(await attr(page, 'mode'), 'drive');
  await page.waitForTimeout(520);
  await shot(page, '03-lounge-drive');
  await page.keyboard.down('w');
  await position(page, 0.46);
  await page.keyboard.up('w');
  await page.keyboard.press('v');
  assert.equal(await attr(page, 'mode'), 'walk');
  await button(page, 'Skyline Studio').click();
  await ready(page, 'studio.glb');
  await shot(page, '04-studio');
  await button(page, 'Brick Passage').click();
  await ready(page, 'passage.glb');
  await shot(page, '05-passage');
  await button(page, 'Drive').click();
  await page.keyboard.down('w');
  await position(page, 0.8);
  await page.keyboard.up('w');
  await page.waitForTimeout(700);
  await shot(page, '06-passage-drive');
  await button(page, 'Movement map').click();
  await page.getByRole('dialog').waitFor();
  const paused = await attr(page, 'z');
  await page.keyboard.down('w');
  await page.waitForTimeout(250);
  await page.keyboard.up('w');
  assert.equal(await attr(page, 'z'), paused);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await button(page, 'Scene details').click();
  const [glb] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download 3D model' }).click(),
  ]);
  assert.equal(
    readFileSync(await glb.path())
      .subarray(0, 4)
      .toString(),
    'glTF',
  );
  await button(page, 'View original capture').click();
  for (const [id, title] of [
    ['passage', 'Brick Passage'],
    ['studio', 'Skyline Studio'],
    ['lounge', 'Gallery Lounge'],
  ]) {
    if (id !== 'passage') {
      await button(page, title).click();
      await ready(page, id + '.glb');
      await button(page, 'Scene details').click();
      await button(page, 'View original capture').click();
    }
    await ready(page, id + '-capture.glb');
    assert.equal(await attr(page, 'mode'), 'walk');
    await shot(page, 'capture-' + id);
    await page.keyboard.down('w');
    await position(page, 0.06);
    await page.keyboard.up('w');
  }
  await button(page, 'Scene details').click();
  await button(page, 'Explore AI extension').click();
  await ready(page, 'lounge.glb');
  const [image] = await Promise.all([page.waitForEvent('download'), button(page, 'Save snapshot').click()]);
  assert.equal(
    readFileSync(await image.path())
      .subarray(1, 4)
      .toString(),
    'PNG',
  );
  await button(page, 'Scene details').click();
  await button(page, 'Show wireframe').click();
  await page.waitForTimeout(1850);
  await shot(page, '07-geometry');
  // Only persist test imports when we own the server and temporary store.
  if (storage) {
    await button(page, 'Import image').click();
    await page.locator('input[type=file]').setInputFiles('samples/originals/daylight.jpg');
    await ready(page, 'room.glb');
    assert.equal(await page.locator('h1').textContent(), 'daylight');
    assert.equal(await page.locator('.source').textContent(), '360° panorama');
    await button(page, 'Drive').click();
    await page.keyboard.down('w');
    await position(page, 0.22);
    await page.keyboard.up('w');
    await page.reload();
    await ready(page, 'villa.glb');
    await button(page, 'Choose space').click();
    await page.getByRole('dialog').getByRole('button', { name: 'daylight', exact: true }).click();
    await ready(page, 'room.glb');
    console.log('Imported and reloaded a panorama on the test server');
  }
}
async function checkTouch(page) {
  monitor(page);
  await page.goto(url);
  await ready(page, 'villa.glb');
  await shot(page, '08-mobile');
  const box = await page.locator('.joystick').boundingBox();
  assert.ok(box?.height > 0);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + 7 }],
  });
  await position(page, 0.1);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await button(page, 'Drive').tap();
  await page.waitForTimeout(440);
  await shot(page, '09-mobile-drive');
  await page.close();
}
try {
  mkdirSync('screenshots', { recursive: true });
  await ensureServer();
  browser = await launch();
  const only = process.argv.find((flag) => /^--(v00[123456]|umass)-only$/.test(flag));
  if (!only) {
    // Capture the initial mobile catalogue before the desktop import adds a test scene.
    await checkTouch(
      await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      }),
    );
    if (!process.argv.includes('--mobile-only')) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await checkDesktop(page);
      await page.close();
    }
  }
  if (!process.argv.includes('--mobile-only')) {
    if (!only || only === '--v001-only') await checkReconstruction(browser, monitor, !!storage);
    // These tours use independent contexts and local models, with no shared upload state.
    const tours = ['v002', 'v003'].filter((version) => !only || only === '--' + version + '-only');
    await Promise.all(tours.map((version) => checkBoston(browser, monitor, version)));
    if (!only || only === '--v004-only') await checkAtlas(browser, monitor, !!storage);
    if (!only || only === '--v006-only') await checkTerrain(browser,monitor);
    if (!only || only === '--umass-only') await checkCampus(browser, monitor);
    if (!only || only === '--v005-only') {
      await checkFreeRoam(browser, monitor);
      if (storage)
        await checkExpandedUpload(await browser.newPage({ viewport: { width: 1440, height: 900 } }), monitor);
    }
  }
  assert.deepEqual(errors, []);
  console.log('Chrome integration passed without page or console errors.');
} catch (err) {
  if (errors.length) console.error(errors);
  throw err;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
  if (storage) rmSync(storage, { recursive: true, force: true });
}
