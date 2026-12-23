import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

const {
  module: { DrivePose, cameraFloor },
} = await runnerImport('./lib/v008/motion.ts');
const {
  module: { runtime, framePacing, refreshRate },
} = await runnerImport('./lib/v008/runtime.ts');
const {
  module: { projectLight, projectCPU },
} = await runnerImport('./lib/v008/probe.ts');

test('120 Hz interpolates the previous two simulation poses without advancing physics', () => {
  const j = { driving: true, pos: [1, 3], yaw: Math.PI - 0.02 };
  const view = new DrivePose();
  view.beforeTick(j);
  j.pos = [2, 3];
  j.yaw = -Math.PI + 0.02;
  const snapshot = structuredClone(j);
  view.sample(j, 0.5, false);
  assert.deepEqual(view.position, [1.5, 3]);
  assert.ok(Math.abs(Math.abs(view.yaw) - Math.PI) < 0.000001);
  view.sample(j, 0.75, false);
  assert.deepEqual(view.position, [1.75, 3]);
  assert.deepEqual(j, snapshot);
  view.sample(j, 0.1, true);
  assert.deepEqual(view.position, j.pos);
  view.beforeTick(j);
  j.pos = [20, 30];
  view.sample(j, 0.2, false);
  assert.deepEqual(view.position, j.pos);
  view.beforeTick(j);
  j.pos = [20, 31];
  j.driving = false;
  assert.deepEqual(view.sample(j, 0.4, false).position, j.pos);
});

test('frame budget resists isolated stalls and recovers only after sustained headroom', () => {
  const state = runtime('wasm-simd');
  const pace = framePacing();
  function run(n, dt, playing = true, quality = 'Medium', outdoor = true) {
    let value;
    for (let i = 0; i < n; i++) value = pace(state, quality, 1440 * 900, false, outdoor, playing, dt);
    return value;
  }
  assert.equal(run(120, 1 / 60), 1);
  assert.equal(run(1, 0.11), 1);
  assert.equal(run(120, 0.029, false), 1);
  assert.equal(run(44, 0.025), 0.92);
  assert.equal(run(180, 1 / 60), 0.92);
  assert.equal(run(330, 1 / 60), 1);
  assert.equal(run(200, 0.025, true, 'High', false), 1.2);
  assert.equal(run(200, 0.025, true, 'Medium', false), 1);
  assert.ok(run(1, 1 / 60, true, 'Low') < 1);
});

test('a high refresh preference respects browser presentation limits', () => {
  const state = runtime('js');
  assert.equal(refreshRate([16.7, 16.5, 16.7, 16.67, 16.3, 16.7, 34, 80]), 60);
  assert.equal(refreshRate([8.4, 8.3, 8.2, 8.5, 8.3, 8.2, 13, 16.5]), 120);
  const pace = framePacing();
  state.target = 120;
  let scale;
  for (let i = 0; i < 90; i++) scale = pace(state, 'Medium', 960000, false, true, true, 1 / 60);
  assert.equal(scale, 1);
  state.refresh = 120;
  for (let i = 0; i < 90; i++) scale = pace(state, 'Medium', 960000, false, true, true, 1 / 60);
  assert.ok(scale < 1);
});

test('panorama lighting integrates linear radiance with spherical weights and has a CPU fallback', async () => {
  const rgba = new Uint8ClampedArray(512 * 256 * 4).fill(255);
  const { sh, backend } = await projectLight(rgba);
  assert.equal(backend, 'cpu');
  const c = sh.toArray();
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(c[i] - Math.sqrt(4 * Math.PI)) < 0.0001);
  for (const v of c.slice(3)) assert.ok(Math.abs(v) < 0.002);
  for (let y = 0; y < 256; y++) rgba.fill(0, y * 512 * 4, (y * 512 + 256) * 4);
  assert.ok(projectCPU(rgba).coefficients[3].x > 1, 'light on the right should point along +X');
  await assert.rejects(projectLight(new Uint8ClampedArray(8)), /512/);
});

test('a low chase camera clears the bank even when the eye is beyond the crest', () => {
  const bank = (x, z) => Math.max(0, 3 - Math.abs(x - 4) * 1.5);
  const floor = cameraFloor(bank, 0, 0.85, 0, 8, 0);
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    assert.ok(0.85 + (floor - 0.85) * t > bank(8 * t, 0));
  }
  assert.ok(cameraFloor(() => 4, 0, 4.85, 0, 8, 0) > 4);
  assert.ok(cameraFloor(() => -1.5, 0, 0.8, 0, 9, 0) > 0.45);
  assert.ok(cameraFloor(() => 0, 0, 0.85, 0, 7, 0) < 0.6);
});
