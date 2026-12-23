import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

// Exercise the public controls all the way from a room to the street and
// back. No time skips, inspection hooks or position writes in the scene.
const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
const width = 1440,
  height = 900;
const p = await browser.newPage({ viewport: { width, height } });
p.setDefaultTimeout(25000);
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (msg) => {
  if (msg.type() === 'error' && /WebGL|GL_INVALID|shader|rendering component/i.test(msg.text()))
    errors.push(msg.text().slice(0, 300));
});
const button = (name) => p.getByRole('button', { name, exact: true });
const wait = (selector) => p.locator('main' + selector).waitFor();
const state = () => p.locator('main').evaluate((e) => ({ ...e.dataset }));
async function shot(name) {
  await p.waitForTimeout(500);
  await p.screenshot({ path: folder + '/' + name + '.jpg', quality: 94 });
  console.log(name);
}
async function walk(key, until) {
  await p.keyboard.down(key);
  try {
    await until();
  } finally {
    await p.keyboard.up(key);
    // The HUD samples the last completed simulation step every 75 ms.
    await p.waitForTimeout(320);
  }
}
async function turn(radians) {
  // Reposition the pointer between strokes while holding the free-cursor key.
  const dx = (radians * 850) / 1.79;
  const steps = Math.ceil(Math.abs(dx) / 1000);
  for (let i = 0; i < steps; i++) {
    await p.keyboard.down('Alt');
    await p.mouse.move(720, 400);
    await p.keyboard.up('Alt');
    await p.mouse.move(720 - dx / (2 * steps), 400);
    await p.mouse.move(720 + dx / (2 * steps), 400, { steps: 4 });
  }
  await p.waitForTimeout(400);
}
async function ride(up) {
  const target = up ? 'Go to floor 7' : 'Go to lobby';
  const call = button('Call elevator');
  await walk('w', () => call.waitFor());
  const stop = await state();
  if (up) await call.click();
  else await p.keyboard.press('e');
  await wait('[data-lift="1.00"]');
  assert.equal((await state()).visitZ, stop.visitZ, 'calling the elevator must not auto-board');
  if (!up) await shot('lift-boarding');
  await walk('w', () => button(target).waitFor());
  const inside = await state();
  assert.equal(inside.stage, 'Elevator');
  let facing = 0;
  if (up) await p.keyboard.press('e');
  else {
    // Look directly at the brass panel and project the cab's two button
    // centres into the viewport. Clicking 7 while on 7 must do nothing.
    const distance = 12.55 + Number(inside.visitZ);
    facing = Math.atan2(0.933, distance);
    await turn(facing);
    await shot('lift-controls');
    const focal = height / (2 * Math.tan((69 * Math.PI) / 360));
    const y = (buttonHeight) => height / 2 + (focal * (1.61 - buttonHeight)) / Math.hypot(distance, 0.933);
    await p.keyboard.down('Alt');
    await p.mouse.click(width / 2, y(1.49));
    await p.waitForTimeout(240);
    assert.equal((await state()).lift, '1.00');
    await p.mouse.click(width / 2, y(1.19));
    await p.keyboard.up('Alt');
  }
  await wait('[data-lift="0.00"]');
  await turn(Math.PI - facing);
  const turned = await state();
  assert.ok(Math.cos(+turned.visitYaw) < -0.998, 'player looks around during the ride');
  await wait('[data-lift="1.00"][data-floor="' + (up ? 7 : 1) + '"]');
  assert.equal((await state()).visitZ, inside.visitZ, 'arrival must not auto-exit');
  if (!up) await shot('lift-lobby');
}
try {
  await p.addInitScript(() => localStorage.setItem('roam.graphics', 'High'));
  await p.goto(url + '/v007?tour=demo-daylight');
  await p.locator('main[data-ready=true][data-mode=room][data-room="0"]').waitFor({ timeout: 75000 });
  await p.waitForTimeout(1200);
  const before = await state();
  await turn(0.5);
  assert.ok(+(await state()).roomYaw > +before.roomYaw + 0.45);
  if (await button('Continuous mouse look').count()) {
    await p.keyboard.press('l');
    await wait('[data-locked=true]');
    await p.keyboard.press('Escape');
    await wait('[data-locked=false]');
    await button('Use cursor').click();
  }
  await button('Gallery').click();
  await wait('[data-room="2"][data-room-route="0"]');
  await walk('s', () => wait('[data-room="0"]'));
  await p.waitForTimeout(350);
  const back = await state();
  assert.equal(back.openDoor, '2');
  assert.equal(back.mode, 'room');
  await shot('gallery-doorway');
  await walk('w', () => wait('[data-room="2"]'));
  await shot('gallery-walk');
  await button('Exit home').click();
  await wait('[data-stage=Hall]');
  const hall = await state();
  await p.waitForTimeout(1000);
  assert.equal((await state()).visitZ, hall.visitZ);
  await ride(false);
  await walk('w', () => wait('[data-mode=walk]'));
  const outside = await state();
  await turn(0.5);
  assert.ok(+(await state()).yaw > +outside.yaw + 0.45);
  // E at the entrance enters the building but waits for player movement.
  await p.keyboard.press('e');
  await wait('[data-mode=visit][data-stage=Entrance]');
  await walk('w', () => wait('[data-stage=Lobby]'));
  await shot('lift-entrance');
  await ride(true);
  await walk('w', () =>
    p.waitForFunction(() => {
      const d = document.querySelector('main').dataset;
      return d.stage === 'Hall' && +d.visitZ > -8.1;
    }),
  );
  await wait('[data-stage=Hall][data-unit="1.00"]');
  await shot('lift-apartment');
  await walk('w', () => wait('[data-mode=room][data-room="0"]'));
  await shot('lift-return');
  assert.deepEqual(errors, []);
} catch (err) {
  console.error(await state(), errors);
  await shot('walk-failure');
  throw err;
} finally {
  await browser.close();
}
