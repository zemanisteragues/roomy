import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { ChaseCamera },
} = await runnerImport('./lib/v004/chase.ts');
const {
  module: { blocked },
} = await runnerImport('./lib/v004/site.ts');
const {
  module: { outsideBlocked },
} = await runnerImport('./lib/v004/outskirts.ts');
const dt = 1 / 60;

test('v004 chase camera keeps signals, tree trunks and lamp posts out of the car sightline', () => {
  for (const [x, z, px, pz, portrait] of [
    // Recorded full-lock turns at Fairfield and Newbury.
    [-201.65, 9.71, -207.55, 6.55, false],
    [-199.98, -7.23, -207.55, -6.55, true],
    // A clear camera endpoint can still leave a post in front of the lens.
    [4, 4, 6.55, 6.55, false],
    [14, 1.48, 14, 6.98, false],
    [22, 1.48, 22, 6.61, true],
  ]) {
    const eye = new ChaseCamera().follow(x, z, Math.atan2(x - px, pz - z), portrait, dt);
    assert.ok(eye.back < Math.hypot(x - px, z - pz) - 0.3);
    assert.ok(eye.back > 2);
  }
});

test('v004 camera clears both mapped and generated buildings during a sideways turn', () => {
  for (const [x, z, yaw, hit] of [
    [4, 25, -Math.PI / 2, blocked],
    [780, 4.35, 0, outsideBlocked],
  ]) {
    assert.ok(hit(x - Math.sin(yaw) * 7.7, z + Math.cos(yaw) * 7.7));
    const eye = new ChaseCamera().follow(x, z, yaw, true, dt);
    assert.ok(!hit(eye.x, eye.z));
  }
});

test('v004 chase camera eases out of corners, tracks a heading wrap and resets on re-entry', () => {
  const camera = new ChaseCamera();
  const corner = camera.follow(4, 25, -Math.PI / 2, false, dt);
  const exiting = camera.follow(4, 25, -Math.PI / 2 + 0.36, false, dt);
  assert.ok(Math.abs(exiting.yaw - corner.yaw) < 0.08);
  assert.ok(Math.abs(exiting.back - corner.back) < 0.35);
  const paused = camera.follow(4, 25, -Math.PI / 2 + 0.36, false, 0);
  assert.deepEqual(paused, exiting);
  let distance = paused.back;
  for (let k = 0; k < 100; k++) {
    const eye = camera.follow(0, 0, -Math.PI / 2, false, dt);
    assert.ok(eye.back >= distance && eye.back - distance < 0.35);
    distance = eye.back;
  }
  assert.ok(Math.abs(distance - 6.8) < 0.001);
  camera.reset();
  const before = camera.follow(0, 0, Math.PI - 0.01, true, dt);
  const after = camera.follow(0, 0, -Math.PI + 0.01, true, dt);
  assert.equal(before.yaw, Math.PI - 0.01);
  assert.ok(after.yaw > before.yaw && after.yaw - before.yaw < 0.02);
  assert.equal(after.back, 7.7);
});
