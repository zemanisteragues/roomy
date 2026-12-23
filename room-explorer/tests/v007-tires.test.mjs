import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { tireFeedback },
} = await runnerImport('./lib/v007/tires.ts');
const {
  module: { skidMarks },
} = await runnerImport('./components/v007/skidMarks.ts');
const {
  module: { Drivetrain },
} = await runnerImport('./lib/v007/dynamics.ts');

test('rear lock ramps in with the drivetrain, grip and parking silence the tires', () => {
  const axle = new Drivetrain();
  const advance = (speed, handbrake) => {
    axle.step('gt', speed, 0, 0, 0, 0, false, handbrake, 1, 0, false, false);
    return tireFeedback(speed, axle.slip, axle.handbrake, false, 0, 0);
  };
  const quiet = advance(14, false);
  assert.deepEqual(quiet, { noise: 0, mark: 0, cloud: 0, smoke: 0 });
  const first = advance(14, true);
  assert.ok(first.noise > 0 && !first.mark);
  let lock;
  for (let n = 0; n < 10; n++) lock = advance(14, true);
  assert.ok(lock.noise > 0.9 && lock.mark > 0.9 && lock.smoke > 0.9);
  assert.deepEqual(advance(0, true), quiet);
  for (let n = 0; n < 16; n++) advance(14, false);
  assert.deepEqual(advance(14, false), quiet);
});

test('rain, snow and dirt change slip effects without black tracks in snow or on grass', () => {
  const dry = tireFeedback(14, 1, true, false, 0, 0);
  const wet = tireFeedback(14, 1, true, false, 1, 0);
  const snow = tireFeedback(14, 1, true, false, 0.35, 1);
  const turf = tireFeedback(14, 1, true, true, 0, 0);
  assert.ok(wet.noise < dry.noise && wet.mark < dry.mark);
  assert.equal(wet.smoke, 0);
  assert.ok(wet.cloud > 0);
  assert.equal(snow.smoke, 0);
  assert.equal(snow.mark, 0);
  assert.equal(turf.mark, 0);
  assert.ok(turf.cloud < dry.cloud && turf.cloud > 0);
  const rolling = tireFeedback(14, 0, false, false, 1, 0);
  assert.ok(rolling.cloud > 0 && !rolling.mark && !rolling.noise);
});

test('skid ribbons follow terrain and join through a sideways slide, then fade in place', () => {
  const { mesh, print } = skidMarks();
  const j = { pos: [0, 0], yaw: 0, ground: (x, z) => 12 + 0.02 * x - 0.06 * z };
  print(j, 0.016, 1);
  assert.equal(mesh.visible, false);
  for (let k = 1; k < 4; k++) {
    j.pos[0] = k;
    print(j, 0.016, k === 3 ? 0.4 : 1);
  }
  const { geometry } = mesh;
  assert.equal(geometry.drawRange.count, 36);
  const { position: p, color } = geometry.attributes;
  for (let i = 0; i < 24; i++) {
    assert.ok(Math.abs(p.getY(i) - j.ground(p.getX(i), p.getZ(i)) - 0.01) < 1e-5);
  }
  assert.deepEqual(p.array.slice(6, 12), p.array.slice(24, 30));
  assert.ok(Math.abs(p.getZ(8) - p.getZ(9)) > 0.2);
  assert.ok(color.getW(18) < color.getW(16));
  const fresh = color.getW(0);
  print(j, 2, 0);
  assert.ok(color.getW(0) > 0 && color.getW(0) < fresh);
  print(j, 5, 0);
  print(j, 0.02, 0);
  assert.equal(mesh.visible, false);
  assert.equal(color.getW(0), 0);
});

test('tracks stop independently at the curb, never cross deck changes or teleport, and reuse buffers', () => {
  const { mesh, print } = skidMarks();
  const j = { pos: [0, 0], yaw: 0, ground: () => 0, campus: { offRoad: ([x]) => x > 0 } };
  const { geometry } = mesh;
  const positions = geometry.attributes.position.array;
  const step = () => {
    j.pos[1]--;
    print(j, 0.06, 1);
  };
  step();
  step();
  assert.equal(geometry.drawRange.count, 6);
  j.ground = () => 11;
  step();
  j.pos[1] = 50;
  step();
  assert.equal(geometry.drawRange.count, 6);
  j.campus.offRoad = () => false;
  for (let i = 0; i < 450; i++) step();
  assert.equal(geometry.attributes.position.array, positions);
  assert.equal(geometry.drawRange.count, geometry.index.count);
  assert.equal(mesh.material.forceSinglePass, true);
  assert.ok(positions.every(Number.isFinite));
});
