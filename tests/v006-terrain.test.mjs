import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const {
  module: { elevation, groundPick },
} = await runnerImport('./lib/v006/terrain.ts');
const {
  module: { patch },
} = await runnerImport('./components/v006/ground/relief.ts');
const read = (file) => JSON.parse(readFileSync(file));
const data = read('public/v006/boston.json');
const city = makeCity(data, gunzipSync(readFileSync('public/v006/terrain.gz')).buffer);
const homes = city.homes(read('public/rebuilt/index.json'));
const heightAt = (name) => city.ground(...city.stops.find((s) => s.name === name).pos);

test('Boston terrain matches both districts, open water and surveyed hill ranges', () => {
  assert.ok(city.buildings.length > 30000 && city.streets.length > 7000);
  const ids = new Set(city.buildings.map((b) => b.id));
  for (const name of ['map', 'campus'])
    for (const b of read('lib/v005/' + name + '.json').buildings) assert.ok(ids.has(b.id), b.id);
  assert.equal(city.onLand(550, 0), false);
  assert.ok(city.ground(550, 0) < 0);
  assert.ok(!city.onLand(-5601, -1100));
  assert.ok(heightAt('Beacon Hill') > heightAt('Back Bay') + 10);
  assert.ok(heightAt('Mission Hill') > 45 && heightAt('Dorchester Heights') > 28);
  assert.ok(heightAt('HarborWalk') < 6);
  assert.throws(() => elevation(data.bounds, new ArrayBuffer(14)), /Incomplete terrain/);
});

test('tile edges share normals and elevation, including the diagonal used by picking', () => {
  const west = patch(city, -2304, -4800),
    east = patch(city, -2240, -4800);
  const n = Math.sqrt(west.attributes.position.count);
  for (let row = 0; row < n; row++)
    for (const field of ['position', 'normal']) {
      const a = west.attributes[field].array,
        b = east.attributes[field].array;
      const i = (row * n + n - 1) * 3,
        k = row * n * 3;
      assert.deepEqual(a.slice(i, i + 3), b.slice(k, k + 3));
    }
  for (const [x, z] of [
    [-2257.6, -4777.2],
    [-2256.3, -4776.2],
    [-2240, -4778],
  ]) {
    const y = city.ground(x, z);
    const hit = groundPick(city.ground, { x, y: y + 3, z: z + 4 }, { x: 0, y: -0.6, z: -0.8 });
    assert.ok(hit && Math.abs(hit[1] - z) < 0.005);
  }
  west.dispose();
  east.dispose();
});

test('every landmark is accessible on foot and supports taking and parking the car', () => {
  assert.equal(city.stops.length, 12);
  const j = new Journey(homes[0], city);
  for (const stop of city.stops) {
    assert.ok(city.walkable(stop.pos), stop.name);
    j.explore(stop.pos, stop.yaw);
    const [x, z] = j.pos;
    j.input.keys.add('KeyW');
    for (let i = 0; i < 35; i++) j.advance();
    assert.ok(Math.hypot(j.pos[0] - x, j.pos[1] - z) > 1, stop.name);
    j.explore(stop.pos, stop.yaw);
    j.vehicle();
    assert.ok(j.driving, stop.name);
    j.input.keys.add('KeyW');
    for (let i = 0; i < 110; i++) j.advance();
    assert.ok(Math.hypot(j.pos[0] - x, j.pos[1] - z) > 5, stop.name);
    j.vehicle();
    assert.ok(j.mode === 'walk' && city.walkable(j.pos), stop.name);
  }
});

test('descending Atlantic Street crosses tile boundaries at the road height', () => {
  const j = new Journey(homes[0], city),
    s = city.stops.find((s) => s.name === 'Dorchester Heights');
  j.explore(s.pos, s.yaw);
  j.vehicle();
  let prev = heightAt(s.name);
  j.input.keys.add('KeyW');
  for (let k = 0; k < 300; k++) {
    j.advance();
    const y = j.ground(...j.pos);
    assert.ok(Math.abs(y - prev) < 0.12);
    prev = y;
  }
  assert.ok(prev < heightAt(s.name) - 5);
  assert.ok(j.traffic.cars.length > 0);
});

test('Congress Street stays above water with room to drive across Fort Point Channel', () => {
  const { path } = data.streets.find((s) => s.id === 's7634');
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      dx = path[i][0] - x,
      dz = path[i][1] - z;
    const n = Math.ceil(Math.hypot(dx, dz));
    for (let j = 0; j <= n; j++)
      for (const lane of [-1.74, 0, 1.74]) {
        const a = x + (dx * j - dz * lane) / n,
          b = z + (dz * j + dx * lane) / n;
        assert.ok(city.onLand(a, b) && city.ground(a, b) > 1.5);
        assert.ok(!city.obstructed(a, b, 1.2));
      }
  }
});

test('the car clears the Fort Point railings and stays on the deck while driving', () => {
  const stop = city.stops.find((s) => s.name === 'Fort Point');
  const j = new Journey(homes[0], city);
  j.explore(stop.pos, stop.yaw);
  j.vehicle();
  j.input.keys.add('KeyW');
  assert.ok(
    city.trees.some(
      (f) => f.kind === 'rail' && f.next && Math.hypot(f.x - stop.pos[0], f.z - stop.pos[1]) < 40,
    ),
  );
  for (let frame = 0; frame < 510; frame++) {
    j.advance();
    assert.ok(j.ground(...j.pos) >= 2);
    assert.ok(city.nearestStreet(j.pos).distance < 2);
  }
  assert.ok(j.pos[0] > -1000);
});

test('all five homes have a clear approach and a level transition from door to room and back', () => {
  assert.equal(homes.length, 5);
  const j = new Journey(homes[0], city);
  for (const home of homes) {
    j.select(home);
    const { step, door } = j.front;
    assert.ok(city.walkable(step) && Math.abs(city.ground(...step) - city.ground(...door)) <= 0.32);
    j.toEntrance();
    assert.ok(j.arrived);
    j.enter();
    assert.equal(j.mode, 'visit');
    j.skip();
    assert.equal(j.mode, 'room');
    j.leave();
    j.skip();
    assert.ok(j.arrived);
  }
});
