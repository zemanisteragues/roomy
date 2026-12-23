import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v008';
await mkdir(folder, { recursive: true });
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(14000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (
      /GL_INVALID|shader error|context lost|framebuffer incomplete|failed to compile|error while parsing WGSL/i.test(
        m.text(),
      )
    )
      errors.push(m.text().slice(0, 800));
  });
  await page.addInitScript(() => localStorage.setItem('roam.graphics', 'High'));
  const key = (k) => page.keyboard.press(k);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const main = page.locator('main');
  const recover = button('Recover now');
  const shot = (name) => page.screenshot({ path: folder + '/' + name + '.jpg', quality: 94 });
  const sampled = () =>
    main.evaluate(({ dataset: d }) => ({
      x: +d.x,
      z: +d.z,
      speed: +d.speed,
      bed: +d.elevation,
      time: +d.immersion,
      mode: d.mode,
    }));
  async function enter(camera) {
    await key('m');
    await button('Places').click();
    await page.locator('.stopRow5').filter({ hasText: 'HarborWalk' }).first().click();
    await page.locator('main[data-mode="walk"][data-x="453.00"]').waitFor();
    await key('v');
    await page.locator('main[data-mode="drive"]').waitFor();
    if (camera) await key(camera);
    await page.waitForTimeout(850);
    await page.keyboard.down('d');
    await page.keyboard.down('w');
    await recover.waitFor();
    await page.keyboard.up('w');
    await page.keyboard.up('d');
  }
  async function backOnShore() {
    await recover.waitFor({ state: 'hidden' });
    const result = await sampled();
    assert.ok(result.bed > 0.1 && Math.hypot(result.x - 453, result.z + 64) < 30);
    assert.equal(result.mode, 'drive');
    assert.ok(Math.abs(result.speed) < 0.1);
    return result;
  }
  await page.goto(url + '/v008');
  await page.locator('main[data-ready=true]').waitFor({ timeout: 70000 });
  await button('Enable city and driving sounds').click();
  await enter();
  const hit = await sampled();
  console.log('Impact', hit);
  await page.waitForFunction(() => Number(document.querySelector('main').dataset.immersion) > 0.45);
  await shot('splash');
  await key('v');
  assert.ok(hit.bed < 0 && hit.speed > 5);
  await page.waitForFunction(() => Number(document.querySelector('main').dataset.immersion) > 1.8);
  const drift = await sampled();
  console.log('Drift', drift);
  assert.ok(Math.abs(drift.speed) < hit.speed * 0.2 && Math.hypot(drift.x - hit.x, drift.z - hit.z) > 1);
  await shot('sinking');
  await key('q');
  await page.getByRole('dialog', { name: 'Graphics quality' }).waitFor();
  await page.waitForTimeout(180);
  const paused = await sampled();
  await page.waitForTimeout(380);
  assert.deepEqual(await sampled(), paused);
  await button('Done').click();
  await page.waitForFunction(() => Number(document.querySelector('main').dataset.immersion) > 3.35);
  await shot('submerged');
  console.log('Auto', await backOnShore());
  await page.waitForTimeout(350);
  await shot('recovered');
  await enter('3');
  await key('r');
  await backOnShore();
  await page.locator('[data-camera=Cockpit]').waitFor();
  await enter('1');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(420);
  await shot('water-mobile');
  const box = await recover.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844);
  await recover.click();
  await backOnShore();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
