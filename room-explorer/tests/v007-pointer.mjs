import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
try {
  const width = 1440,
    height = 900;
  const p = await browser.newPage({ viewport: { width, height } });
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (/GL_INVALID|shader error|context lost|framebuffer incomplete/i.test(m.text()))
      errors.push(m.text().slice(0, 320));
  });
  await p.addInitScript(() => localStorage.setItem('roam.graphics', 'High'));
  const menu = p.getByRole('dialog', { name: 'Pause menu' });
  const graphics = p.getByRole('dialog', { name: 'Graphics quality' });
  const button = (name) => p.getByRole('button', { name, exact: true });
  const sensitivity = menu.getByRole('slider', { name: 'Mouse sensitivity' });
  const invert = menu.getByRole('checkbox', { name: 'Invert vertical look' });
  const key = (k) => p.keyboard.press(k);
  const pose = () =>
    p.locator('main').evaluate(({ dataset: d }) => ({
      room: d.room,
      x: d.roomX,
      z: d.roomZ,
      yaw: Number(d.roomYaw),
      route: d.roomRoute,
    }));
  const captured = async (expected) => {
    await p.locator('main[data-locked=' + expected + ']').waitFor();
    await p.waitForFunction(
      (want) => document.pointerLockElement === (want ? document.querySelector('.viewport') : null),
      expected,
    );
    await p.locator('.aim7').waitFor({ state: expected ? 'visible' : 'hidden' });
  };
  const shot = async (name) => {
    await p.waitForTimeout(350);
    await p.screenshot({ path: folder + '/' + name + '.jpg', quality: 94 });
  };

  await p.goto(url + '/v007?tour=demo-daylight');
  await p.locator('main[data-ready=true][data-mode=room][data-room="0"]').waitFor({ timeout: 75000 });
  await button('Continuous mouse look').waitFor();
  const before = await pose();
  // Click the floor. This first press should only capture the mouse, with
  // no route to the point under the cursor or through the centre reticle.
  await p.mouse.click(width / 2, 590);
  await captured(true);
  await shot('mouse-look');
  assert.deepEqual(await pose(), before, 'the capture click must not start walking');
  const aim = await p.locator('.aim7').boundingBox();
  assert.ok(Math.abs(aim.x + aim.width / 2 - width / 2) < 1);
  assert.ok(Math.abs(aim.y + aim.height / 2 - height / 2) < 1);

  // Real pointer input travels more than two screen widths in one stroke.
  // Read the simulated heading to distinguish this from a CSS-hidden cursor.
  await p.mouse.move(width / 2 + 3200, 590, { steps: 24 });
  await p.waitForFunction(
    (yaw) => Number(document.querySelector('main').dataset.roomYaw) - yaw > Math.PI * 2,
    before.yaw,
  );
  await captured(true);
  await key('Escape');
  await captured(false);
  await menu.waitFor();
  await shot('pause-menu');
  const paused = await pose();
  const previous = await sensitivity.inputValue();
  await sensitivity.press('ArrowRight');
  const setting = await sensitivity.inputValue();
  assert.notEqual(setting, previous);
  await invert.check();
  await p.mouse.move(1220, 420);
  await p.keyboard.down('w');
  await p.waitForTimeout(240);
  assert.deepEqual(await pose(), paused, 'movement leaked into the pause menu');
  await button('Resume').click();
  await menu.waitFor({ state: 'hidden' });
  await captured(true);
  await p.waitForTimeout(240);
  await p.keyboard.up('w');
  assert.deepEqual(await pose(), paused, 'a paused key or mouse movement leaked into play');

  await key('q');
  await graphics.waitFor();
  await captured(false);
  assert.equal(await menu.count(), 0);
  await button('Done').click();
  await graphics.waitFor({ state: 'hidden' });
  await captured(false);
  await key('Escape');
  await menu.waitFor();
  assert.equal(await sensitivity.inputValue(), setting);
  assert.equal(await invert.isChecked(), true);
  await button('Use cursor').click();
  await menu.waitFor({ state: 'hidden' });
  await captured(false);
  const free = await pose();
  await p.mouse.move(960, 440);
  await p.waitForTimeout(230);
  assert.deepEqual(await pose(), free, 'first movement reused an old cursor position');
  await key('l');
  await captured(true);
  await key('l');
  await captured(false);
  assert.equal(await menu.count(), 0);
  assert.deepEqual(errors, []);
  console.log('v007 native mouse capture, full turn, pause settings and free cursor passed');
} finally {
  await browser.close();
}
