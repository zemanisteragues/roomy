import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { launch, url } from './chrome.mjs';

// Observe the rendered skeleton independently of the collision counter.
// Every street actor has a torso and head, ten limb joints and two props.
function observeWalkers() {
  const hooks = (window.__THREE_DEVTOOLS__ = new EventTarget());
  const scenes = [];
  hooks.addEventListener('observe', ({ detail }) => {
    if (detail.isScene) scenes.push(detail);
  });
  window.walkers = () => {
    const crowd = scenes.find((s) => s.getObjectByName('Pedestrians'))?.getObjectByName('Pedestrians');
    const bones = crowd?.getObjectByProperty('isSkinnedMesh', true)?.skeleton.bones ?? [];
    const actors = [];
    for (let i = 0; i < bones.length; i += 14) {
      const body = bones[i],
        head = bones[i + 1];
      const { x, y, z } = body.position;
      if (y < -100) continue;
      actors.push({ id: i, x, z, yaw: body.rotation.y, upright: (head.position.y - y) / body.scale.y });
    }
    return actors;
  };
}

const folder = process.env.ROAM_SHOTS ?? 'screenshots/v007';
await mkdir(folder, { recursive: true });
const browser = await launch();
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error' && /WebGL|GL_INVALID|shader|context lost/i.test(m.text()))
      errors.push(m.text().slice(0, 400));
  });
  await p.addInitScript(observeWalkers);
  await p.addInitScript(() => localStorage.setItem('roam.graphics', 'High'));
  const state = () => p.locator('main').evaluate((m) => ({ ...m.dataset }));
  const key = (k) => p.keyboard.press(k);
  const shot = async (name) => p.screenshot({ path: folder + '/pedestrian-' + name + '.jpg', quality: 94 });
  await p.goto(url + '/v007');
  await p.locator('main[data-ready=true][data-mode=walk]').waitFor({ timeout: 75000 });
  const spawn = await state();

  // Turn toward the clear stretch of sidewalk at the Beacon Hill spawn.
  await p.mouse.move(650, 400);
  await p.mouse.down();
  await p.mouse.move(650 + (0.63 * 850) / 1.79, 400, { steps: 4 });
  await p.mouse.up();
  await p.waitForFunction(
    (yaw) => Math.abs(+document.querySelector('main').dataset.yaw - yaw) < 0.025,
    +spawn.yaw + 0.63,
  );
  await key('v');
  await p.locator('main[data-mode=drive]').waitFor();
  await key('4');
  await key('h');
  // The crossing walker passes the same point during the first second.
  // Finish boarding before looking for the second walker.
  await p.waitForTimeout(1300);
  // Start on the return leg of the sidewalk walker's route. Synchronizing
  // to a pose tolerates different frame rates and one-time shader uploads.
  const walker = await (
    await p.waitForFunction(({ x, z, yaw }) => {
      const s = Math.sin(yaw),
        c = Math.cos(yaw);
      return window.walkers().find((a) => {
        const forward = (a.x - x) * s - (a.z - z) * c,
          side = (a.x - x) * c + (a.z - z) * s;
        return (
          forward > 6.8 &&
          forward < 7.95 &&
          side > 3.5 &&
          side < 4.4 &&
          Math.sin(a.yaw) * s - Math.cos(a.yaw) * c < -0.7
        );
      });
    }, spawn)
  ).jsonValue();
  assert.ok(walker.upright > 0.5);
  await p.keyboard.down('w');
  await p.waitForFunction(() => +document.querySelector('main').dataset.speed > 3);
  await shot('approach');
  await key('5');
  await p.waitForFunction(() => +document.querySelector('main').dataset.pedestrianHits > 0, undefined, {
    timeout: 4200,
  });
  const hit = await state();
  assert.ok(+hit.speed > 5, 'the driver should retain speed at pedestrian contact');
  await p.keyboard.up('w');
  await p.keyboard.down('Space');
  await p.waitForFunction((id) => window.walkers().some((a) => a.id === id && a.upright < 0.3), walker.id, {
    timeout: 2600,
  });
  // Let the fall settle after the torso tilts.
  await p.waitForTimeout(320);
  await shot('reaction');
  await p.waitForFunction(() => +document.querySelector('main').dataset.speed === 0);
  await p.keyboard.up('Space');
  const stopped = await state();
  assert.ok(
    Math.hypot(hit.x - stopped.x, hit.z - stopped.z) > 1.1,
    'the vehicle should roll past the contact point before braking to a stop',
  );
  await p.waitForFunction((id) => window.walkers().some((a) => a.id === id && a.upright > 0.52), walker.id, {
    timeout: 6000,
  });
  await p.waitForTimeout(850);
  await shot('recovery');
  assert.equal(+(await state()).pedestrianHits, 1, 'overlap should not retrigger the impact');
  assert.deepEqual(errors, []);
  console.log('v007 pedestrian encounter passed', { speed: hit.speed, walker: walker.id });
} finally {
  await browser.close();
}
