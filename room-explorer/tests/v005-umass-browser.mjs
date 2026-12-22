import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { url } from './chrome.mjs';

const output = 'screenshots/v005/umass/';
const size = { width: 1440, height: 900 };
const button = (p, name) => p.getByRole('button', { name, exact: true });
const state = (p, selector) => p.locator('main' + selector).waitFor({ timeout: 60000 });
const ready = (p, region) => state(p, '[data-ready=true][data-area="' + region + '"]');
async function shot(page, name, delay = 550) {
  await page.waitForTimeout(delay);
  const bytes = await page.screenshot({ path: output + name + '.jpg', quality: 95 });
  assert.ok(bytes.length > 25000, 'Empty view at ' + name);
  const { area, x, z, mode } = await page.locator('main').evaluate((m) => ({ ...m.dataset }));
  console.log(name, area, mode, x, z);
}

export async function checkCampus(browser, monitor) {
  mkdirSync(output, { recursive: true });
  const folder = process.env.ROAM_RECORD ? mkdtempSync(join(tmpdir(), 'roam-umass-')) : null;
  const p = await browser.newPage({
    viewport: size,
    ...(folder ? { recordVideo: { dir: folder, size } } : {}),
  });
  monitor(p);
  const video = p.video(),
    t0 = performance.now();
  const key = (k) => p.keyboard.press(k);
  const dialog = p.getByRole('dialog');
  const jump = async (name) => {
    if (!(await dialog.isVisible())) await key('m');
    await dialog.locator('.stopRow5').filter({ hasText: name }).click();
    await dialog.waitFor({ state: 'hidden' });
    await state(p, '[data-mode=walk]');
  };
  try {
    await p.goto(url + '/v005');
    await ready(p, 'back-bay');
    await key('m');
    await dialog.getByRole('link', { name: 'UMass Boston' }).click();
    await ready(p, 'umass');
    assert.equal(new URL(p.url()).pathname, '/v005/umass');
    await p.waitForTimeout(500);
    const trim = (performance.now() - t0) / 1000;
    await shot(p, 'campus-center', 1250);
    await p.keyboard.down('Shift');
    await p.keyboard.down('w');
    await p.waitForFunction(() => Number(document.querySelector('main').dataset.x) < 199);
    await p.keyboard.up('w');
    await p.keyboard.up('Shift');
    await button(p, 'Map and homes').click();
    assert.equal(await dialog.locator('.stopRow5').count(), 6);
    await shot(p, 'map', 900);
    await jump('University Drive');
    await key('v');
    await state(p, '[data-mode=drive]');
    await shot(p, 'university-drive', 450);
    await p.keyboard.down('w');
    await p.waitForFunction(() => Number(document.querySelector('main').dataset.x) > 276);
    await p.keyboard.up('w');
    await p.keyboard.down('Space');
    await state(p, '[data-speed="0.0"]');
    await p.keyboard.up('Space');
    await key('v');
    await state(p, '[data-mode=walk]');
    await jump('HarborWalk');
    await shot(p, 'harborwalk', 1100);
    await p.keyboard.down('w');
    await p.waitForFunction(() => Number(document.querySelector('main').dataset.z) < -68);
    await p.keyboard.up('w');
    await jump('JFK Library');
    await shot(p, 'jfk-library', 1200);
    await jump('Campus quad');
    await shot(p, 'quad', 820);
    await jump('Harbor Point');
    await shot(p, 'harbor-point', 810);
    await button(p, 'Go to door').click();
    await state(p, '[data-arrived=true]');
    await shot(p, 'door');
    await button(p, 'Fast travel').click();
    await state(p, '[data-home=demo-harbor][data-mode=room]');
    await shot(p, 'demo-apartment', 950);
    // Keep the trip back to Back Bay in the test, outside the campus tour.
    if (video) await p.waitForTimeout(1100);
    const end = (performance.now() - t0) / 1000;
    await button(p, 'Exit home').click();
    await button(p, 'Skip ride').click();
    await state(p, '[data-arrived=true][data-mode=walk]');
    await key('m');
    await dialog.getByRole('link', { name: 'Back Bay' }).click();
    await ready(p, 'back-bay');
    await state(p, '[data-home=demo-daylight]');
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
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  monitor(mobile);
  await mobile.goto(url + '/v005/umass');
  await ready(mobile, 'umass');
  await shot(mobile, 'mobile');
  await button(mobile, 'Map and homes').tap();
  await shot(mobile, 'mobile-map');
  await mobile.locator('.stopRow5').filter({ hasText: 'HarborWalk' }).tap();
  await mobile.waitForFunction(() => Number(document.querySelector('main').dataset.x) > 440);
  await shot(mobile, 'mobile-waterfront');
  await button(mobile, 'Drive').tap();
  await state(mobile, '[data-mode=drive]');
  await button(mobile, 'Park').tap();
  await state(mobile, '[data-mode=walk]');
  await button(mobile, 'Add home').tap();
  await mobile.getByRole('searchbox').fill('260 Mt Vernon');
  await mobile.locator('.choices button').filter({ hasText: 'b25431' }).tap();
  await mobile.getByLabel('Home name').waitFor();
  await mobile.close();
}
