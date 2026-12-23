import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const {
  module: { signals, aspect, walkLight, stopBar, demand },
} = await runnerImport('./lib/v007/traffic.ts');
const {
  module: { parkedOverlap },
} = await runnerImport('./lib/v006/traffic.ts');
const city = makeCity(
  JSON.parse(readFileSync('public/v006/boston.json')),
  gunzipSync(readFileSync('public/v006/terrain.gz')).buffer,
  true,
);
const network = signals(city);
const street = (id) => city.streets.find((s) => s.id === id);
const newbury = network.get(street('s8610')).end;
const exeter = network.get(street('s4205')).end;
const observer = { x: -3404.04, z: -4044.07 };

test('Newbury and Exeter share a protected WALK phase and physical signal posts', () => {
  assert.equal(newbury.seed, exeter.seed);
  assert.notEqual(newbury.axis, exeter.axis);
  const posts = city.posts.filter((p) => p.arm.seed === newbury.seed);
  assert.equal(posts.length, 8);
  for (const post of posts) {
    assert.ok(city.clearOfRoad(post.x, post.z, post.r));
    assert.ok(city.terrain.props(post.x, post.z).includes(post));
  }
  const seen = new Set();
  for (let i = 0; i < 180; i++) {
    const time = i / 4;
    const a = aspect(newbury, time),
      b = aspect(exeter, time);
    if (walkLight(exeter, time)) {
      assert.equal(a, 'red');
      assert.equal(b, 'red');
      seen.add('walk');
    }
    assert.ok(a === 'red' || b === 'red');
    seen.add(a);
  }
  assert.deepEqual([...seen].sort(), ['amber', 'green', 'red', 'walk']);
  assert.ok(!network.has(street('s18529')));
  assert.ok(demand(8) > demand(15) && demand(17) > demand(2));
});

test('Back Bay traffic stops before the stripe, turns with signals and leaves parked spaces', () => {
  const simulation = city.traffic();
  simulation.advance(0.04, observer);
  let redWaits = 0,
    passed = 0,
    blinkers = 0,
    parked = 0,
    left = 0;
  const gap = (c) => c.lane.end - c.at - stopBar - c.length / 2 - 0.35;
  for (let i = 0; i < 1800; i++) {
    const previous = simulation.cars.map((c) => ({
      c,
      x: c.x,
      z: c.z,
      lane: c.lane,
      gap: gap(c),
      committed: c.committed,
      parked: c.parkedUntil !== undefined,
    }));
    simulation.advance(0.05, observer);
    for (const prev of previous) {
      const { c, lane } = prev;
      if (prev.parked && c.parkedUntil === undefined) left++;
      if (!prev.parked && c.parkedUntil !== undefined) parked++;
      if (c.indicator) blinkers++;
      assert.ok(Math.hypot(c.x - prev.x, c.z - prev.z) < 1.2, 'the lane join should be continuous');
      if (!lane.signal || c.lane !== lane) continue;
      const signal = aspect(lane.signal, simulation.time);
      if (gap(c) < -1e-4 && prev.gap >= -1e-4) {
        passed++;
        if (!prev.committed) assert.notEqual(signal, 'red');
      }
      if (signal === 'red' && c.speed < 0.05 && Math.abs(gap(c)) < 0.01) redWaits++;
    }
  }
  assert.ok(passed > 15 && redWaits > 400 && blinkers > 20);
  assert.ok(parked >= 1 && left >= 1);
});

test('pedestrians wait at the curb, cross inside the Newbury markings, and return safely', () => {
  const simulation = city.traffic();
  simulation.advance(0.04, observer);
  const path = simulation.walkers.routes.find((p) => p.id === 'cross-s8610-false');
  assert.ok(path);
  const across = (p) => (p.x - newbury.center[0]) * newbury.dz - (p.z - newbury.center[1]) * newbury.dx;
  let crossing = 0,
    stopped = 0,
    arrivals = 0;
  for (let i = 0; i < 1800; i++) {
    const prev = path.at(simulation.time);
    simulation.advance(0.05, observer);
    const p = path.at(simulation.time);
    assert.ok(Math.hypot(p.x - prev.x, p.z - prev.z) < 0.1);
    if (!p.moving) stopped++;
    if (Math.abs(across(p)) < newbury.half) {
      if (Math.abs(across(prev)) >= newbury.half) {
        arrivals++;
        assert.ok(walkLight(newbury, simulation.time));
      }
      crossing++;
      const off = (p.x - newbury.center[0]) * newbury.dx + (p.z - newbury.center[1]) * newbury.dz;
      assert.ok(Math.abs(off) < 0.1);
      assert.equal(aspect(newbury, simulation.time), 'red');
      assert.ok(!simulation.blocked(p.x, p.z, 0.32));
    }
  }
  assert.equal(arrivals, 2);
  assert.ok(stopped > 300 && crossing > 130);
});

test('an unoccupied through lane lets a driver pass a parked car and return without overlap', () => {
  const simulation = city.traffic();
  const p = { x: -3332, z: -4049 };
  simulation.advance(0.05, p);
  const car = simulation.cars.find(
    (c) => c.lane.street === street('s8610') && c.at < c.lane.end - 70 && !c.parkedUntil,
  );
  assert.ok(car);
  const sin = Math.sin(car.yaw),
    cos = Math.cos(car.yaw);
  const parked = (simulation.parkedPlayer = { p: [car.x - sin * 23, car.z - cos * 23], yaw: -car.yaw });
  let signaledLeft = false,
    signaledRight = false;
  for (let i = 0; i < 150; i++) {
    simulation.advance(0.05, p);
    signaledLeft ||= car.indicator < 0;
    signaledRight ||= car.indicator > 0;
    assert.ok(!parkedOverlap(car, parked));
  }
  const dx = car.x - parked.p[0],
    dz = car.z - parked.p[1];
  assert.ok(signaledLeft && signaledRight);
  assert.ok(-sin * dx - cos * dz > 16 && Math.abs(cos * dx - sin * dz) < 0.4);
});

test('the elevated I-93 fleet and Frontage Road occupy different collision layers', () => {
  const simulation = city.traffic();
  const decks = city.decks;
  const [x, z] = decks.at(305, 1.7);
  const high = { x, z, elevated: true },
    low = { x, z, elevated: false };
  assert.ok(decks.over(x, z));
  assert.ok(simulation.separate(high) && !simulation.separate(low));
  decks.track([x, z], true);
  assert.ok(!simulation.separate(high) && simulation.separate(low));
  simulation.drive(1 / 60, [x, z], 0);
  assert.ok(simulation.cars.some((c) => c.elevated && decks.over(c.x, c.z)));
  decks.track([...city.stops[0].pos], true);
});
