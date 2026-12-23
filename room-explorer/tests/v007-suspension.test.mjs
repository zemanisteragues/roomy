import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Suspension },
} = await runnerImport('./lib/v007/suspension.ts');

const dt = 1 / 60;
function setup(vehicle = 'gt') {
  const suspension = new Suspension();
  const road = { height: 0.009, grade: 0, bank: 0, twist: 0 };
  const motion = { longitudinalAcceleration: 0, lateralAcceleration: 0, yaw: 0, impact: null };
  const tick = (n = 1, step = dt) => {
    for (let i = 0; i < n; i++) suspension.update(vehicle, road, motion, step);
  };
  tick();
  return { suspension, road, motion, tick };
}

test('a right turn loads the outside springs, with progressively more lean from GT to SUV', () => {
  let last = 0;
  for (const id of ['gt', 'sedan', 'suv']) {
    const { suspension, motion, tick } = setup(id);
    motion.lateralAcceleration = 8;
    tick();
    assert.ok(suspension.roll > 0 && suspension.roll < 0.002);
    tick(120);
    assert.ok(suspension.roll > last + 0.009 && suspension.roll < 0.09);
    last = suspension.roll;
    motion.lateralAcceleration = 0;
    tick();
    assert.ok(suspension.roll > 0.9 * last, 'the body carries momentum at release');
    tick(24);
    assert.ok(suspension.roll < 0, 'the springs rebound before settling');
    tick(160);
    assert.ok(Math.abs(suspension.roll) < 1e-7);
  }
});

test('rear squat and brake dive depend on measured acceleration, even with the same road inclination', () => {
  const { suspension, motion, road, tick } = setup('sedan');
  road.grade = 0.085;
  road.bank = -0.07;
  tick(175);
  assert.ok(Math.abs(suspension.pitch) + Math.abs(suspension.roll) < 1e-6);
  motion.longitudinalAcceleration = 5.5;
  tick(48);
  assert.ok(suspension.pitch > 0.018);
  motion.longitudinalAcceleration = -9;
  tick(23);
  assert.ok(suspension.pitch < -0.029);
  const before = suspension.pitch;
  motion.longitudinalAcceleration = 0;
  tick(20, 0);
  assert.equal(suspension.pitch, before, 'no travel while paused');
  tick(135);
  assert.ok(Math.abs(suspension.pitch) < 1e-6);
});

test('a curb lifts the wheel plane before the shell and a constant uphill speed leaves no residual deflection', () => {
  const { suspension, road, tick } = setup('suv');
  const rest = suspension.height;
  road.height += 0.05;
  tick();
  assert.ok(rest - suspension.height > 0.035 && rest - suspension.height < 0.05);
  tick(16);
  assert.ok(suspension.height > rest);
  for (let i = 0; i < 180; ++i) {
    road.height += 0.012;
    tick();
  }
  assert.ok(Math.abs(suspension.height - rest) < 1e-6);
});

test('a single lateral impact excites a decaying roll without changing the road or reapplying the impulse', () => {
  const { suspension, motion, road, tick } = setup();
  const support = { ...road };
  motion.impact = { id: 2, nx: 1, nz: 0, time: 0, speed: 13 };
  tick(4);
  assert.ok(suspension.roll > 0.025);
  assert.equal(suspension.pitch, 0);
  tick(128);
  assert.ok(Math.abs(suspension.roll) < 1e-7);
  assert.deepEqual(road, support);
  motion.impact = { ...motion.impact, id: 3 };
  motion.yaw = Math.PI / 2;
  tick(4);
  assert.ok(suspension.pitch > 0.014 && Math.abs(suspension.roll) < 1e-6);
});

test('bump stops reserve wheel clearance on twisted terrain under combined braking and steering', () => {
  for (const id of ['gt', 'sedan', 'suv']) {
    const { suspension, motion, road, tick } = setup(id);
    motion.longitudinalAcceleration = -13;
    motion.lateralAcceleration = 9;
    for (let i = 0; i < 100; i++) {
      road.twist = 0.033 * Math.cos(i / 11);
      road.height += 0.011 * Math.sin(i / 8);
      road.grade = 0.08 * Math.sin(i / 23);
      road.bank = 0.073 * Math.cos(i / 17);
      tick();
      const { pitch, roll, height } = suspension;
      const compressed = Math.abs(road.twist) + 1.38 * Math.abs(pitch) + 0.81 * Math.abs(roll) - height;
      assert.ok(compressed <= 0.023001 && height < 0.1);
    }
    road.twist = 0;
    road.height += 8;
    tick();
    assert.equal(suspension.pitch, 0);
    assert.equal(suspension.roll, 0);
  }
});

test('variable render cadence integrates the same fixed load, and swapping cars resets the springs', () => {
  const a = setup(),
    b = setup();
  for (const r of [a, b]) r.motion.lateralAcceleration = -6;
  a.tick(12, dt);
  b.tick(4, 3 * dt);
  assert.ok(Math.abs(a.suspension.roll - b.suspension.roll) < 1e-8);
  a.suspension.update('suv', a.road, a.motion, dt);
  assert.equal(a.suspension.roll, 0);
  assert.ok(a.suspension.height > b.suspension.height);
  b.suspension.update('gt', b.road, null, dt);
  assert.equal(b.suspension.roll, 0);
});
