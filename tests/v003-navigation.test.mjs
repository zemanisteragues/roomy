import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
const {
  module: { Journey },
} = await runnerImport('./lib/v003/journey.ts');
const {
  module: { indexX, indexZ, crossX, crossZ, fixturesNear, parkingNear, start },
} = await runnerImport('./lib/v003/district.ts');
const {
  module: { walkingSpeed, sprintSpeed },
} = await runnerImport('./lib/v003/streets.ts');
const room = JSON.parse(readFileSync(new URL('../public/rebuilt/index.json', import.meta.url))).find(
  (p) => p.id === 'daylight',
);
const make = () => new Journey(room);
const run = (j, n) => {
  for (let i = 0; i < n; i++) j.advance();
};
const move = (j, yaw) => {
  j.pose.yaw = yaw;
  j.input.keys.add('KeyW');
};
function finish(j, seconds = 100) {
  for (let i = 0; i < seconds * 60 && (j.guided || j.route.length || j.trip !== 'idle'); i++) {
    const { x, z } = j.pose;
    j.advance();
    assert.ok(Math.hypot(x - j.pose.x, z - j.pose.z) < 0.112, 'movement discontinuity');
    if (i % 10 === 0) assert.ok(j.nav.isFree(j.pose.x, j.pose.z));
  }
  assert.ok(!j.guided && !j.route.length && j.trip === 'idle', 'stuck at ' + [j.pose.x, j.pose.z]);
}

test('v003 walk, both Shift keys, sprint toggle and reset', () => {
  const j = make();
  move(j, Math.PI);
  run(j, 60);
  assert.ok(j.pose.speed > 2.5 && Math.abs(j.pose.speed - walkingSpeed) < 0.02);
  for (const key of ['ShiftLeft', 'ShiftRight']) {
    j.input.keys.add(key);
    run(j, 45);
    assert.ok(j.sprinting && Math.abs(j.pose.speed - sprintSpeed) < 0.02);
    j.input.keys.delete(key);
    run(j, 32);
    assert.ok(!j.sprinting && j.pose.speed < 2.6);
  }
  j.sprintToggle = true;
  run(j, 30);
  assert.ok(j.pose.speed > 6);
  j.reset();
  assert.ok(!j.sprinting && !j.input.keys.size && !j.pose.speed);
  assert.deepEqual([j.pose.x, j.pose.z], start);
});

test('v003 the middle of the road and the intersection are walkable. Cars and buildings stay solid', () => {
  const j = make();
  assert.ok(j.nav.isFree(0, 0));
  assert.ok(j.nav.isFree(1.9, 31));
  assert.ok(!j.nav.isFree(12, 12));
  for (const p of parkingNear(0, 0).filter((p) => Math.abs(p.x) < 60 && Math.abs(p.z) < 60))
    assert.ok(!j.nav.isFree(p.x, p.z));
  // Walk out on the road between two parked cars, far from any zebra stripes.
  Object.assign(j.pose, { x: -8.5, z: 18.55 });
  move(j, Math.PI / 2);
  run(j, 155);
  assert.ok(j.pose.x > -2.6, 'road still blocked outside crosswalk');
  assert.equal(j.place, 'street');
});

test('v003 streams in all four directions, preserves speed and can guide back from generated blocks', () => {
  for (const [x, z, yaw] of [
    [-8.55, -8.55, Math.PI],
    [8.55, -8.55, 0],
    [-8.55, -8.55, -Math.PI / 2],
    [8.55, 8.55, Math.PI / 2],
  ]) {
    const j = make();
    Object.assign(j.pose, { x, z });
    j.sprintToggle = true;
    move(j, yaw);
    for (let t = 0; t < 60 * 48; t++) {
      const previous = { ...j.pose };
      j.advance();
      assert.ok(Math.hypot(j.pose.x - previous.x, j.pose.z - previous.z) < 0.112);
      if (t % 30 === 0) assert.ok(j.nav.isFree(j.pose.x, j.pose.z));
      assert.equal(j.place, 'street');
    }
    assert.ok(Math.hypot(j.pose.x - x, j.pose.z - z) > 285);
    assert.ok(j.generated);
    j.input.keys.clear();
    j.tour();
    finish(j, 150);
    assert.equal(j.place, 'apartment');
    assert.equal(j.ride.floor, 7);
    j.reset();
    assert.deepEqual([j.pose.x, j.pose.z], start);
  }
});

test('v003 city regeneration is repeatable after leaving and evicting a block', () => {
  const first = JSON.stringify(fixturesNear(-2, 2));
  for (let k = -30; k < 30; k++) {
    assert.equal(indexX(crossX(k)), k);
    assert.equal(indexZ(crossZ(k)), k);
    fixturesNear(k, k);
  }
  assert.equal(JSON.stringify(fixturesNear(-2, 2)), first);
});

test('v003 elevator, apartment, room map and guided return remain connected', () => {
  const j = make();
  j.tour();
  finish(j);
  assert.equal(j.place, 'apartment');
  assert.equal(j.ride.height, 19.8);
  assert.ok(j.go(11.33, 26.4));
  finish(j);
  assert.ok(Math.hypot(j.pose.x - 11.33, j.pose.z - 26.4) < 0.05);
  j.tour();
  finish(j);
  assert.equal(j.place, 'street');
  assert.equal(j.ride.floor, 1);
});

test('v003 elevator turns smoothly from the floor display toward the exit on both rides', () => {
  const j = make();
  for (const floor of [7, 1]) {
    Object.assign(j.pose, { x: 22.23, z: 24, yaw: Math.PI / 2 });
    j.next();
    let degrees = 0;
    for (let i = 0; i < 60 * 8 && j.trip !== 'opening'; i++) {
      const yaw = j.pose.yaw;
      j.advance();
      const delta = ((yaw - j.pose.yaw) * 180) / Math.PI;
      assert.ok(delta >= -0.001 && delta < 2.5, 'camera lurched by ' + delta + ' degrees');
      degrees += delta;
    }
    assert.equal(j.trip, 'opening');
    assert.equal(j.ride.floor, floor);
    assert.ok(Math.abs(degrees - 180) < 0.01, 'must face the doors before they open');
    finish(j);
  }
});

test('v003 free driving continues beyond the old map edge, then parks at a local curb', () => {
  const j = make();
  assert.ok(j.drive());
  j.input.keys.add('KeyW');
  run(j, 60 * 19);
  assert.ok(j.pose.x < -100);
  const { x } = j.pose;
  assert.ok(j.drive());
  assert.equal(j.place, 'street');
  assert.ok(j.nav.isFree(j.pose.x, j.pose.z));
  assert.ok(Math.abs(x - j.pose.x) < 8);
  assert.ok(!j.driving && !j.sprinting);
});

test('v003 traffic signal posts move with their intersection and leave the sidewalk passable', () => {
  const j = make();
  for (const [a, b] of [
    [0, 0],
    [-5, 4],
    [9, -8],
  ]) {
    const x = crossX(a),
      z = crossZ(b);
    Object.assign(j.pose, { x: x + 8.55, z: z + 8.55 });
    j.nav.stream(j.pose.x, j.pose.z, true);
    assert.ok(j.nav.isFree(j.pose.x, j.pose.z));
    for (const i of [-1, 1])
      for (const k of [-1, 1]) assert.equal(j.nav.isFree(x + i * 6.55, z + k * 6.55), false);
  }
});

test('v003 settles a tilted view before takeoff and holds it until the exit turn', () => {
  const j = make();
  for (const up of [true, false]) {
    Object.assign(j.pose, { x: 22.23, z: 24, yaw: -Math.PI / 2, pitch: up ? -1.2 : 1.1 });
    j.next();
    let samples = 0;
    for (let i = 0; i < 60 * 9 && j.trip !== 'opening'; i++) {
      const yaw = j.pose.yaw;
      j.advance();
      assert.ok(Math.abs(j.pose.yaw - yaw) < 0.044, 'turn exceeded 2.5 degrees per step');
      const distance = up ? j.ride.height : 19.8 - j.ride.height;
      if (j.trip === 'moving' && distance < 8) {
        assert.ok(Math.abs(Math.sin(j.pose.yaw) - 1) < 1e-10);
        assert.equal(j.pose.pitch, 0.1);
        samples++;
      }
    }
    assert.ok(samples > 90);
    assert.equal(j.trip, 'opening');
    finish(j);
  }
});
