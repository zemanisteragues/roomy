import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const {
  module: { waterSurface, floatingBody, WaterDrive, towDelay },
} = await runnerImport('./lib/v008/water.ts');
const {
  module: { runtime },
} = await runnerImport('./lib/v008/runtime.ts');
const {
  module: { contact },
} = await runnerImport('./lib/v005/handling.ts');
const data = JSON.parse(gunzipSync(readFileSync('public/v007/city.gz')));
const city = makeCity(data, gunzipSync(readFileSync('public/v007/terrain.gz')).buffer, true, runtime('js'));
const home = city.homes(JSON.parse(readFileSync('public/rebuilt/index.json')))[0];
const surface = waterSurface(city.land);
const j = new Journey(home, city);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const tick = (n) => {
  for (let i = 0; i < n; i++) j.advance();
};
function start(name, drive = true) {
  const stop = city.stops.find((s) => s.name === name);
  j.explore(stop.pos, stop.yaw);
  if (drive) j.vehicle();
  assert.equal(j.driving, drive);
  return stop.pos;
}
function plunge(reverse = false) {
  start(reverse ? 'Harbor bench' : 'HarborWalk');
  if (reverse) j.input.keys.add('KeyS');
  else {
    j.input.keys.add('KeyW');
    j.input.keys.add('KeyD');
  }
  for (let n = 0; n < 420 && !j.immersion; n++) j.advance();
  assert.ok(j.immersion, 'shore walls should allow a vehicle through');
  assert.equal(j.immersion.waterY, 0);
  assert.equal(Math.sign(j.speed), reverse ? -1 : 1);
  assert.equal(j.impact, null);
  return j.immersion;
}

test('HarborWalk entry coasts and sinks, locks parking and returns facing dry land', () => {
  const hit = plunge();
  const start = [...j.pos];
  j.vehicle();
  assert.ok(j.driving && !j.parked);
  j.input.keys.add('KeyW');
  tick(6);
  assert.ok(j.speed > 0 && j.speed < hit.speed);
  tick(124);
  assert.ok(dist(start, j.pos) > 4 && j.speed < 1);
  const body = () => floatingBody(hit, j.ground(...j.pos), 0, 0);
  assert.ok(body().height < -0.45);
  tick(96);
  assert.ok(body().height < -1.55);
  tick(48);
  assert.equal(j.immersion, undefined);
  assert.ok(j.driving && city.walkable(j.pos) && !contact(j.pos, j.yaw, j.traffic));
  assert.ok(dist(start, j.pos) >= 6 && dist(start, j.pos) < 24);
  assert.equal(j.speed, 0);
  assert.ok(!j.input.keys.size);
  assert.ok((j.pos[0] - hit.x) * Math.sin(j.yaw) - (j.pos[1] - hit.z) * Math.cos(j.yaw) > 0);
});

test('backing into water has signed drift and can be recovered immediately', () => {
  const hit = plunge(true);
  tick(14);
  assert.ok(j.speed < 0 && j.speed > hit.speed);
  j.recover();
  const here = [...j.pos];
  assert.ok(city.walkable(here) && j.driving);
  tick(60 * towDelay + 1);
  assert.ok(dist(here, j.pos) < 0.03 && !j.immersion);
});

test('safe return rejects a newly occupied track and clears a submerged trip on fast travel', () => {
  const hit = plunge();
  const empty = j.water.landing(j);
  assert.ok(empty);
  j.traffic.cars.push({ x: empty.pos[0], z: empty.pos[1], yaw: -empty.yaw, width: 2, length: 4.5 });
  try {
    j.recover();
    assert.ok(city.walkable(j.pos) && dist(j.pos, empty.pos) > 3.5);
    assert.ok(!contact(j.pos, j.yaw, j.traffic));
  } finally {
    j.traffic.cars.pop();
  }
  plunge();
  j.fastTravel();
  assert.ok(j.inside && !j.immersion);
  j.reset();
  assert.equal(j.mode, 'walk');
  assert.equal(j.immersion, undefined);
  assert.ok(dist(j.pos, [hit.x, hit.z]) > 100);
});

test('shallow edges permit reversing, surveyed pond levels stall the car on the bottom', () => {
  for (const [x, z, level] of [
    [-4480, 870, 39.01],
    [-2290, -4675, 8.49],
  ]) {
    assert.equal(surface(x, z), level);
    assert.ok(level - city.ground(x, z) > 0.29);
    const water = new WaterDrive(city);
    const sample = { pos: [x, z], speed: 5, yaw: 0, ground: () => level - 0.08 };
    water.observe(sample, 0, 0);
    assert.equal(water.hit, undefined);
    sample.ground = city.ground;
    water.observe(sample, 0, 0);
    assert.equal(water.hit.waterY, level);
    water.hit.time = 3.8;
    assert.equal(floatingBody(water.hit, city.ground(x, z), 0, 0).height, city.ground(x, z));
  }
});

test('shoreline stays closed on foot and the outer map edge stays solid', () => {
  start('HarborWalk', false);
  j.yaw = 0.82;
  j.input.keys.add('KeyW');
  for (let n = 0; n < 480; n++) {
    j.advance();
    assert.ok(city.onLand(...j.pos) && !j.immersion);
  }
  assert.ok(contact([city.bounds.right - 0.5, 0], 0, j.traffic));
});

test('bridge decks, tunnel floor and physical railings remain solid', () => {
  for (const name of ['Fort Point', 'Tunnel']) {
    const startPos = start(name);
    j.input.keys.add('KeyW');
    for (let i = 0; i < 515; i++) {
      j.advance();
      assert.ok(!j.immersion && j.ground(...j.pos) > 0.25);
    }
    assert.ok(dist(startPos, j.pos) > 75, name);
  }
  const rail = city.trees.find((f) => f.kind === 'rail' && f.next);
  assert.ok(contact([rail.x, rail.z], 0, j.traffic));
});

test('the UMass curb stays grounded and the embankment carries the car into the water', () => {
  start('UMass Boston');
  j.input.keys.add('KeyW');
  for (let i = 0; i < 270; i++) {
    j.advance();
    assert.ok(!j.airborne && !j.landingSpeed);
  }
  assert.ok(dist(j.pos, [207, 174]) > 44);
  // Isolate terrain contact from other road users on the crossing.
  start('Underpass');
  const oldDrive = j.traffic.drive;
  j.traffic.drive = () => {};
  j.traffic.cars.length = 0;
  j.traffic.pedestrians.nearby.length = 0;
  try {
    let lift = 0;
    j.input.keys.add('KeyW');
    for (let i = 0; i < 520 && !j.immersion; i++) {
      if (i === 60) j.input.keys.add('KeyD');
      if (i === 78) j.input.keys.delete('KeyD');
      if (i === 330) {
        j.input.keys.delete('KeyW');
        j.input.keys.add('Space');
      }
      j.advance();
      if (j.airborne) {
        j.vehicle();
        assert.ok(j.driving && !j.immersion);
        lift = Math.max(lift, j.suspensionRoad.clearance);
      }
    }
    assert.ok(lift > 0.7 && j.immersion && !j.airborne);
    j.recover();
    assert.ok(!j.airborne && !j.immersion && city.onLand(...j.pos));
  } finally {
    j.traffic.drive = oldDrive;
    j.reset();
  }
});
