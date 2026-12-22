import { launch, url } from '../tests/chrome.mjs';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = mkdtempSync(join(tmpdir(), 'roam-v001-'));
const browser = await launch();
try {
  const size = { width: 1280, height: 800 };
  const page = await browser.newPage({ viewport: size, recordVideo: { dir, size } });
  const wait = (ms) => page.waitForTimeout(ms);
  const key = async (k, ms) => {
    await page.keyboard.down(k);
    await wait(ms);
    await page.keyboard.up(k);
  };
  const button = (name) => page.getByRole('button', { name, exact: true }).click();
  const scene = (id) => page.locator('main[data-ready=true][data-room="' + id + '"]').waitFor();
  const recorder = page.video();
  const start = performance.now();
  await page.goto(url + '/v001');
  await scene('villa');
  const begin = (performance.now() - start) / 1000;
  await wait(1500);
  await button('Detected objects');
  await wait(1750);
  await page.locator('.finding').filter({ hasText: 'Coffee table' }).locator('button').first().click();
  await wait(950);
  await button('Locate in room');
  await wait(1250);
  await page.keyboard.press('r');
  await wait(650);
  await button('Open floor plan');
  await wait(1250);
  const dest = await page.locator('.map-frame svg').evaluate((svg) => {
    const { x, y } = new DOMPoint(0, -4.8).matrixTransform(svg.getScreenCTM());
    return { x, y };
  });
  await page.mouse.click(dest.x, dest.y);
  await page.waitForFunction(() => Number(document.querySelector('main').dataset.route) > 1);
  await page.waitForFunction(() => document.querySelector('main').dataset.route === '0', null, {
    timeout: 60000,
  });
  await key('ArrowRight', 840);
  await wait(1300);
  await button('Daylight Suite');
  await scene('daylight');
  await wait(740);
  await key('ArrowRight', 476);
  await wait(900);
  await button('Azure Loft');
  await scene('loft');
  await wait(1480);
  await page.keyboard.press('v');
  await wait(880);
  await key('w', 1110);
  await wait(1100);
  await page.close();
  mkdirSync('screenshots/v001', { recursive: true });
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-ss',
    String(begin),
    '-i',
    await recorder.path(),
    '-an',
    '-pix_fmt',
    'yuv420p',
    '-codec:v',
    'libx264',
    '-crf',
    '17',
    '-movflags',
    '+faststart',
    'screenshots/v001/walkthrough.mp4',
  ]);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
