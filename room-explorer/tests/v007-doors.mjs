import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

// Exercise the visible 3D doors with real pointer events. The saved plan
// supplies the aiming angle only. Movement and ray picking run in Chrome.
export async function verifyDoors(p, home, shot, capture = false) {
  const {
    module: { Motion },
  } = await runnerImport('./lib/v001/motion.ts');
  const {
    module: { doorways, EXIT },
  } = await runnerImport('./lib/v007/suite.ts');
  const main = p.locator('main');
  const wait = (selector) => p.locator('main' + selector).waitFor({ timeout: 15000 });
  const pose = () =>
    main.evaluate((m) => ({
      x: +m.dataset.roomX,
      z: +m.dataset.roomZ,
      yaw: +m.dataset.roomYaw,
      index: +m.dataset.room,
    }));
  const { width, height } = p.viewportSize();
  const face = async (to) => {
    // Guided travel continues half a metre past the threshold so the
    // player clears the door. Aim from the actual end of that walk.
    await wait('[data-room-route="0"]');
    const { x, z, yaw, index } = await pose();
    const doors = doorways(
      home.layout,
      index,
      new Motion(home.layout.rooms[index].plan),
      index === 0 ? 'Elevator' : undefined,
    );
    const target = doors.find((d) => d.to === to);
    assert.ok(target, 'no reachable door to ' + to);
    const delta = Math.atan2(target.x - x, z - target.z) - yaw;
    let drag = (Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(850, height)) / 1.79;
    while (Math.abs(drag) > 0.2) {
      const dx = Math.sign(drag) * Math.min(width * 0.77, Math.abs(drag));
      await p.keyboard.down('Alt');
      await p.mouse.move(width * 0.5 - dx * 0.5, height * 0.45);
      await p.keyboard.up('Alt');
      await p.mouse.down();
      await p.mouse.move(width * 0.5 + dx * 0.5, height * 0.45, { steps: 5 });
      await p.mouse.up();
      drag -= dx;
    }
    await p.waitForTimeout(480);
    const now = await pose();
    assert.ok(Math.cos(now.yaw - yaw - delta) > 0.99, 'door should be centered');
  };
  const touch = await p.evaluate(() => navigator.maxTouchPoints > 0);
  const click = async () => {
    if (touch) return p.touchscreen.tap(width / 2, height / 2);
    await p.keyboard.down('Alt');
    await p.mouse.click(width / 2, height / 2);
    await p.keyboard.up('Alt');
  };
  if (home.layout.rooms.length === 2) {
    await p.keyboard.press('e');
    await p.waitForTimeout(400);
    assert.equal(await main.getAttribute('data-mode'), 'room', 'missing E target must not exit');
    await face(1);
    if (capture && !touch) {
      await p.keyboard.press('l');
      await wait('[data-locked=true]');
      await shot('door');
      await p.mouse.down();
      await p.mouse.up();
    } else {
      await shot('door');
      await click();
    }
    await wait('[data-room="1"][data-mode=room]');
    await shot('through');
    if (capture && !touch) {
      assert.equal(await main.getAttribute('data-locked'), 'true', 'keep mouse look through door');
      await p.keyboard.press('l');
      await wait('[data-locked=false]');
    }
    await face(0);
    await p.keyboard.press('e');
    await wait('[data-room="0"][data-mode=room]');
  }
  await face(EXIT);
  await shot('exit-door');
  await click();
  await wait('[data-mode=visit][data-returning=true]');
  await p.getByRole('button', { name: 'Skip ride' }).click();
  await wait('[data-mode=walk]');
  console.log('Verified visible door interaction for', home.title, touch ? 'with touch' : 'with mouse');
}
