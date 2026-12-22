import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const {
  module: { directions },
} = await runnerImport('./lib/v006/directions.ts');
const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const read = (file) => JSON.parse(readFileSync(file));
const grid = gunzipSync(readFileSync('public/v006/terrain.gz'));
const city = makeCity(read('public/v006/boston.json'), grid.buffer);
const route = directions(city);
const stops = new Map(city.stops.map((s) => [s.name, s.pos]));
const distance = ([x, z], [u, v]) => Math.hypot(x - u, z - v);

function checkRoute(path) {
  assert.ok(path.length > 1);
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      [u, v] = path[i];
    const gap = distance(path[i - 1], path[i]);
    assert.ok(gap > 0, 'Repeated point at junction');
    total += gap;
    const nearest = city.nearestStreet([(x + u) / 2, (z + v) / 2]);
    assert.ok(nearest.distance < 0.001, 'Route cuts across a bend');
    assert.doesNotMatch(nearest.road.name, /private alley|ramp|tunnel|interstate/i);
    const count = Math.ceil(gap);
    for (let k = 0; k <= count; k++) {
      const a = x + ((u - x) * k) / count,
        b = z + ((v - z) * k) / count;
      assert.ok(city.onLand(a, b), 'Route leaves the shoreline');
      assert.ok(!city.obstructed(a, b, 1), 'Centreline is blocked');
    }
  }
  return total;
}

test('UMass and Back Bay have a continuous drivable centreline in both directions', () => {
  const from = stops.get('UMass Boston'),
    to = stops.get('Back Bay');
  const outward = checkRoute(route(from, to));
  const back = checkRoute(route(to, from));
  assert.ok(outward > distance(from, to) && outward < 9_000);
  assert.ok(Math.abs(outward - back) < 0.01);
});

test('every landmark reaches all five demos, snapping to streets at both ends', () => {
  const homes = city.homes(read('public/rebuilt/index.json'));
  assert.equal(homes.length, 5);
  for (const home of homes) {
    const { step } = city.fronts.get(home.buildingId);
    for (const [name, position] of stops) {
      const points = route(position, step);
      assert.ok(points.length >= 2, name + ' to ' + home.title);
      assert.ok(city.nearestStreet(points[0]).distance < 0.001);
      assert.ok(city.nearestStreet(points.at(-1)).distance < 0.001);
      assert.ok(distance(points.at(-1), step) < 15);
      checkRoute(points);
    }
  }
});

function fixture(streets, options = {}) {
  return directions({
    streets,
    nearStreets: () => streets,
    blocked: () => false,
    onLand: () => true,
    ground: () => 5,
    roadWidth: () => 8.8,
    ...options,
  });
}
const road = (name, ...path) => ({ name, path, direction: 'FT' });

test('interior projections retain bends and allow reverse travel on a one-way road', () => {
  const find = fixture([road('Main St', [0, 0], [10, 0], [10, 10])]);
  const bend = [10, 0];
  assert.deepEqual(find([11, 7], [3, 1]), [[10, 7], bend, [3, 0]]);
  assert.deepEqual(find([5, 1], [3, 1]), [
    [5, 0],
    [3, 0],
  ]);
  assert.deepEqual(find([5, 1], [12, 4]), [[5, 0], bend, [10, 4]]);
});

test('ignore private shortcuts, blocked centre spans, and isolated fragments', () => {
  const find = fixture(
    [
      road('Private Alley No. 5', [0, 0], [20, 0]),
      road('Ramp', [0, 0], [20, 0]),
      road('Through St', [0, 0], [0, 12], [20, 12], [20, 0]),
      road('Blocked St', [0, 0], [10, -1], [20, 0]),
      road('Island Rd', [1, 1], [2, 1]),
    ],
    { blocked: (x, z, r) => Math.hypot(x - 10, z + 1) < r },
  );
  const start = [0, 1],
    end = [20, 0];
  assert.deepEqual(find([1, 1], end), [start, [0, 12], [20, 12], end]);
});

test('no hint when no reachable road exists on this shore', () => {
  const find = fixture([road('Pier Rd', [0, 0], [20, 0])], { onLand: (_, z) => z < 5 || z > 25 });
  assert.deepEqual(find([5, 1], [12, 30]), []);
  assert.deepEqual(find([5, 1], [900, 4]), []);
  assert.deepEqual(fixture([])([1, 2], [5, 0]), []);
});
