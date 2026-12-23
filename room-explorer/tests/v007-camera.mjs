import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const b = await launch();
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (/GL_INVALID|shader error|context lost|framebuffer incomplete/i.test(m.text()))
      errors.push(m.text().slice(0, 340));
  });
  // Sample the camera actually sent to the HDR pass, alongside the player's
  // position. Neither the movement state nor the scene is written by the test.
  await p.addInitScript(() => {
    localStorage.setItem('roam.graphics', 'High');
    const hooks = (window.__THREE_DEVTOOLS__ = new EventTarget());
    hooks.addEventListener('observe', ({ detail: gl }) => {
      if (!gl.isWebGLRenderer) return;
      const render = gl.render;
      gl.render = function (scene, cam, ...rest) {
        const result = render.call(this, scene, cam, ...rest);
        if (scene.isScene && scene.fog && this.getRenderTarget()?.depthTexture) {
          const d = document.querySelector('main').dataset;
          const a = cam.position.x - Number(d.x),
            b = cam.position.z - Number(d.z);
          window.eye = {
            distance: Math.hypot(a, b),
            shoulder: a * Math.cos(+d.yaw) + b * Math.sin(+d.yaw),
            pitch: cam.rotation.x,
            yaw: -cam.rotation.y,
            fov: cam.fov,
          };
        }
        return result;
      };
    });
  });
  await p.goto(url + '/v007');
  await p.locator('main[data-ready=true][data-mode=walk]').waitFor({ timeout: 75000 });
  const eye = () => p.evaluate(() => window.eye);
  const key = (k) => p.keyboard.press(k);
  const wait = (ms) => p.waitForTimeout(ms);
  const shot = async (name) => {
    const frame = await p.screenshot({ path: folder + '/walk-' + name + '.jpg', quality: 93 });
    assert.ok(frame.length > 45000);
    console.log(name, await eye());
  };
  await wait(1450);
  await key('h');
  await p.mouse.move(720, 480);
  await wait(350);
  await shot('follow');
  const initial = await eye();
  assert.ok(initial.shoulder > 0.4 && initial.distance > 3.5);
  await key('x');
  await p.mouse.wheel(0, 300);
  await wait(900);
  const swap = await eye();
  assert.ok(swap.shoulder < -0.4 && swap.distance > initial.distance + 0.6);
  await shot('wide');
  await p.mouse.wheel(0, -300);
  await key('x');
  await p.mouse.move(720, 115, { steps: 9 });
  await wait(350);
  await shot('up');
  const up = await eye();
  assert.ok(up.pitch > 0.42, 'third-person view should look above the horizon');
  await key('c');
  await wait(710);
  assert.ok((await eye()).distance < 0.04 && (await eye()).pitch >= up.pitch);
  await p.mouse.move(720, 490, { steps: 10 });
  await wait(400);
  await shot('first');
  const first = await eye();
  await p.keyboard.down('Shift');
  await p.keyboard.down('w');
  await p.waitForFunction((fov) => window.eye.fov > fov + 2, first.fov, { timeout: 4000 });
  await p.keyboard.up('w');
  await p.keyboard.up('Shift');
  await wait(900);
  assert.ok(Math.abs((await eye()).fov - first.fov) < 0.1);
  await key('c');
  await wait(900);
  assert.ok((await eye()).distance > 2);
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
