// Generate a short stitched test recording from the two supplied panoramas.
// The browser picks a representative frame on the user's device.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, url } from './chrome.mjs';
const tmp = await mkdtemp(join(tmpdir(), 'roam-keyframes-'));
const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
try {
  const clip = join(tmp, 'walkthrough.mp4');
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    ...['daylight', 'villa'].flatMap((n) => ['-loop', '1', '-t', '1', '-i', 'public/rebuilt/' + n + '.jpg']),
    '-filter_complex',
    '[0:v]scale=1024:512,setsar=1[a];[1:v]scale=1024:512,setsar=1[b];[a][b]concat=n=2:v=1:a=0[out]',
    '-map',
    '[out]',
    '-pix_fmt',
    'yuv420p',
    '-c:v',
    'libx264',
    clip,
  ]);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const sent = [];
  page.on('request', (r) => {
    if (r.method() === 'POST') sent.push(r.url());
  });
  await page.goto(url + '/v007');
  await page.locator('main[data-ready=true]').waitFor({ timeout: 75000 });
  await page.getByRole('button', { name: 'Add home', exact: true }).click();
  await page.locator('.atlas7 .stopRow5').first().click();
  await page.getByLabel('360° video', { exact: true }).setInputFiles(clip);
  await page.locator('.frames7 button').first().waitFor();
  const n = await page.locator('.frames7 button').count();
  assert.ok(n >= 2 && n <= 6);
  assert.deepEqual(sent, []);
  await page.screenshot({ path: folder + '/frames.jpg', quality: 92 });
  if (process.env.ROAM_TEST_UPLOAD) {
    const result = page.waitForResponse((r) => r.url().endsWith('/v007/captures'), { timeout: 160000 });
    await page.getByRole('button', { name: 'Use frame 1' }).click();
    const res = await result;
    assert.equal(res.status(), 200);
    assert.ok((await res.json()).panorama);
    await page.locator('.photo7 img').waitFor();
    assert.equal(sent.length, 1);
  }
  assert.deepEqual(errors, []);
  console.log('Verified local video selection with', n, 'distinct frames.');
} finally {
  await browser.close();
  await rm(tmp, { recursive: true, force: true });
}
