import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { url } from './chrome.mjs';

const output = 'screenshots/v006/';
const size = { width: 1440, height: 900 };
const button = (p, name) => p.getByRole('button', { name, exact: true });
const state = (p, selector) => p.locator('main' + selector).waitFor({ timeout: 60000 });
const ready = (p) => state(p, '[data-ready=true][data-area=boston]');
async function shot(page, name, delay = 850) {
  await page.waitForTimeout(delay);
  const bytes = await page.screenshot({ path: output + name + '.jpg', quality: 95 });
  assert.ok(bytes.length > 25000, 'Empty view at ' + name);
  const { x, z, mode, elevation } = await page.locator('main').evaluate((m) => ({ ...m.dataset }));
  console.log(name, mode, x, z, elevation + ' m');
  return Number(elevation);
}

export async function checkTerrain(browser, monitor) {
  mkdirSync(output, { recursive: true });
  const folder = process.env.ROAM_RECORD ? mkdtempSync(join(tmpdir(), 'roam-boston-')) : null;
  const p = await browser.newPage({
    viewport: size,
    ...(folder ? { recordVideo: { dir: folder, size } } : {}),
  });
  monitor(p);
  const video = p.video(),
    t0 = performance.now();
  const key = (k) => p.keyboard.press(k);
  const dialog = p.getByRole('dialog');
  const map = async () => {
    if (!(await dialog.isVisible())) await key('m');
    await dialog.waitFor();
  };
  const jump = async (name) => {
    await map();
    await dialog.locator('.stopRow5').filter({ hasText: name }).click();
    await dialog.waitFor({ state: 'hidden' });
    await state(p, '[data-mode=walk]');
  };
  try {
    await p.goto(url + '/v006');
    await ready(p);
    await p.waitForTimeout(1100);
    const trim = (performance.now() - t0) / 1000;
    const start = await shot(p, 'beacon-hill', 1200);
    assert.ok(start > 15);
    await key('v');
    await state(p, '[data-mode=drive]');
    await p.keyboard.down('w');
    await p.waitForFunction((y) => Number(document.querySelector('main').dataset.elevation) < y - 1.1, start);
    const lower = await shot(p, 'drive', 450);
    assert.ok(lower < start - 1);
    await p.keyboard.up('w');
    await p.keyboard.down('Space');
    await state(p, '[data-speed="0.0"]');
    await p.keyboard.up('Space');
    await key('v');
    await map();
    assert.equal(await dialog.locator('.stopRow5').count(), 12);
    await shot(p, 'map');
    await jump('Boston Common');
    await shot(p, 'common', 1300);
    await jump('Back Bay');
    await shot(p, 'back-bay');
    await jump('Dorchester Heights');
    const hill = await shot(p, 'dorchester', 1150);
    assert.ok(hill > 28);
    await p.keyboard.down('Shift');
    await p.keyboard.down('w');
    await p.waitForFunction((y) => Number(document.querySelector('main').dataset.elevation) < y - 1, hill);
    await p.keyboard.up('w');
    await p.keyboard.up('Shift');
    await jump('Fort Point');
    await key('v');
    await state(p, '[data-mode=drive]');
    await p.keyboard.down('w');
    await p.waitForFunction(() => Number(document.querySelector('main').dataset.x) > -1072);
    await p.keyboard.up('w');
    await shot(p, 'bridge', 340);
    await jump('UMass Boston');
    await shot(p, 'campus');
    await jump('HarborWalk');
    await shot(p, 'waterfront', 1250);
    await map();
    await dialog.locator('.homeRow').filter({ hasText: 'Harbor Point demo' }).click();
    await button(dialog, 'Go to door').click();
    await state(p, '[data-arrived=true][data-home=demo-harbor]');
    await shot(p, 'door');
    await p.keyboard.down('w');
    await state(p, '[data-mode=visit]');
    await p.keyboard.up('w');
    await state(p, '[data-stage=Elevator]');
    await shot(p, 'elevator', 1250);
    await state(p, '[data-mode=room]');
    await shot(p, 'apartment', 1550);
    const end = (performance.now() - t0) / 1000;
    await button(p, 'Exit home').click();
    await button(p, 'Skip ride').click();
    await state(p, '[data-arrived=true][data-mode=walk]');
    await p.close();
    if (video)
      execFileSync('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-ss',
        String(trim),
        '-i',
        await video.path(),
        '-t',
        String(end - trim),
        '-an',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'libx264',
        '-crf',
        '19',
        '-movflags',
        '+faststart',
        output + 'tour.mp4',
      ]);
  } finally {
    await p.close();
    if (folder) rmSync(folder, { recursive: true, force: true });
  }
  const m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  monitor(m);
  try {
    await m.goto(url + '/v006');
    await ready(m);
    await shot(m, 'mobile');
    await button(m, 'Map and homes').tap();
    await shot(m, 'mobile-map');
    // Test the tip of the selected pin in screen coordinates after mobile styles apply.
    assert.ok(
      await m.locator('dialog .homePin path[fill="#ba6128"]').evaluate((pin) => {
        const point = new DOMPoint(0, 6).matrixTransform(pin.getScreenCTM());
        const shape = pin.ownerSVGElement.querySelector('polygon[fill="#df9859"]');
        const rect = shape.getBoundingClientRect();
        return (
          point.x >= rect.left - 1 &&
          point.x <= rect.right + 1 &&
          point.y >= rect.top - 1 &&
          point.y <= rect.bottom + 1
        );
      }),
    );
    await m.locator('.stopRow5').filter({ hasText: 'Mission Hill' }).tap();
    await m.waitForFunction(() => Number(document.querySelector('main').dataset.elevation) > 45);
    await button(m, 'Drive').tap();
    await state(m, '[data-mode=drive]');
    await shot(m, 'mobile-drive');
    await button(m, 'Park').tap();
    await state(m, '[data-mode=walk]');
    await button(m, 'Add home').tap();
    await m.getByRole('searchbox').fill('Joy St');
    await m.locator('.choices button').first().tap();
    await m.getByLabel('Home name').waitFor();
  } finally {
    await m.close();
  }
}
