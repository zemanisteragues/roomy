import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const {
  module: { columbia: c },
} = await runnerImport('./lib/v005/columbia.ts');
const homes = c.homes(JSON.parse(readFileSync('public/rebuilt/index.json')));
const make = () => new Journey(homes[0], c);
const advance = (j, n) => {
  for (let i = 0; i < n; i++) j.advance();
};
const distance = ([x, z], [u, v]) => Math.hypot(x - u, z - v);

test('six campus stops are on dry land and support walking, driving and parking', () => {
  assert.equal(c.stops.length, 6);
  assert.ok(c.fronts.size > 1600);
  for (const stop of c.stops) {
    const j = make();
    assert.ok(c.walkable(stop.pos), stop.name);
    j.explore(stop.pos, stop.yaw);
    assert.equal(j.street, stop.name);
    j.input.keys.add('KeyW');
    advance(j, 35);
    assert.ok(distance(j.pos, stop.pos) > 1, stop.name);
    j.explore(stop.pos, stop.yaw);
    j.vehicle();
    assert.ok(j.driving, stop.name);
    const start = j.pos;
    j.input.keys.add('KeyW');
    advance(j, 94);
    assert.ok(distance(j.pos, start) > 5, stop.name);
    j.vehicle();
    assert.ok(j.mode === 'walk' && c.walkable(j.pos), stop.name);
    const parked = j.parked;
    j.vehicle();
    assert.ok(j.driving);
    if (parked) assert.deepEqual(j.pos, parked.p);
    j.reset();
    assert.deepEqual(j.pos, c.stops[0].pos);
  }
});
test('the shoreline blocks the avatar and the entire car, and rejects water travel', () => {
  const j = make();
  const stop = c.stops.find((s) => s.name === 'HarborWalk');
  assert.ok(!c.onLand(610, -64));
  assert.deepEqual(j.landing([610, -64]), j.pos);
  for (const drive of [false, true]) {
    j.explore(stop.pos, Math.PI / 2);
    if (drive) j.vehicle();
    j.input.keys.add('KeyW');
    j.sprint = true;
    let hit = false;
    for (let i = 0; i < 190; i++) {
      j.advance();
      if (j.impact?.kind === 'solid') hit = true;
      const [x, z] = j.pos;
      assert.ok(c.onLand(x, z));
      if (drive)
        for (const side of [-1.16, 1.16])
          for (const end of [-2.24, 2.24]) {
            const cs = Math.cos(j.yaw),
              s = Math.sin(j.yaw);
            assert.ok(
              c.onLand(x + side * cs + end * s, z + side * s - end * cs),
              'a wheel went into Dorchester Bay',
            );
          }
    }
    assert.ok(j.pos[0] > 454);
    if (drive) assert.ok(hit);
  }
});
test('campus traffic follows the curved University Drive loop and stays on land', () => {
  const j = make(),
    traffic = j.traffic;
  assert.ok(traffic.cars.length >= 15);
  for (let i = 0; i < 3300; i++) {
    traffic.advance(0.1, null);
    if (i % 11) continue;
    for (const car of traffic.cars) {
      assert.ok(c.onLand(car.x, car.z));
      assert.ok(!c.obstructed(car.x, car.z, 1.15), 'traffic inside an obstacle');
      assert.ok(!c.offRoad([car.x, car.z]));
    }
  }
});
test('the Columbia Point apartment opens by door or fast travel and exits at its own building', () => {
  const j = make();
  j.toEntrance();
  assert.ok(j.arrived);
  assert.ok(c.visible(j.pos, j.front.step));
  j.input.keys.add('KeyW');
  advance(j, 3);
  assert.equal(j.mode, 'visit');
  j.skip();
  assert.equal(j.mode, 'room');
  j.leave();
  j.skip();
  assert.deepEqual(j.pos, j.front.step);
  j.reset();
  j.vehicle();
  j.fastTravel();
  assert.ok(j.inside && j.home === homes[0] && !j.driving);
  j.leave();
  j.skip();
  assert.equal(j.mode, 'walk');
  assert.ok(j.arrived);
});
