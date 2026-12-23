import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Handling },
} = await runnerImport('./lib/v005/handling.ts');
const {
  module: { PedestrianClearance },
} = await runnerImport('./lib/v006/clearance.ts');
const {
  module: { withImpacts },
} = await runnerImport('./lib/v007/pedestrianImpact.ts');
const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const dt = 1 / 60;

function encounter(x, z, walkable = () => true) {
  const pose = { x, z, yaw: Math.PI };
  const path = withImpacts(
    { id: 'pedestrian', speed: 1.5, at: () => pose, step: () => pose },
    { walkable },
    [],
  );
  const pedestrians = new PedestrianClearance();
  const traffic = { cars: [], v007: true, terrain: { props: () => [], edges: () => [] }, pedestrians };
  const driver = new Handling();
  let time = 0;
  function step(car = null) {
    const pose = path.step((time += dt), dt, null, car);
    pedestrians.nearby[0] = { ...pose, strike: path.strike };
    return pose;
  }
  step();
  const drive = (pos, speed, throttle) => driver.advance(traffic, pos, 0, speed, 0, throttle, false);
  return { pedestrians, driver, step, drive, pose: () => path.at(time) };
}

for (const [label, z, speed, target] of [
  ['forward', -2.7, 18, 15],
  ['reverse', 2.7, -4, -4],
  ['slow', -2.7, 1.4, 15],
]) {
  test('manual v007 ' + label + ' contact keeps momentum and produces one reaction across substeps', () => {
    const e = encounter(0, z);
    let car = { pos: [0, 0], speed };
    for (let i = 0; i < 12; i++) {
      const previous = car.speed;
      car = e.drive(car.pos, car.speed, target);
      assert.ok(car.speed / previous > 0.9, 'impact must not take the car to a halt');
      if (e.pedestrians.hits) break;
      e.step();
    }
    const { fall } = e.pose();
    assert.equal(e.pedestrians.hits, 1);
    assert.equal(fall.age, 0);
    assert.equal(fall.strength < 0.25, label === 'slow');
    assert.ok(Math.abs(Math.hypot(fall.dx, fall.dz) - 1) < 1e-5);
    assert.equal(Math.sign(fall.dz), Math.sign(z));
    assert.equal(e.driver.yielding, false);
    assert.equal(e.driver.impact, null);
    const age = e.pose().fall.age;
    for (let i = 0; i < 24; i++) e.pose();
    assert.equal(e.pose().fall.age, age, 'rendering must not advance a reaction');
    for (let i = 0; i < 36; i++) {
      e.step({ p: car.pos, yaw: 0 });
      car = e.drive(car.pos, car.speed, target);
    }
    assert.equal(e.pedestrians.hits, 1);
    assert.ok(Math.hypot(e.pose().x, e.pose().z - z) > 0.4);
    for (let i = 0; i < 300; i++) e.step();
    assert.equal(e.pose().fall, undefined);
    assert.deepEqual([e.pose().x, e.pose().z], [0, z]);
  });
}

test('the door can hit a walker during a sideways skid and a close pass in the adjacent lane misses', () => {
  const e = encounter(1.64, 0);
  e.driver.slide = 9;
  e.drive([0, 0], 0, 0);
  assert.equal(e.pedestrians.hits, 1);
  assert.ok(e.driver.slide > 7);
  assert.ok(e.pose().fall.dx > 0);
  const miss = encounter(1.7, -4);
  let car = { pos: [0, 0], speed: 18 };
  for (let n = 0; n < 30; n++) car = miss.drive(car.pos, car.speed, 15);
  assert.equal(car.speed, 18);
  assert.equal(miss.pedestrians.hits, 0);
});

test('a blocked landing stays in bounds and recovery waits for the parked car to leave', () => {
  const e = encounter(0, -2.7, ([x]) => Math.abs(x) < 0.5);
  e.drive([0, 0], 15, 15);
  const parked = { p: [0, -2.7], yaw: 0 };
  for (let n = 0; n < 230; n++) {
    const p = e.step(parked);
    assert.ok(Math.abs(p.x) < 0.5);
  }
  assert.ok(e.pose().fall);
  assert.ok(e.pedestrians.blocksCar(parked.p, 0));
  assert.ok(e.pedestrians.blocksFoot(parked.p));
  for (let n = 0; n < 190; n++) e.step();
  assert.equal(e.pose().fall, undefined);
  assert.equal(e.pedestrians.hits, 1);
});

test('a parked vehicle and a walker on foot never trigger an impact', () => {
  const e = encounter(0, -2.7);
  assert.equal(e.pedestrians.speedLimit([0, 0], 0, false), 0);
  assert.equal(e.pedestrians.blocksCar([0, -0.4], 0), true);
  assert.equal(e.pedestrians.blocksFoot([0, -2.2]), true);
  e.drive([0, -0.4], 0, 0);
  assert.equal(e.pedestrians.hits, 0);
  assert.equal(e.pose().fall, undefined);
});

const city = makeCity(
  JSON.parse(gunzipSync(readFileSync('public/v007/city.gz'))),
  gunzipSync(readFileSync('public/v007/terrain.gz')).buffer,
  true,
);
for (const [start, id] of [
  [2, 'cross-s17792-true'],
  [4, 's17792-1-3'],
]) {
  test('Beacon Hill ' + id + ' reacts at the bumper and resumes its route without a teleport', () => {
    const home = city.homes(JSON.parse(readFileSync('public/rebuilt/index.json')))[0];
    const stop = city.stops.find((s) => s.name === 'Beacon Hill');
    const j = new Journey(home, city);
    j.explore(stop.pos, stop.yaw + 0.63);
    for (let i = 0; i < 4; i++) j.advance();
    j.vehicle();
    assert.ok(j.driving);
    for (let i = 4; i < 60 * start; i++) j.advance();
    j.input.keys.add('KeyW');
    const path = j.traffic.walkers.routes.find((p) => p.id === id);
    const pose = () => path.at(j.traffic.time);
    for (let i = 0; i < 85 && !j.traffic.pedestrians.hits; i++) j.advance();
    assert.equal(j.traffic.pedestrians.hits, 1);
    assert.ok(j.speed > 5 && !j.yielding);
    assert.ok(pose().fall);
    let previous = { ...pose() };
    // Move the car clear and continue simulating the real street.
    j.explore(stop.pos, stop.yaw);
    let recovered;
    for (let i = 0; i < 360; i++) {
      j.advance();
      const p = pose();
      assert.ok(Math.hypot(p.x - previous.x, p.z - previous.z) < 0.21);
      if (i === 280) recovered = { ...p };
      previous = { ...p };
    }
    assert.ok(!pose().fall);
    assert.ok(Math.hypot(pose().x - recovered.x, pose().z - recovered.z) > 0.3);
    assert.equal(j.traffic.pedestrians.hits, 1);
  });
}

test('a walker on Frontage Road only reacts to contact at street level', () => {
  const deck = city.decks;
  const traffic = city.traffic();
  const above = deck.at(319, 0);
  deck.track(above, true);
  traffic.drive(dt, above, 0);
  const walker = traffic.walkers.routes.find((path) => path.id === 's1555-4-3');
  const { x, z } = walker.at(traffic.time);
  assert.ok(deck.upper && deck.over(x, z) && deck.height(x, z) - city.ground(x, z) > 6);
  const contact = () => traffic.pedestrians.contact([x, z], 0, 0, -10, 0);
  assert.equal(contact(), 0);
  assert.equal(traffic.pedestrians.hits, 0);
  // Approach the same horizontal coordinates via the road below I-93.
  deck.track(city.stops.find((s) => s.name === 'Underpass').pos, true);
  traffic.drive(dt, above, 0);
  assert.equal(deck.upper, false);
  assert.ok(contact() > 0);
  assert.equal(traffic.pedestrians.hits, 1);
  assert.ok(walker.at(traffic.time).fall);
});

test('bumper offsets mirror the torque and hard hits carry farther than light ones', () => {
  function strike(x, speed, wall = Infinity) {
    const e = encounter(x, -2.7, ([u]) => Math.abs(u) < wall);
    assert.ok(e.pedestrians.contact([0, -0.1], 0, 0, -speed, 0));
    const { fall } = e.pose();
    const track = Array.from({ length: 60 }, () => {
      const p = e.step();
      return Math.hypot(p.x - x, p.z + 2.7);
    });
    return { ...fall, track };
  }
  const left = strike(-1, 15);
  const right = strike(1, 15);
  assert.equal(left.spin, -right.spin);
  assert.ok(right.spin > 0.4 && right.dx > 0 && left.dx < 0);
  assert.deepEqual(left.track, right.track);
  assert.ok(right.track.at(-1) > strike(1, 4).track.at(-1) + 0.35);
  const limited = strike(1, 15, 1.45);
  assert.ok(limited.track.at(-1) < right.track.at(-1) / 2);
  assert.deepEqual(limited.track.slice(0, 4), right.track.slice(0, 4));
  for (const track of [right.track, limited.track]) {
    for (let i = 1; i < track.length; i++) assert.ok(track[i] >= track[i - 1] - 1e-9);
    assert.equal(track.at(-1), track.at(-2));
  }
});

test('the pelvis follows gravity and sheds energy through ground contact', async () => {
  const {
    module: { fallMotion },
  } = await runnerImport('./lib/v007/fall.ts');
  const sample = (age) => fallMotion({ age, strength: 1, spin: 0.7 });
  const { landing } = sample(0);
  assert.ok(sample(0).drop === 0);
  assert.ok(landing > 0.4 && landing < 0.55);
  assert.ok(sample(0.08).drop < 0, 'the upward impulse should briefly lift the hips');
  const acceleration = (sample(0.3).drop - 2 * sample(0.2).drop + sample(0.1).drop) / 0.01;
  assert.ok(Math.abs(acceleration - 9.81) < 1e-6);
  const impact = sample(landing),
    bounce = sample(landing + 0.09),
    rest = sample(landing + 0.65);
  assert.ok(bounce.rebound > 0 && bounce.rebound < 0.05 && bounce.drop < impact.drop);
  assert.equal(impact.drop, rest.drop);
  assert.ok(impact.progress < bounce.progress && bounce.progress < rest.progress);
  assert.equal(rest.progress, 1);
  assert.equal(fallMotion({ age: 0.18, strength: 0.15 }).drop, 0);
});

test('a parked car that rolls over the landing interrupts the rise without replaying the impact', () => {
  const e = encounter(0.5, -2.7);
  e.pedestrians.contact([0, -0.1], 0, 0, -11, 0);
  const { fall } = e.pose();
  for (let i = 0; i < 125; i++) e.step();
  const { x, z } = e.pose();
  const age = fall.age;
  for (let i = 0; i < 100; i++) e.step({ p: [x, z], yaw: 0 });
  assert.ok(fall.age < age && fall.age > 1.2);
  assert.equal(e.pose().fall, fall);
  assert.deepEqual([e.pose().x, e.pose().z], [x, z]);
  for (let i = 0; i < 210; i++) e.step();
  assert.equal(e.pose().fall, undefined);
  assert.equal(e.pedestrians.hits, 1);
  assert.deepEqual([e.pose().x, e.pose().z], [0.5, -2.7]);
});
