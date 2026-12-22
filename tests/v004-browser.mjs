import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { url } from './chrome.mjs';

const output = join('screenshots', 'v004');
const btn = (p, name) => p.getByRole('button', { name, exact: true });
const state = (p) => p.locator('main').evaluate((e) => ({ ...e.dataset }));
const wait = (p, attrs, timeout = 30000) => p.locator('main' + attrs).waitFor({ timeout });
async function ready(p) {
  await p.goto(url + '/v004');
  await wait(p, '[data-ready=true]', 60000);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(450);
}
async function shot(p, name) {
  const bytes = await p.screenshot({
    path: join(output, name + '.jpg'),
    quality: 94,
    animations: 'disabled',
  });
  assert.ok(bytes.length > 23000, 'Empty canvas at ' + name);
  const { home, mode, floor, x, z } = await state(p);
  console.log('v004', name, home, mode, floor, x, z);
}
async function moved(p, initial, threshold, room = false) {
  await p.waitForFunction(
    ({ initial, threshold, room }) => {
      const d = document.querySelector('main').dataset;
      const [x, z] = room ? ['roomX', 'roomZ'] : ['x', 'z'];
      return Math.hypot(d[x] - initial[x], d[z] - initial[z]) > threshold;
    },
    { initial, threshold, room },
    { timeout: 15000 },
  );
}
async function speedUp(p) {
  const speed = btn(p, 'Route speed');
  for (const rate of ['2×', '4×']) {
    await speed.click();
    await speed.filter({ hasText: rate }).waitFor();
  }
}
async function doorway(p, name, leaf = 'door') {
  await p.waitForFunction(
    (leaf) => {
      const d = document.querySelector('main').dataset;
      return d.mode === 'visit' && d.returning === 'false' && +d[leaf] >= 0.45;
    },
    leaf,
    { timeout: 30000 },
  );
  assert.equal(await btn(p, 'Enter home').count(), 0);
  await shot(p, name);
}
async function mobile(browser, monitor) {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  monitor(p);
  try {
    await ready(p);
    await shot(p, 'mobile');
    await btn(p, 'Map and homes').tap();
    const panel = p.getByRole('dialog');
    await panel.locator('.homePin').nth(3).tap();
    assert.match(await panel.locator('.homeRow[aria-pressed=true]').innerText(), /East End Studio/);
    await shot(p, 'mobile-map');
    await btn(panel, 'Close map').tap();
    const pad = await p.locator('.pad4').boundingBox();
    const origin = await state(p);
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: pad.x + pad.width / 2, y: pad.y + 7 }],
    });
    await moved(p, origin, 0.25);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await btn(p, 'Drive').tap();
    await wait(p, '[data-mode=drive]');
    await btn(p, 'Park').tap();
    await wait(p, '[data-mode=walk]');
    await btn(p, 'Reset street view').tap();
    await btn(p, 'Map and homes').tap();
    await panel.locator('.homeRow').filter({ hasText: 'Daylight Suite' }).tap();
    await btn(panel, 'Walk').tap();
    await wait(p, '[data-auto=true]');
    await speedUp(p);
    await doorway(p, 'mobile-entrance');
    await wait(p, '[data-stage=Lobby]');
    await btn(p, 'Skip ride').tap();
    await wait(p, '[data-mode=room][data-floor="7"]');
  } finally {
    await p.close();
  }
}
async function upload(browser, monitor) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  monitor(p);
  try {
    await ready(p);
    await btn(p, 'Add home').click();
    const panel = p.getByRole('dialog');
    await panel.getByRole('searchbox').fill('26 Exeter St');
    await panel.locator('.choices button').filter({ hasText: 'b99127' }).click();
    await btn(panel, 'House').click();
    const name = 'Exeter Garden Home';
    await panel.getByLabel('Home name').fill(name);
    await panel.locator('input[type=file]').setInputFiles('samples/originals/villa.jpg');
    await shot(p, 'upload');
    const stored = p.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/v004/homes'),
      { timeout: 120000 },
    );
    await btn(panel, 'Add to map').click();
    const response = await stored;
    assert.ok(response.ok(), await response.text());
    const home = await response.json();
    assert.equal(home.kind, 'house');
    assert.equal(home.floor, 1);
    assert.equal(home.buildingId, 'b99127');
    assert.ok(home.plan.panorama && home.plan.objects.length > 0);
    await wait(p, '[data-home="' + home.id + '"]');
    await p.reload();
    await wait(p, '[data-ready=true]');
    await p.keyboard.press('m');
    const row = panel.locator('.homeRow').filter({ hasText: name });
    await row.click();
    assert.equal(await row.count(), 1);
    await shot(p, 'saved');
    await btn(panel, 'Walk').click();
    await wait(p, '[data-auto=true]');
    await speedUp(p);
    await wait(p, '[data-mode=room][data-home="' + home.id + '"]');
    await btn(p, '360° photo').click();
    await wait(p, '[data-mode=photo]');
    await p.waitForTimeout(750);
    await shot(p, 'uploaded-photo');
    await btn(p, 'Exit home').click();
    await wait(p, '[data-mode=walk][data-arrived=true]');
  } finally {
    await p.close();
  }
}
async function tour(p, record) {
  const pause = (ms) => (record ? p.waitForTimeout(ms) : Promise.resolve());
  const choose = async (title, id) => {
    await btn(p, 'Map and homes').click();
    const panel = p.getByRole('dialog');
    await panel.locator('.homeRow').filter({ hasText: title }).click();
    await pause(830);
    await shot(p, id === 'loft' ? 'map' : 'house-route');
    await pause(950);
    await btn(panel, 'Drive there').click();
    await wait(p, '[data-home="demo-' + id + '"][data-mode=drive][data-auto=true]');
  };
  await shot(p, 'street');
  await pause(1400);
  await choose('Newbury Loft', 'loft');
  await moved(p, await state(p), 5);
  await shot(p, 'drive');
  await pause(1300);
  await speedUp(p);
  await wait(p, '[data-mode=walk][data-arrived=true][data-auto=false]', 90000);
  await shot(p, 'arrival');
  await doorway(p, 'front-door');
  await wait(p, '[data-stage=Lobby]');
  await p.waitForTimeout(450);
  await shot(p, 'lobby');
  await wait(p, '[data-stage=Elevator][data-floor="2"]');
  await shot(p, 'elevator');
  await wait(p, '[data-stage=Hall][data-floor="3"]');
  await doorway(p, 'apartment-door', 'unit');
  await wait(p, '[data-mode=room][data-floor="3"]');
  await p.waitForTimeout(650);
  await shot(p, 'loft');
  const count = +(await state(p)).objects;
  await btn(p, 'Detected objects').click();
  const dialog = p.getByRole('dialog', { name: 'Detected objects' });
  await dialog.locator('.finding button:first-child').filter({ hasText: 'Coffee table' }).click();
  await shot(p, 'objects');
  await btn(dialog, 'Hide Coffee table').click();
  await wait(p, '[data-objects="' + (count - 2) + '"]');
  await btn(dialog, 'Restore Coffee table').click();
  await wait(p, '[data-objects="' + count + '"]');
  await btn(dialog, 'Close objects').click();
  const inRoom = await state(p);
  await p.keyboard.down('w');
  await moved(p, inRoom, 0.35, true);
  await p.keyboard.up('w');
  await pause(1050);
  await btn(p, 'Exit home').click();
  await wait(p, '[data-mode=visit]');
  await wait(p, '[data-stage=Lobby][data-returning=true]');
  await p.waitForFunction(() => +document.querySelector('main').dataset.door > 0.4);
  await shot(p, 'leaving');
  await wait(p, '[data-arrived=true]');
  await pause(850);
  await choose('Garden House', 'villa');
  await wait(p, '[data-mode=walk][data-arrived=true][data-auto=false]', 115000);
  await doorway(p, 'house-door');
  await wait(p, '[data-mode=room][data-floor="1"]');
  await p.waitForTimeout(680);
  await shot(p, 'house');
  await p.keyboard.press('o');
  await dialog.locator('.finding button:first-child').filter({ hasText: 'Side table' }).click();
  await btn(dialog, 'Locate in room').click();
  await p.keyboard.press('o');
  await btn(dialog, 'Close objects').click();
  await pause(1200);
  await btn(p, '360° photo').click();
  await wait(p, '[data-mode=photo]');
  await p.waitForTimeout(780);
  await shot(p, 'panorama');
  await p.mouse.move(800, 460);
  await p.mouse.down();
  await p.mouse.move(470, 500, { steps: 32 });
  await p.mouse.up();
  await pause(1100);
  await p.keyboard.press('Escape');
  await wait(p, '[data-mode=room]');
  await btn(p, 'Exit home').click();
  await wait(p, '[data-stage=Entrance][data-returning=true]');
  await wait(p, '[data-mode=walk][data-arrived=true]');
  await pause(1550);
}
async function manual(browser, monitor) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  monitor(p);
  try {
    await ready(p);
    await p.keyboard.press('v');
    await wait(p, '[data-mode=drive][data-auto=false]');
    const at = await state(p);
    await p.keyboard.down('w');
    await moved(p, at, 2);
    await p.keyboard.up('w');
    await p.keyboard.down('Space');
    await wait(p, '[data-speed="0.0"]');
    await p.keyboard.up('Space');
    await p.keyboard.press('v');
    await wait(p, '[data-mode=walk]');
    await p.keyboard.press('r');
    await btn(p, 'Walk to home').click();
    await wait(p, '[data-auto=true]');
    await speedUp(p);
    await wait(p, '[data-stage=Lobby]');
    await btn(p, 'Skip ride').click();
    await wait(p, '[data-mode=room][data-floor="7"]');
  } finally {
    await p.close();
  }
}
export async function checkAtlas(browser, monitor, isolated) {
  mkdirSync(output, { recursive: true });
  await mobile(browser, monitor);
  const dir = process.env.ROAM_RECORD === '1' ? mkdtempSync(join(tmpdir(), 'roam-v004-')) : null;
  const size = { width: 1440, height: 900 };
  const p = await browser.newPage({ viewport: size, ...(dir && { recordVideo: { dir, size } }) });
  monitor(p);
  const video = p.video();
  try {
    const start = performance.now();
    await ready(p);
    const begin = (performance.now() - start) / 1000;
    await tour(p, !!dir);
    await p.close();
    if (video)
      execFileSync('ffmpeg', [
        '-loglevel',
        'error',
        '-y',
        '-ss',
        String(begin),
        '-i',
        await video.path(),
        '-an',
        '-pix_fmt',
        'yuv420p',
        '-codec:v',
        'libx264',
        '-vf',
        'scale=1280:-2',
        '-crf',
        '21',
        '-movflags',
        '+faststart',
        join(output, 'walkthrough.mp4'),
      ]);
  } finally {
    if (!p.isClosed()) await p.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
  await manual(browser, monitor);
  if (isolated) await upload(browser, monitor);
}
