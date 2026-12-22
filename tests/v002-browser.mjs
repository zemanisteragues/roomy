import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { url } from './chrome.mjs';

const button = (p, name) => p.getByRole('button', { name, exact: true });
const state = (p) => p.locator('main').evaluate((e) => ({ ...e.dataset }));
async function waitFor(p, selector, timeout = 30000) {
  await p.locator('main' + selector).waitFor({ timeout });
}
async function ready(p, version) {
  await p.goto(url + '/' + version);
  await waitFor(p, '[data-ready=true]', 60000);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(390);
}
async function shot(p, name) {
  const output = join('screenshots', new URL(p.url()).pathname);
  const bytes = await p.screenshot({
    path: join(output, name + '.jpg'),
    quality: 95,
    animations: 'disabled',
  });
  assert.ok(bytes.length > 25000, 'Unexpectedly blank view at ' + name);
  const { place, floor, x, z } = await state(p);
  console.log('Saved ' + output + '/' + name, place, floor, x, z);
}
const moved = (p, origin, distance) =>
  p.waitForFunction(
    ({ x, z, distance }) => {
      const q = document.querySelector('main').dataset;
      return Math.hypot(q.x - x, q.z - z) > distance;
    },
    { x: +origin.x, z: +origin.z, distance },
    { timeout: 20000 },
  );

async function touch(browser, monitor, version) {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  monitor(p);
  try {
    await ready(p, version);
    await shot(p, 'mobile');
    if (version === 'v003') {
      await button(p, 'Sprint').tap();
      await waitFor(p, '[data-sprint=true]');
    }
    const stick = await p.locator('.joystick').boundingBox();
    assert.ok(stick?.width);
    const start = await state(p);
    const client = await p.context().newCDPSession(p);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: stick.x + stick.width / 2, y: stick.y + 6 }],
    });
    await moved(p, start, 0.22);
    if (version === 'v003') await p.waitForFunction(() => +document.querySelector('main').dataset.speed > 4);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await button(p, 'Drive').tap();
    await waitFor(p, '[data-mode=drive]');
    await button(p, 'Walk').tap();
    await waitFor(p, '[data-mode=walk]');
    await button(p, 'Reset view').tap();
    await button(p, 'Open map').tap();
    const dialog = p.getByRole('dialog');
    await dialog.locator('svg text').filter({ hasText: '28 Exeter' }).tap();
    await dialog.getByText('Demo interior').waitFor();
    await button(dialog, 'Start guided tour').tap();
    await waitFor(p, '[data-guided=true]');
    await button(p, 'Stop guided tour').tap();
    await waitFor(p, '[data-guided=false]');
  } finally {
    await p.close();
  }
}

export async function checkBoston(browser, monitor, version = 'v002') {
  const output = join('screenshots', version);
  mkdirSync(output, { recursive: true });
  await touch(browser, monitor, version);
  const record =
    process.env.ROAM_RECORD === '1' && (version === 'v003' || process.argv.includes('--v002-only'));
  const dir = record ? mkdtempSync(join(tmpdir(), 'roam-' + version + '-')) : null;
  const size = { width: 1440, height: 900 };
  const p = await browser.newPage({ viewport: size, ...(dir && { recordVideo: { dir, size } }) });
  monitor(p);
  const video = p.video();
  try {
    const start = performance.now();
    await ready(p, version);
    const begin = (performance.now() - start) / 1000;
    await desktop(p, !!dir);
    if (version === 'v003') await sprint(p);
    await p.close();
    if (video) {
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
    }
  } finally {
    if (!p.isClosed()) await p.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
}

// Sample the fixed edge of the black floor display while the cabin accelerates.
// This sees camera jitter and wall clipping that a height-only test misses.
async function checkLiftView(p, down) {
  await waitFor(p, '[data-place=lift][data-ride=moving]', 55000);
  const edges = await p.evaluate(async (down) => {
    const state = document.querySelector('main').dataset;
    const scene = document.querySelector('canvas');
    const strip = document.createElement('canvas');
    strip.width = 1;
    strip.height = scene.height;
    const ctx = strip.getContext('2d', { willReadFrequently: true });
    const rows = [];
    const start = performance.now();
    while (state.ride === 'moving' && performance.now() - start < 6000) {
      await new Promise(requestAnimationFrame);
      const distance = down ? 19.8 - state.height : +state.height;
      if (distance < 0.8) continue;
      if (distance > 6.5) break; // Stop before the camera turns toward the exit.
      const h = scene.height;
      const x = Math.round(scene.width / 2 - h * 0.09);
      ctx.drawImage(scene, x, 0, 1, h, 0, 0, 1, h);
      const pixels = ctx.getImageData(0, 0, 1, h).data;
      let y = Math.round(h * 0.15);
      while (y < h && pixels[y * 4] >= 45) y++;
      rows.push(y);
    }
    return rows;
  }, down);
  const spread = Math.max(...edges) - Math.min(...edges);
  assert.ok(edges.length >= 3 && edges[0] > 180 && edges[0] < 405, 'Cabin display missing');
  assert.ok(spread <= 2, 'Cabin display shifted by ' + spread + ' pixels');
  console.log('Lift ' + (down ? 'descent' : 'ascent'), edges.length, 'frames, display drift', spread, 'px');
}

async function desktop(p, record) {
  const pause = (ms) => (record ? p.waitForTimeout(ms) : Promise.resolve());
  const dialog = p.getByRole('dialog');
  const start = await state(p);
  assert.equal(start.place, 'street');
  await shot(p, 'street');
  await pause(2000);
  await button(p, 'Map').click();
  await dialog.getByRole('img', { name: 'Back Bay street map' }).waitFor();
  await shot(p, 'map');
  await pause(1450);
  await button(dialog, 'Street view').click();
  await dialog.getByRole('img', { name: 'Street location' }).waitFor();
  await pause(850);
  await p.keyboard.press('Escape');
  await button(p, 'View 28 Exeter rental').click();
  assert.match(await dialog.innerText(), /illustrative/);
  await shot(p, 'rental');
  await pause(1800);
  await button(dialog, 'Start guided tour').click();
  await p.mouse.move(3, 3);
  await waitFor(p, '[data-guided=true]');
  await moved(p, start, 3);
  assert.ok(+(await state(p)).time > +start.time);
  await p.waitForFunction(
    () => {
      const { x, z } = document.querySelector('main').dataset;
      return +x > 7 && +z > 16;
    },
    null,
    { timeout: 105000 },
  );
  await shot(p, 'approach');
  await waitFor(p, '[data-place=lobby]');
  await p.waitForTimeout(1350);
  await shot(p, 'lobby');
  await checkLiftView(p, false);
  await p.waitForFunction(() => +document.querySelector('main').dataset.floor >= 3);
  const moving = await state(p);
  assert.ok(+moving.height > 0 && +moving.height < 19.8);
  await shot(p, 'elevator');
  await waitFor(p, '[data-place=hall][data-floor="7"]');
  await p.waitForTimeout(600);
  await shot(p, 'hall');
  await waitFor(p, '[data-place=apartment][data-guided=false]');
  await p.waitForTimeout(1050);
  const inside = await state(p);
  assert.equal(+inside.height, 19.8);
  await shot(p, 'apartment');
  await pause(1500);
  await p.keyboard.press('m');
  const plan = dialog.getByRole('img', { name: 'Floor plan' });
  await plan.waitFor();
  await shot(p, 'floor-plan');
  await pause(1250);
  // Visit the window, then use the mouse to look down onto the street from level seven.
  const pt = await plan.evaluate((svg) => {
    const { x, y } = new DOMPoint(11.33, 26.4).matrixTransform(svg.getScreenCTM());
    return { x, y };
  });
  await p.mouse.click(pt.x, pt.y);
  await p.waitForFunction(() => {
    const { x, z } = document.querySelector('main').dataset;
    return Math.hypot(x - 11.33, z - 26.4) < 0.05;
  });
  await p.waitForTimeout(320);
  await p.mouse.move(930, 607);
  await p.mouse.down();
  await p.mouse.move(485, 222, { steps: 32 });
  await p.mouse.up();
  await p.waitForTimeout(420);
  await shot(p, 'window');
  await pause(1550);
  await p.mouse.down();
  await p.mouse.move(312, 645, { steps: 26 });
  await p.mouse.up();
  await pause(640);
  await p.keyboard.press('g');
  await waitFor(p, '[data-guided=true]');
  await checkLiftView(p, true);
  await waitFor(p, '[data-place=street][data-guided=false][data-floor="1"]', 55000);
  await pause(550);
  await p.keyboard.press('r');
  await waitFor(p, '[data-x="' + start.x + '"]');
  await p.keyboard.press('v');
  await waitFor(p, '[data-mode=drive]');
  const driving = await state(p);
  await p.keyboard.down('w');
  await moved(p, driving, 10);
  await shot(p, 'drive');
  await moved(p, driving, 21);
  await p.keyboard.up('w');
  await p.keyboard.down('Space');
  await p.waitForTimeout(840);
  await p.keyboard.up('Space');
  await p.keyboard.press('v');
  await waitFor(p, '[data-mode=walk]');
  const park = await state(p);
  assert.ok(Math.min(Math.abs(+park.x), Math.abs(+park.z)) > 6);
  await pause(1000);
  await button(p, 'Enable sound').click();
  await button(p, 'Mute sound').click();
  await p.keyboard.press('r');
  await waitFor(p, '[data-x="' + start.x + '"]');
  await pause(950);
}

// Follow Exeter past Boylston into the generated area without a teleport.
async function sprint(p) {
  const start = await state(p);
  await p.mouse.move(1050, 410);
  await p.mouse.down();
  await p.mouse.move(1050 - ((Math.PI - start.yaw) * 850) / 1.79, 360, { steps: 25 });
  await p.mouse.up();
  await p.keyboard.down('w');
  await moved(p, start, 2.7);
  const normal = +(await state(p)).speed;
  assert.ok(normal > 2.4 && normal < 2.6);
  await p.keyboard.down('Shift');
  await waitFor(p, '[data-sprint=true]');
  await p.waitForFunction(() => +document.querySelector('main').dataset.z > 23);
  assert.ok(+(await state(p)).speed > normal * 2);
  await shot(p, 'sprint');
  await waitFor(p, '[data-iz="1"]');
  await p.keyboard.press('h');
  await p.mouse.move(6, 6);
  await p.waitForFunction(() => +document.querySelector('main').dataset.z > 71);
  await shot(p, 'outdoors');
  await p.waitForFunction(() => +document.querySelector('main').dataset.z > 110);
  await p.keyboard.press('h');
  await p.keyboard.up('Shift');
  await waitFor(p, '[data-sprint=false]');
  await p.keyboard.up('w');
  await p.waitForTimeout(520);
  const end = await state(p);
  assert.ok(+end.z > 110 && end.place === 'street');
  assert.ok(Math.abs(+end.x - start.x) < 0.35);
  await shot(p, 'next-block');
  await button(p, 'Map').click();
  await shot(p, 'expanded-map');
  await p.waitForTimeout(950);
  await p.keyboard.press('Escape');
  await p.keyboard.press('r');
  await waitFor(p, '[data-iz="0"]');
  await p.waitForTimeout(750);
  assert.equal((await state(p)).z, start.z);
}
