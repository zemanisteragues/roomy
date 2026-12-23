import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /GL_INVALID|WebGL|shader/i.test(m.text())) errors.push(m.text());
  });
  page.setDefaultTimeout(20000);
  const key = (code) => page.keyboard.press(code);
  const state = () =>
    page.locator('main').evaluate((m) => ({
      x: Number(m.dataset.x),
      z: Number(m.dataset.z),
      y: Number(m.dataset.elevation),
      impact: m.dataset.impact,
    }));
  async function jump(place) {
    await key('m');
    await page.getByRole('button', { name: 'Places', exact: true }).click();
    await page
      .locator('.stopRow5')
      .filter({ has: page.getByText(place, { exact: true }) })
      .click();
    await page.locator('main[data-mode=walk]').waitFor();
    await key('v');
    await page.locator('main[data-mode=drive]').waitFor();
    // Let the door animation finish before measuring the drive.
    await page.waitForTimeout(1400);
  }
  async function capture(name) {
    const frame = await page.screenshot({ path: folder + '/' + name + '.jpg', quality: 95 });
    assert.ok(frame.length > 40000, 'Empty frame at ' + name);
    console.log(name, await state());
  }
  const advance = async (target) => {
    await page.keyboard.down('w');
    await page.waitForFunction(target);
    const at = await state();
    assert.equal(at.impact, undefined);
    return at;
  };
  const release = async () => {
    await page.keyboard.up('w');
    await key('v');
  };

  await page.goto(url + '/v007');
  await page.locator('main[data-version=v007][data-ready=true]').waitFor({ timeout: 60000 });
  await jump('I-93 North');
  await capture('viaduct');
  // Record the player's height at the same northing from both approaches.
  const upper = await advance(() => Number(document.querySelector('main').dataset.z) < -3285);
  assert.ok(upper.y > 12 && upper.y < 13);
  await release();
  await jump('Underpass');
  await capture('underpass');
  const lower = await advance(() => Number(document.querySelector('main').dataset.z) < -3285);
  assert.ok(Math.abs(lower.x - upper.x) < 5, 'the drives must overlap horizontally');
  assert.ok(upper.y - lower.y > 6, 'the lower car should stay below the elevated roadway');
  await release();
  await jump('Tunnel');
  await capture('tunnel');
  const floor = await advance(() => Number(document.querySelector('main').dataset.z) > -3453);
  assert.ok(floor.y > 0.4 && floor.y < 0.8);
  await capture('tunnel-inside');
  const out = await advance(() => Number(document.querySelector('main').dataset.z) > -3380);
  assert.ok(out.y > 2 && out.y > floor.y);
  await release();
  await jump('Back Bay');
  await capture('newbury');
  assert.deepEqual(errors, []);
  console.log('v007 crossing checks passed');
} finally {
  await browser.close();
}
