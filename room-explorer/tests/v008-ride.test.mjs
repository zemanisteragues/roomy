import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Suspension },
} = await runnerImport('./lib/v007/suspension.ts');

function setup(vehicle = 'sedan', dynamic = true) {
  const ride = new Suspension(dynamic);
  const road = { height: 2, grade: 0, bank: 0, twist: 0 };
  const motion = { longitudinalAcceleration: 0, lateralAcceleration: 0, yaw: 0, impact: null };
  const tick = (steps = 1, dt = 1 / 60) => {
    for (let i = 0; i < steps; i++) ride.update(vehicle, road, motion, dt);
  };
  tick();
  return { ride, motion, road, tick, rest: ride.height };
}

test('car bodies load gradually, lean farther and take longer to rebound than in v007', () => {
  let priorLean = 0,
    priorTime = 0;
  for (const vehicle of ['gt', 'sedan', 'suv']) {
    const { ride, motion, tick } = setup(vehicle);
    const previous = setup(vehicle, false);
    previous.motion.lateralAcceleration = motion.lateralAcceleration = 8;
    previous.tick(240);
    let peak = 0,
      peakTime = 0;
    for (let i = 1; i <= 240; i++) {
      tick();
      if (ride.roll > peak) {
        peak = ride.roll;
        peakTime = i;
      }
    }
    assert.ok(ride.roll > previous.ride.roll * 1.2);
    assert.ok(peak > ride.roll * 1.07 && peak < 0.11);
    assert.ok(ride.roll > priorLean + 0.012 && peakTime > priorTime);
    priorLean = ride.roll;
    priorTime = peakTime;
    motion.lateralAcceleration = 0;
    tick();
    assert.ok(ride.roll > priorLean * 0.95);
    tick(23);
    assert.ok(ride.roll < 0, 'the outside springs should rebound once unloaded');
    tick(220);
    assert.ok(Math.abs(ride.roll) < 1e-6);
    previous.motion.lateralAcceleration = 0;
    previous.motion.longitudinalAcceleration = motion.longitudinalAcceleration = 5.5;
    previous.tick(180);
    tick(180);
    assert.ok(ride.pitch > previous.ride.pitch * 1.25 && ride.pitch > 0);
    previous.motion.longitudinalAcceleration = motion.longitudinalAcceleration = -9;
    previous.tick(180);
    tick(180);
    assert.ok(ride.pitch < previous.ride.pitch * 1.25 && ride.pitch < 0);
  }
});

test('wheel reactions distinguish side loading, braking and symmetric heave', () => {
  function held(loads) {
    const sim = setup();
    sim.motion.wheelLoad = loads;
    sim.tick(240);
    return sim;
  }
  const left = held([1.48, 0.52, 1.48, 0.52]);
  const right = held([0.52, 1.48, 0.52, 1.48]);
  const front = held([1.3, 1.3, 0.7, 0.7]);
  const both = held([1.32, 1.32, 1.32, 1.32]);
  // An equal cross-weight transfer in absolute units corresponds to
  // different fractions of the sedan's 55/45 static axle loads.
  const diagonal = held([1.18, 0.82, 0.78, 1.22]);
  assert.ok(Math.abs(diagonal.ride.roll) + Math.abs(diagonal.ride.pitch) < 1e-9);
  assert.ok(left.ride.roll > 0.018 && Math.abs(left.ride.roll + right.ride.roll) < 1e-10);
  assert.ok(front.ride.pitch < -0.012 && Math.abs(front.ride.roll) < 1e-10);
  assert.ok(both.ride.height < both.rest - 0.01);
  assert.equal(both.ride.pitch, 0);
  assert.equal(both.ride.roll, 0);
});

test('free flight ignores the wheel plane, then a single landing impulse compresses and rebounds', () => {
  const { ride, motion, road, tick, rest } = setup('suv');
  motion.airborne = true;
  motion.wheelLoad = [0, 0, 0, 0];
  for (let i = 0; i < 44; i++) {
    road.height += (3.6 - (9.81 * i) / 60) / 60;
    tick();
    assert.equal(ride.height, rest);
  }
  motion.airborne = false;
  motion.wheelLoad = [1, 1, 1, 1];
  let low = rest,
    high = rest;
  for (let i = 0; i < 45; i++) {
    motion.landingSpeed = 3.6 * Math.exp(-0.4 * i);
    tick();
    low = Math.min(low, ride.height);
    high = Math.max(high, ride.height);
  }
  assert.ok(low < rest - 0.06 && low >= -0.023001);
  assert.ok(high > rest + 0.01 && high < rest + 0.03);
  tick(200);
  assert.ok(Math.abs(ride.height - rest) < 1e-7);
});

test('a tilted landing uses spring travel for both compression and pitch', () => {
  const { ride, motion, road, tick, rest } = setup();
  motion.airborne = true;
  road.grade = 0.13;
  tick(10);
  motion.airborne = false;
  motion.landingSpeed = 3.4;
  road.grade = 0;
  tick(3);
  assert.ok(ride.height < rest - 0.03 && ride.pitch > 0.005);
  assert.ok(1.38 * ride.pitch - ride.height <= 0.023001);
});

test('v008 travel limits keep wheel arches clear over diagonals and impacts', () => {
  for (const id of ['gt', 'sedan', 'suv']) {
    const { ride, motion, road, tick } = setup(id);
    motion.longitudinalAcceleration = -12;
    motion.lateralAcceleration = 9;
    motion.impact = { id: 2, nx: 0.8, nz: 0.6, time: 0, speed: 14 };
    for (let i = 0; i < 150; i++) {
      road.height += 0.032 * Math.cos(i / 4);
      road.grade = 0.113 * Math.sin(i / 10);
      road.twist = 0.048 * Math.cos(i / 8);
      tick();
      const maxTravel = 1.38 * Math.abs(ride.pitch) + 0.81 * Math.abs(ride.roll) + Math.abs(road.twist);
      assert.ok(maxTravel - ride.height <= 0.023001);
      assert.ok(ride.height <= 0.101);
    }
    road.height += 4;
    tick();
    assert.equal(ride.roll, 0);
    assert.equal(ride.pitch, 0);
  }
});

test('fixed inputs keep the same body response across frame rates, pause and reset', () => {
  const a = setup(),
    b = setup();
  for (const { motion } of [a, b]) {
    motion.wheelLoad = [1.5, 0.75, 1.2, 0.55];
    motion.lateralAcceleration = 6;
    motion.longitudinalAcceleration = -4;
  }
  a.tick(12);
  b.tick(4, 1 / 20);
  for (const k of ['roll', 'pitch', 'height']) assert.ok(Math.abs(a.ride[k] - b.ride[k]) < 1e-8);
  const paused = a.ride.pitch;
  a.tick(30, 0);
  assert.equal(a.ride.pitch, paused);
  a.ride.reset();
  a.tick();
  assert.equal(a.ride.pitch, 0);
  assert.equal(a.ride.roll, 0);
});
