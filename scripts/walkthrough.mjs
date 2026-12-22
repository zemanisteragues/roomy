import { launch, url } from '../tests/chrome.mjs';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const dir = mkdtempSync(join(tmpdir(), 'roam-video-'));
const browser = await launch();
try {
  const size = { width: 1280, height: 800 };
  const page = await browser.newPage({ viewport: size, recordVideo: { dir, size } });
  const wait = (ms) => page.waitForTimeout(ms);
  const key = async (code, ms) => {
    await page.keyboard.down(code);
    await wait(ms);
    await page.keyboard.up(code);
  };
  const scene = async (name, model) => {
    if (name) await page.getByRole('button', { name, exact: true }).click();
    await page.locator('main[data-model="' + model + '.glb"][data-ready=true]').waitFor();
    await page.mouse.move(836, 334);
    await wait(430);
  };
  const recorder = page.video();
  const start = performance.now();
  await page.goto(url);
  await scene(null, 'villa');
  const begin = (performance.now() - start) / 1000;
  await wait(900);
  await key('ArrowLeft', 545);
  await wait(580);
  await scene('Daylight Suite', 'daylight');
  await key('ArrowRight', 710);
  await wait(620);
  await scene('Azure Loft', 'loft');
  await wait(640);
  await scene('Gallery Lounge', 'lounge');
  await key('w', 840);
  await wait(300);
  await key('ArrowRight', 1280);
  await wait(940);
  await scene('Skyline Studio', 'studio');
  await key('ArrowRight', 1080);
  await wait(740);
  await scene('Brick Passage', 'passage');
  await wait(800);
  await page.keyboard.press('v');
  await wait(630);
  await key('w', 1870);
  await wait(960);
  await page.keyboard.press('v');
  await wait(1200);
  await page.close();
  const video = await recorder.path();
  mkdirSync('screenshots', { recursive: true });
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-ss',
    String(begin),
    '-i',
    video,
    '-an',
    '-pix_fmt',
    'yuv420p',
    '-codec:v',
    'libx264',
    '-crf',
    '17',
    '-movflags',
    '+faststart',
    'screenshots/walkthrough.mp4',
  ]);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
