import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { url } from './chrome.mjs';

const output = 'screenshots/v006/';
const size = { width: 1440, height: 900 };
const button = (p, name) => p.getByRole('button', { name, exact: true });
const state = (p, selector) => p.locator('main' + selector).waitFor({ timeout: 60000 });
const ready = (p) => state(p, '[data-ready=true][data-area=boston]');
async function shot(page, name, delay = 850) {
  await page.waitForTimeout(delay);
  const bytes = await page.screenshot({ path: output + name + '.jpg', quality: 95 });
  assert.ok(bytes.length > 25000, 'Empty view at ' + name);
  const { x, z, mode, elevation } = await page.locator('main').evaluate((m) => ({ ...m.dataset }));
  console.log(name, mode, x, z, elevation + ' m');
  return Number(elevation);
}

// Observe Three's real shadow matrices in Chrome. A stationary edge should
// move by whole texels in both parts of the atlas as the camera travels.
function observeShadows() {
  const hooks = (window.__THREE_DEVTOOLS__ = new EventTarget());
  const stats = (window.driveShadows = { frames: 0, stale: 0, drift: 0 });
  hooks.addEventListener('observe', ({ detail: scene }) => {
    if (!scene.isScene) return;
    let last;
    scene.onAfterRender = (renderer, _, eye) => {
      if (!eye.isPerspectiveCamera || !scene.fog) return;
      if (!window.street && scene.getObjectByName('Boston precipitation')) window.street = scene;
      const { mode, speed } = document.querySelector('main').dataset;
      if (mode !== 'drive' || Number(speed) < 14) {
        last = undefined;
        return;
      }
      const sun = scene.getObjectByProperty('isSunLight', true);
      if (!sun?.shadow.map) return;
      const { x, z } = eye.position;
      if (last && Math.hypot(last.x - x, last.z - z) < 0.1) return;
      const { width, height } = sun.shadow.map;
      const origin = [0, 1].flatMap((index) => {
        const m = sun.shadow.getMatrix(index).elements;
        return [m[12] * width, m[13] * height];
      });
      if (last) {
        stats.frames++;
        if (origin.every((n, i) => n === last.origin[i])) stats.stale++;
        for (const n of origin) stats.drift = Math.max(stats.drift, Math.abs(n - Math.round(n)));
      }
      last = { x, z, origin };
    };
  });
}

export async function checkTerrain(browser, monitor) {
  mkdirSync(output, { recursive: true });
  const folder = process.env.ROAM_RECORD ? mkdtempSync(join(tmpdir(), 'roam-boston-')) : null;
  const p = await browser.newPage({
    viewport: size,
    ...(folder ? { recordVideo: { dir: folder, size } } : {}),
  });
  monitor(p);
  const video = p.video(),
    t0 = performance.now();
  const key = (k) => p.keyboard.press(k);
  const dialog = p.getByRole('dialog');
  const map = async () => {
    if (!(await dialog.isVisible())) await key('m');
    await dialog.waitFor();
  };
  const jump = async (name) => {
    await map();
    await dialog.locator('.stopRow5').filter({ hasText: name }).click();
    await dialog.waitFor({ state: 'hidden' });
    await state(p, '[data-mode=walk]');
  };
  try {
    await p.addInitScript(observeShadows);
    await p.goto(url + '/v006');
    await ready(p);
    await p.waitForTimeout(1100);
    const trim = (performance.now() - t0) / 1000;
    const start = await shot(p, 'beacon-hill', 1200);
    assert.ok(start > 15);
    await key('v');
    await state(p, '[data-mode=drive]');
    await p.keyboard.down('w');
    await p.waitForFunction((y) => Number(document.querySelector('main').dataset.elevation) < y - 1.1, start);
    const lower = await shot(p, 'drive', 450);
    assert.ok(lower < start - 1);
    await p.waitForFunction(() => Number(document.querySelector('main').dataset.x) < -2310);
    await shot(p, 'cruise', 0);
    const shadows = await p.evaluate(() => window.driveShadows);
    console.log('Full-speed shadows', shadows);
    assert.ok(shadows.frames >= 8, 'Need a sustained drive at or above 14 m/s');
    assert.equal(shadows.stale, 0, 'The car moved without a corresponding shadow update');
    assert.ok(shadows.drift < 1e-5, 'A shadow projection slipped off the texel grid');
    await p.keyboard.up('w');
    await p.keyboard.down('Space');
    await state(p, '[data-speed="0.0"]');
    await shot(p, 'brake', 180);
    await p.keyboard.up('Space');
    // Weather is previewed without moving or reloading the car.
    const sky = async (...controls) => {
      await key('t');
      const panel = p.getByRole('dialog', { name: 'Time and weather' });
      await panel.waitFor();
      for (const name of controls) await button(panel, name).click();
      await button(panel, 'Done').click();
      await panel.waitFor({ state: 'hidden' });
    };
    await sky('Dusk');
    await shot(p, 'dusk', 1150);
    await sky('Night');
    await shot(p, 'night', 1450);
    assert.ok(
      await p.evaluate(() => window.street.getObjectByName('GT low beam').children[0].intensity > 50),
    );
    await sky('Rain');
    await shot(p, 'rain', 1350);
    assert.ok(await p.evaluate(() => window.street.getObjectByName('Boston precipitation').visible));
    await sky('Day', 'Snow');
    await shot(p, 'snow', 1450);
    await sky('Fog');
    await shot(p, 'fog', 1300);
    assert.ok(await p.evaluate(() => window.street.fog.far < 110));
    await sky('Reset');
    await key('v');
    await map();
    assert.equal(await dialog.locator('.stopRow5').count(), 13);
    await shot(p, 'map');
    await jump('Boston Common');
    await shot(p, 'common', 1300);
    await jump('Back Bay');
    await shot(p, 'back-bay');
    await jump('Dorchester Heights');
    const hill = await shot(p, 'dorchester', 1150);
    assert.ok(hill > 28);
    await p.keyboard.down('Shift');
    await p.keyboard.down('w');
    await p.waitForFunction((y) => Number(document.querySelector('main').dataset.elevation) < y - 1, hill);
    await shot(p, 'sprint', 90);
    await p.keyboard.up('w');
    await p.keyboard.up('Shift');
    await jump('Broadway');
    await key('v');
    await state(p, '[data-mode=drive]');
    await shot(p, 'broadway', 1200);
    await p.keyboard.down('w');
    await p.waitForFunction(() => Number(document.querySelector('main').dataset.x) > -1832);
    await p.keyboard.up('w');
    await shot(p, 'crossing', 140);
    // Replay both sides of the former I-93/Frontage overlap from the
    // actual map so road selection, heading, car clearance and grades agree.
    for (const [name, x, z, street] of [
      ['frontage', -1845.98, -3347.23, 'Frontage Rd'],
      ['interstate', -1861, -3349.5, 'Interstate 93 North'],
    ]) {
      await map();
      await button(dialog, 'Locate me').click();
      const point = await dialog.getByRole('img', { name: 'Map of Boston homes' }).evaluate(
        (svg, [x, z]) => {
          const p = new DOMPoint(x, z).matrixTransform(svg.getScreenCTM());
          return [p.x, p.y];
        },
        [x, z],
      );
      await p.mouse.click(...point);
      await button(dialog, 'Explore here').click();
      await state(p, '[data-mode=walk]');
      await key('v');
      await state(p, '[data-mode=drive]');
      const height = await shot(p, name);
      assert.ok((await p.locator('main').innerText()).includes(street));
      await p.keyboard.down('w');
      await p.waitForFunction((z) => Number(document.querySelector('main').dataset.z) < z - 17, z, {
        timeout: 10000,
      });
      await p.keyboard.up('w');
      const end = await shot(p, name + '-cruise', 60);
      assert.ok(Math.abs(height - end) < 0.6);
      assert.equal(await p.locator('main').getAttribute('data-impact'), null);
    }
    await jump('Fort Point');
    await key('v');
    await state(p, '[data-mode=drive]');
    await p.keyboard.down('w');
    await p.waitForFunction(() => Number(document.querySelector('main').dataset.x) > -1072);
    await p.keyboard.up('w');
    await shot(p, 'bridge', 340);
    await jump('UMass Boston');
    await shot(p, 'campus');
    await jump('HarborWalk');
    await shot(p, 'waterfront', 1250);
    await map();
    await dialog.locator('.homeRow').filter({ hasText: 'Harbor Point demo' }).click();
    await button(dialog, 'Go to door').click();
    await state(p, '[data-arrived=true][data-home=demo-harbor]');
    await shot(p, 'door');
    await p.keyboard.down('w');
    await state(p, '[data-mode=visit]');
    await p.keyboard.up('w');
    await state(p, '[data-stage=Elevator]');
    await shot(p, 'elevator', 1250);
    await state(p, '[data-mode=room]');
    await shot(p, 'apartment', 1550);
    const end = (performance.now() - t0) / 1000;
    await button(p, 'Exit home').click();
    await button(p, 'Skip ride').click();
    await state(p, '[data-arrived=true][data-mode=walk]');
    await p.close();
    if (video)
      execFileSync('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-ss',
        String(trim),
        '-i',
        await video.path(),
        '-t',
        String(end - trim),
        '-an',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'libx264',
        '-crf',
        '19',
        '-movflags',
        '+faststart',
        output + 'tour.mp4',
      ]);
  } finally {
    await p.close();
    if (folder) rmSync(folder, { recursive: true, force: true });
  }
  const m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  monitor(m);
  try {
    await m.goto(url + '/v006');
    await ready(m);
    await shot(m, 'mobile');
    await button(m, 'Map and homes').tap();
    await shot(m, 'mobile-map');
    // Test the tip of the selected pin in screen coordinates after mobile styles apply.
    assert.ok(
      await m.locator('dialog .homePin path[fill="#ba6128"]').evaluate((pin) => {
        const point = new DOMPoint(0, 6).matrixTransform(pin.getScreenCTM());
        const shape = pin.ownerSVGElement.querySelector('polygon[fill="#df9859"]');
        const rect = shape.getBoundingClientRect();
        return (
          point.x >= rect.left - 1 &&
          point.x <= rect.right + 1 &&
          point.y >= rect.top - 1 &&
          point.y <= rect.bottom + 1
        );
      }),
    );
    await m.locator('.stopRow5').filter({ hasText: 'Mission Hill' }).tap();
    await m.waitForFunction(() => Number(document.querySelector('main').dataset.elevation) > 45);
    await button(m, 'Drive').tap();
    await state(m, '[data-mode=drive]');
    await shot(m, 'mobile-drive');
    await button(m, 'Time and weather').tap();
    const sky = m.getByRole('dialog', { name: 'Time and weather' });
    await button(sky, 'Night').tap();
    await button(sky, 'Rain').tap();
    await shot(m, 'mobile-weather', 1150);
    await button(sky, 'Done').tap();
    await state(m, '[data-weather=rain]');
    await shot(m, 'mobile-night', 560);
    await button(m, 'Park').tap();
    await state(m, '[data-mode=walk]');
    await button(m, 'Add home').tap();
    await m.getByRole('searchbox').fill('Joy St');
    await m.locator('.choices button').first().tap();
    await m.getByLabel('Home name').waitFor();
  } finally {
    await m.close();
  }
  await checkParking(browser, monitor);
  await checkSidewalk(browser, monitor);
}

// Park in Beacon Street, walk across to the park and look back. Measure
// the rendered traffic relative to the parked car as it would be seen
// by a pedestrian. The nearest following bumper must stay behind it.
export async function checkParking(browser, monitor) {
  const p = await browser.newPage({ viewport: size });
  monitor(p);
  try {
    await p.addInitScript(observeShadows);
    await p.goto(url + '/v006');
    await ready(p);
    await p.keyboard.press('v');
    await state(p, '[data-mode=drive]');
    const start = await p.locator('main').evaluate((m) => [+m.dataset.x, +m.dataset.z]);
    await p.keyboard.press('v');
    await state(p, '[data-mode=walk]');
    await p.keyboard.down('a');
    await p.waitForFunction(([x, z]) => {
      const m = document.querySelector('main').dataset;
      return Math.hypot(+m.x - x, +m.z - z) > 7.4;
    }, start);
    await p.keyboard.up('a');
    await p.keyboard.press('c');
    await p.mouse.move(1200, 435);
    await p.mouse.down();
    await p.mouse.move(317, 365, { steps: 10 });
    await p.mouse.up();
    await p.waitForFunction(
      () => {
        const scene = window.street;
        if (!scene) return false;
        const car = scene.getObjectByName('Boston GT');
        const fleet = scene.getObjectByName('Traffic lamps')?.parent;
        if (!car || !fleet) return false;
        const pose = car.matrixWorld.elements;
        let distance = Infinity;
        // Only bodywork carries an instance colour, one transform per car.
        for (const mesh of fleet.children) {
          if (!mesh.isInstancedMesh || !mesh.instanceColor) continue;
          const m = mesh.instanceMatrix.array;
          for (let i = 0; i < mesh.count * 16; i += 16) {
            const x = m[i + 12] - pose[12],
              z = m[i + 14] - pose[14];
            const along = x * pose[8] + z * pose[10];
            if (along > 0 && Math.abs(x * pose[0] + z * pose[2]) < 1.25) distance = Math.min(distance, along);
          }
        }
        if (distance < 4 || distance > 7) {
          window.queue = undefined;
          return false;
        }
        if (!window.queue || Math.abs(window.queue.distance - distance) > 0.02)
          window.queue = { distance, time: performance.now() };
        return performance.now() - window.queue.time > 900;
      },
      null,
      { timeout: 20000 },
    );
    await p.keyboard.press('h');
    await shot(p, 'parked', 420);
  } finally {
    await p.close();
  }
}

// Walk from the default spawn to the right sidewalk on Beacon Street.
// Measure the two animated bodies every render, independently of the
// collision helpers and the lower-frequency HUD position updates.
async function checkSidewalk(browser, monitor) {
  const p = await browser.newPage({ viewport: size });
  monitor(p);
  try {
    await p.addInitScript(observeShadows);
    await p.goto(url + '/v006');
    await ready(p);
    await p.waitForFunction(() => window.street?.getObjectByName('Street explorer'));
    await p.evaluate(() => {
      const scene = window.street;
      const avatar = scene.getObjectByName('Street explorer').matrixWorld.elements;
      const crowd = scene.getObjectByName('Pedestrians').getObjectByProperty('isSkinnedMesh', true);
      // Each body root is followed by the head and five joints per side.
      const bodies = crowd.skeleton.bones.filter((_, i) => i % 12 === 0);
      const x = avatar[12],
        z = avatar[14],
        s = Math.sin(-1.874),
        c = Math.cos(-1.874);
      const render = scene.onAfterRender;
      const pass = (window.pass = {
        side: 0,
        distance: 0,
        gap: Infinity,
        ahead: Infinity,
        closest: Infinity,
      });
      scene.onAfterRender = function (...args) {
        render.apply(this, args);
        const dx = avatar[12] - x,
          dz = avatar[14] - z;
        pass.side = dx * c + dz * s;
        pass.distance = dx * s - dz * c;
        pass.gap = Infinity;
        for (const body of bodies) {
          const u = body.position.x - avatar[12],
            v = body.position.z - avatar[14];
          const d = Math.hypot(u, v);
          if (d < pass.gap) {
            pass.gap = d;
            pass.ahead = u * s - v * c;
          }
        }
        pass.closest = Math.min(pass.closest, pass.gap);
      };
    });
    await p.keyboard.down('d');
    await p.waitForFunction(() => window.pass.side >= 3.76);
    await p.keyboard.up('d');
    await p.keyboard.down('w');
    await p.waitForFunction(() => window.pass.gap < 1.65);
    await shot(p, 'sidewalk', 60);
    await p.waitForFunction(() => window.pass.ahead < -0.8 && window.pass.distance > 7.5);
    await p.keyboard.up('w');
    const result = await p.evaluate(() => window.pass);
    console.log('Sidewalk pass', result);
    assert.ok(result.closest >= 0.72 && result.closest < 1.5);
  } finally {
    await p.close();
  }
}
