import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const latest = process.argv.includes('--v008');
const version = latest ? 'v008' : 'v007';
const folder = process.env.ROAM_SHOTS ?? 'screenshots/' + version;
await mkdir(folder, { recursive: true });
const browser = await launch();
try {
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (/GL_INVALID|shader error|context lost|framebuffer incomplete/i.test(m.text()))
        errors.push(m.text().slice(0, 320));
    });
    p.setDefaultTimeout(12000);
    await p.addInitScript(() => {
      localStorage.setItem('roam.graphics', 'High');
      const hooks = (window.__THREE_DEVTOOLS__ = new EventTarget());
      const scenes = [];
      hooks.addEventListener('observe', ({ detail }) => {
        if (detail.isScene) scenes.push(detail);
      });
      window.chassis = () => {
        for (const scene of scenes) {
          const car = scene.getObjectByName('Roam gt');
          if (!car) continue;
          const body = car.children[1];
          let marks = false;
          scene.traverseVisible((o) => {
            if (
              o.material?.vertexColors &&
              o.geometry?.attributes.color?.itemSize === 4 &&
              o.geometry.index?.count === 1536 &&
              o.geometry.attributes.color.array.some((c, i) => i % 4 === 3 && c > 0.03)
            )
              marks = true;
          });
          return { roll: body.rotation.z, pitch: body.rotation.x, marks };
        }
      };
    });
    const main = p.locator('main');
    const data = () => main.evaluate((e) => ({ ...e.dataset }));
    const shot = async (name) => p.screenshot({ path: folder + '/' + name + '.jpg', quality: 94 });
    await p.goto(url + '/' + version);
    await p.locator('main[data-ready=true][data-mode=walk]').waitFor({ timeout: 75000 });
    if (latest && !mobile) {
      await p.keyboard.press('m');
      await p.getByRole('button', { name: 'Places', exact: true }).click();
      await p.locator('.stopRow5').filter({ hasText: 'Underpass' }).first().click();
      await p.locator('.hudLocation').getByText('Underpass', { exact: true }).waitFor();
      await p.waitForTimeout(950);
    }
    await p.keyboard.press('v');
    await p.locator('main[data-mode=drive]').waitFor();
    const button = p.getByRole('button', { name: 'Handbrake', exact: true });
    await button.waitFor();
    if (mobile) {
      const box = await button.boundingBox();
      assert.ok(box.x > 0 && box.y + box.height < 844);
      const client = await p.context().newCDPSession(p);
      const touch = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
      await touch('touchStart', [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }]);
      await p.locator('main[data-handbrake=true]').waitFor();
      await p.waitForTimeout(840);
      await shot('handbrake-touch');
      await touch('touchCancel', []);
      await p.locator('main[data-handbrake=false]').waitFor();
      assert.deepEqual(errors, []);
      await p.close();
      continue;
    }
    await p.waitForTimeout(850);
    await shot('physics-controls');
    await p.keyboard.press('h');
    await p.keyboard.down('w');
    await p.waitForFunction(() => +document.querySelector('main').dataset.speed > 6);
    const squat = await p.evaluate(() => window.chassis());
    assert.ok(squat.pitch > 0.002, JSON.stringify(squat));
    await p.waitForFunction(
      (minimum) => +document.querySelector('main').dataset.speed > minimum,
      latest ? 12.2 : 14,
    );
    const straight = await data();
    await p.keyboard.down('d');
    if (latest) await p.waitForTimeout(235);
    await p.keyboard.down('Shift');
    await p.waitForFunction(
      () => {
        const d = document.querySelector('main').dataset;
        return d.handbrake === 'true' && +d.slip > 0.85 && +d.drift < -0.18;
      },
      undefined,
      { timeout: 2500 },
    );
    if (latest) await p.waitForTimeout(100);
    const slide = await data();
    await p.keyboard.up('d');
    await p.keyboard.up('Shift');
    if (latest) await p.waitForTimeout(110);
    await p.keyboard.up('w');
    await p.keyboard.down('Space');
    const corner = await p.evaluate(() => window.chassis());
    await shot('handbrake-turn');
    assert.ok(corner.marks && Math.abs(corner.roll) > 0.006, JSON.stringify(corner));
    assert.ok(+slide.speed > 7 && +slide.yaw > +straight.yaw + 0.18);
    await p.waitForFunction(() => window.chassis().pitch < -0.008, undefined, { timeout: 1500 });
    const dive = await p.evaluate(() => window.chassis());
    await p.waitForFunction(
      () => {
        const d = document.querySelector('main').dataset;
        return +d.speed === 0 && +d.slip === 0 && d.handbrake === 'false';
      },
      undefined,
      { timeout: 6000 },
    );
    await p.keyboard.up('Space');
    await p.waitForTimeout(900);
    const rest = await p.evaluate(() => window.chassis());
    assert.ok(Math.abs(rest.roll) < 0.005 && Math.abs(rest.pitch) < 0.005, JSON.stringify(rest));
    await shot('physics-stop');
    console.log(latest ? 'Underpass' : 'Beacon Hill', {
      drift: slide.drift,
      speed: slide.speed,
      squat,
      corner,
      dive,
      rest,
    });
    await p.keyboard.press('v');
    await p.locator('main[data-mode=walk]').waitFor();
    assert.deepEqual(errors, []);
    await p.close();
  }
} finally {
  await browser.close();
}
