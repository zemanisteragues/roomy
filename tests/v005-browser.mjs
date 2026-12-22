import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { url } from './chrome.mjs';

const output = 'screenshots/v005/';
const size = { width: 1440, height: 900 };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const wait = (page, selector) => page.locator('main' + selector).waitFor({ timeout: 30000 });
const shot = async (page, name, delay = 400) => {
  await page.waitForTimeout(delay);
  const bytes = await page.screenshot({ path: output + name + '.jpg', quality: 95 });
  assert.ok(bytes.length > 25000, 'Blank ' + name);
  const { mode, view, x, z, speed, home } = await page.locator('main').evaluate((m) => ({ ...m.dataset }));
  console.log(name, mode, view, x, z, speed, home);
};
async function ready(page, monitor) {
  monitor(page);
  await page.goto(url + '/v005');
  await page.locator('main[data-ready=true][data-view=third]').waitFor({ timeout: 65000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(620);
}
async function walkAndDrive(page) {
  const key = (k) => page.keyboard.press(k);
  const down = (k) => page.keyboard.down(k);
  const up = (k) => page.keyboard.up(k);
  const dialog = page.getByRole('dialog');
  await shot(page, 'street', 730);
  await down('Shift');
  await down('w');
  await page.waitForFunction(() => +document.querySelector('main').dataset.speed > 6);
  await shot(page, 'sprint', 540);
  await up('w');
  await up('Shift');
  await key('c');
  await wait(page, '[data-view=first]');
  await shot(page, 'first-person', 650);
  await key('c');
  await key('r');
  await key('v');
  await wait(page, '[data-mode=drive]');
  await shot(page, 'drive', 700);
  await down('w');
  await page.waitForFunction(() => +document.querySelector('main').dataset.x < -20);
  await up('w');
  await key('m');
  await dialog.waitFor();
  await shot(page, 'map', 720);

  // Click on the lawn west of Hereford, beyond the limits of v004.
  // Use the actual map projection so the pointer travels through the UI.
  const lawn = await dialog.locator('.tiles > svg').evaluate((el) => {
    const pt = new DOMPoint(-627, -121).matrixTransform(el.getScreenCTM());
    return [pt.x, pt.y];
  });
  await page.mouse.click(...lawn);
  await button(page, 'Explore here').waitFor();
  await shot(page, 'explore-here');
  await button(page, 'Explore here').click();
  await wait(page, '[data-mode=walk][data-offroad=true]');
  await page.waitForFunction(() => +document.querySelector('main').dataset.x < -600);
  await shot(page, 'mall', 850);
  await down('w');
  await page.waitForFunction(() => +document.querySelector('main').dataset.x < -629);
  await up('w');
  await key('v');
  await wait(page, '[data-mode=drive][data-offroad=true]');
  await page.waitForTimeout(480);
  await down('w');
  await page.waitForFunction(() => +document.querySelector('main').dataset.x < -640);
  await shot(page, 'offroad', 80);
  await up('w');
  await down('Space');
  await wait(page, '[data-speed="0.0"][data-offroad=true]');
  await up('Space');
  const parked = Number(await page.locator('main').getAttribute('data-x'));
  assert.ok(parked < -640 && parked > -710);
  await key('v');
  await wait(page, '[data-mode=walk][data-offroad=true]');
  await shot(page, 'parked', 660);
  await key('v');
  await wait(page, '[data-mode=drive][data-offroad=true]');
  assert.equal(Number(await page.locator('main').getAttribute('data-x')), parked);

  await button(page, 'Map and homes').click();
  await dialog.locator('.homeRow').filter({ hasText: 'Newbury Loft' }).click();
  await page.waitForTimeout(730);
  await button(dialog, 'Fast travel').click();
  await wait(page, '[data-home=demo-loft][data-mode=room][data-floor="3"][data-auto=false]');
  await shot(page, 'apartment', 1300);
  await button(page, 'Exit home').click();
  await wait(page, '[data-mode=visit][data-returning=true]');
  await page.waitForTimeout(940);
  await button(page, 'Skip ride').click();
  await wait(page, '[data-mode=walk][data-arrived=true][data-view=third]');
  await shot(page, 'arrival', 850);
  await key('f');
  await wait(page, '[data-home=demo-loft][data-mode=room]');
  await page.waitForTimeout(800);
}

export async function checkFreeRoam(browser, monitor) {
  mkdirSync(output, { recursive: true });
  const folder = process.env.ROAM_RECORD ? mkdtempSync(join(tmpdir(), 'roam-v005-')) : null;
  try {
    const page = await browser.newPage({
      viewport: size,
      ...(folder ? { recordVideo: { dir: folder, size } } : {}),
    });
    const video = page.video();
    const start = performance.now();
    await ready(page, monitor);
    const trim = (performance.now() - start) / 1000;
    await walkAndDrive(page);
    await page.close();
    if (video)
      execFileSync('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-ss',
        String(trim),
        '-i',
        await video.path(),
        '-an',
        '-pix_fmt',
        'yuv420p',
        '-codec:v',
        'libx264',
        '-crf',
        '18',
        '-movflags',
        '+faststart',
        output + 'walkthrough.mp4',
      ]);
  } finally {
    if (folder) rmSync(folder, { recursive: true, force: true });
  }
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  await ready(phone, monitor);
  await shot(phone, 'mobile');
  await button(phone, 'Switch to first person').tap();
  await wait(phone, '[data-view=first]');
  await button(phone, 'Switch to third person').tap();
  await wait(phone, '[data-view=third]');
  await button(phone, 'Map and homes').tap();
  await shot(phone, 'mobile-map');
  await button(phone, 'Close map').tap();
  await button(phone, 'Fast travel').tap();
  await wait(phone, '[data-home=demo-daylight][data-mode=room][data-floor="7"]');
  await button(phone, '360° photo').tap();
  await wait(phone, '[data-mode=photo]');
  await shot(phone, 'mobile-panorama', 650);
  await phone.close();
}

// Only run against a temporary library. This Massachusetts Ave building
// is outside the earlier extract, so it also exercises v005 ID validation.
export async function checkExpandedUpload(page, monitor) {
  await ready(page, monitor);
  const dialog = page.getByRole('dialog');
  await button(page, 'Add home').click();
  await dialog.getByRole('searchbox').fill('141 Massachusetts Ave');
  await dialog.locator('.choices button').filter({ hasText: 'b913' }).click();
  await dialog.getByLabel('Home name').fill('Back Bay test apartment');
  await dialog.getByLabel('Floor').fill('5');
  await dialog.locator('input[type=file]').setInputFiles('samples/originals/villa.jpg');
  const stored = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/v005/homes'),
    { timeout: 120000 },
  );
  await button(dialog, 'Add to map').click();
  const response = await stored;
  assert.ok(response.ok(), await response.text());
  const home = await response.json();
  assert.equal(home.buildingId, 'b913');
  assert.ok(home.plan.panorama && home.plan.objects.length);
  await wait(page, '[data-home="' + home.id + '"]');
  await page.reload();
  await wait(page, '[data-ready=true]');
  await button(page, 'Map and homes').click();
  await dialog.locator('.homeRow').filter({ hasText: home.title }).click();
  await button(dialog, 'Fast travel').click();
  await wait(page, '[data-home="' + home.id + '"][data-mode=room][data-floor="5"]');
  assert.ok(Number(await page.locator('main').getAttribute('data-x')) < -700);
  await button(page, '360° photo').click();
  await wait(page, '[data-mode=photo]');
  await shot(page, 'uploaded-photo', 880);
  await button(page, 'Exit home').click();
  await button(page, 'Skip ride').click();
  await wait(page, '[data-mode=walk][data-arrived=true]');
  await page.close();
}
