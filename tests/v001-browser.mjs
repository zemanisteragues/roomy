import { mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { url } from './chrome.mjs';
const plans = JSON.parse(readFileSync('public/rebuilt/index.json', 'utf8'));
const button = (page, name) => page.getByRole('button', { name, exact: true });
const ready = async (p, id) => {
  await p.locator('main[data-ready=true][data-room="' + id + '"]').waitFor({ timeout: 45000 });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(350);
};
const screenshot = async (p, key) => {
  await p.mouse.move(2, 2);
  const image = await p.screenshot({
    path: 'screenshots/v001/' + key + '.jpg',
    quality: 94,
    animations: 'disabled',
  });
  assert.ok(image.length > 25000, 'Unexpected blank frame');
  console.log('Captured v001/' + key);
};
const testDistance = (p, min) =>
  p.waitForFunction(
    ({ min, spawn }) => {
      const { x, z } = document.querySelector('main').dataset;
      return Math.hypot(+x - spawn[0], +z - spawn[1]) > min;
    },
    { min, spawn: plans[0].spawn },
  );

async function desktop(p, imports) {
  await p.goto(url + '/v001');
  await ready(p, 'villa');
  await screenshot(p, 'villa');
  await button(p, 'Detected objects').click();
  await p.locator('.match strong', { hasText: 'Curved sofa' }).waitFor();
  await screenshot(p, 'detections');
  await button(p, 'Hide Coffee table').click();
  await p.locator('main[data-objects="' + (plans[0].objects.length - 1) + '"]').waitFor();
  await button(p, 'Restore Coffee table').click();
  await p.locator('main[data-objects="' + plans[0].objects.length + '"]').waitFor();
  await button(p, 'Locate in room').click();
  await p.locator('.focused').waitFor();
  await p.waitForTimeout(240);
  await screenshot(p, 'locate');
  await p.keyboard.press('r');
  await p.waitForTimeout(350);
  await button(p, 'Open floor plan').click();
  await screenshot(p, 'floor-plan');
  // This spot is deliberately behind the curved sofa. The direct path is blocked.
  const target = await p.locator('.map-frame svg').evaluate((svg) => {
    const { x, y } = new DOMPoint(0, -4.8).matrixTransform(svg.getScreenCTM());
    return { x, y };
  });
  await p.mouse.click(target.x, target.y);
  await p.waitForFunction(() => Number(document.querySelector('main').dataset.route) > 1);
  await testDistance(p, 1.2);
  await screenshot(p, 'detour');
  await p.waitForFunction(
    () => {
      const { x, z, route } = document.querySelector('main').dataset;
      return route === '0' && Math.hypot(+x, +z + 4.8) < 0.04;
    },
    null,
    { timeout: 60000 },
  );
  await button(p, 'Detected objects').click();
  await button(p, 'Locate in room').click();
  await p.waitForTimeout(360);
  await p.locator('.focused').click();
  await screenshot(p, 'behind-sofa');
  await button(p, 'Reset view').click();
  await p.waitForTimeout(350);
  await p.mouse.click(770, 660);
  await testDistance(p, 0.28);
  await p.keyboard.press('r');
  await p.waitForTimeout(240);
  await button(p, 'Drive').click();
  await p.keyboard.down('w');
  await testDistance(p, 0.35);
  await p.keyboard.up('w');
  await p.waitForTimeout(350);
  await screenshot(p, 'drive');
  await p.keyboard.press('v');
  await p.waitForTimeout(270);
  const [download] = await Promise.all([
    p.waitForEvent('download', { timeout: 60000 }),
    button(p, 'Download room').click(),
  ]);
  const bytes = readFileSync(await download.path());
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  for (const o of plans[0].objects)
    assert.ok(json.nodes.some((n) => n.name === o.id && n.extras?.label === o.label));
  assert.ok(json.images?.length > 4);
  mkdirSync('artifacts/v001', { recursive: true });
  await download.saveAs('artifacts/v001/garden-villa.glb');
  console.log('GLB export', bytes.length, 'bytes and', json.meshes.length, 'meshes');
  for (const plan of plans.slice(1)) {
    await button(p, 'Next space').click();
    await ready(p, plan.id);
    assert.equal(await p.locator('main').getAttribute('data-objects'), String(plan.objects.length));
    await screenshot(p, plan.id);
  }
  if (imports) {
    const path = 'samples/originals/studio.jpg';
    const id = createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 24);
    await button(p, 'Import').click();
    await p.locator('input[type=file]').setInputFiles(path);
    await ready(p, id);
    assert.ok(Number(await p.locator('main').getAttribute('data-objects')) > 0);
    await p.reload();
    await ready(p, 'villa');
    await button(p, 'Choose a space').click();
    await button(p.getByRole('dialog'), 'studio').click();
    await ready(p, id);
    console.log('Verified local v001 import and reload');
  }
  await p.locator('a.brand').click();
  await p.locator('main[data-ready=true][data-model="villa.glb"]').waitFor();
}
async function touch(p) {
  await p.goto(url + '/v001');
  await ready(p, 'villa');
  await screenshot(p, 'mobile');
  await button(p, 'Detected objects').tap();
  await screenshot(p, 'mobile-objects');
  await button(p, 'Close').tap();
  const box = await p.locator('.joystick').boundingBox();
  const session = await p.context().newCDPSession(p);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + 6 }],
  });
  await testDistance(p, 0.16);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await button(p, 'Drive').tap();
  await p.waitForTimeout(460);
  await screenshot(p, 'mobile-drive');
}

export async function checkReconstruction(browser, monitor, imports) {
  mkdirSync('screenshots/v001', { recursive: true });
  for (const [test, options] of [
    [desktop, { viewport: { width: 1440, height: 900 } }],
    [touch, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }],
  ]) {
    const page = await browser.newPage(options);
    monitor(page);
    try {
      await test(page, imports);
    } catch (error) {
      await page.screenshot({ path: '.cache-v001-failure.jpg' });
      throw error;
    } finally {
      await page.close();
    }
  }
}
