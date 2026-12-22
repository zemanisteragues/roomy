import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const data = JSON.parse(readFileSync('public/v006/boston.json'));
const city = makeCity(data, gunzipSync(readFileSync('public/v006/terrain.gz')).buffer);
const ground = city.ground;

// Walk every surveyed segment, including its endpoints. Sample along the
// direction of travel on each side of a point to catch short dips that
// disappear if the average over the whole crossing is used.
function grades(streets, gap, lanes) {
  let minimum = Infinity,
    steepest = 0,
    change = 0,
    bank = 0;
  for (const { path } of streets) {
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        dx = path[i][0] - x,
        dz = path[i][1] - z;
      const length = Math.hypot(dx, dz);
      if (!length) continue;
      const u = dx / length,
        v = dz / length,
        count = Math.ceil(length / gap);
      for (let k = 0; k <= count; k++) {
        const cx = x + (dx * k) / count,
          cz = z + (dz * k) / count;
        for (const offset of lanes) {
          const a = cx - v * offset,
            b = cz + u * offset;
          const y = ground(a, b);
          const before = (y - ground(a - u * 2, b - v * 2)) / 2;
          const after = (ground(a + u * 2, b + v * 2) - y) / 2;
          const across = (ground(a - v, b + u) - ground(a + v, b - u)) / 2;
          minimum = Math.min(minimum, y);
          steepest = Math.max(steepest, Math.abs(before), Math.abs(after));
          change = Math.max(change, Math.abs(before - after));
          bank = Math.max(bank, Math.abs(across));
        }
      }
    }
  }
  return { minimum, steepest, change, bank };
}

test('both lanes of every bridge stay above water with smooth transitions onto land', () => {
  const bridges = data.streets.filter((s) => data.bridges.includes(s.id));
  assert.ok(bridges.length > 0 && bridges.length === data.bridges.length);
  const g = grades(bridges, 1, [-2, 0, 2]);
  assert.ok(g.minimum >= 2.09 && g.steepest < 0.07 && g.change < 0.02 && g.bank < 0.03, JSON.stringify(g));
});

test('the street network retains hills without abrupt dips between adjacent terrain cells', () => {
  const g = grades(data.streets, 2, [0]);
  assert.ok(
    g.minimum > 0.1 && g.steepest > 0.1 && g.steepest < 0.25 && g.change < 0.05 && g.bank < 0.16,
    JSON.stringify(g),
  );
});

test('Broadway parapets continue over the survey seam and all bridge posts sit on the surface', () => {
  const [ax, az] = data.streets.find((s) => s.id === 's16924').path[0];
  const rails = city.trees.filter((f) => f.kind === 'rail' && f.next);
  const sides = new Set();
  for (const {
    x,
    z,
    level,
    next: [u, v, y],
  } of rails) {
    assert.equal(level, ground(x, z));
    assert.equal(y, ground(u, v));
    assert.ok(Math.abs(y - level) < 0.08);
    // Project across the join of s16471 and s16924 on Broadway.
    if (Math.hypot(x - ax, z - az) < 6 && x - ax + 0.31 * (z - az) < 0 && u - ax + 0.31 * (v - az) >= 0)
      sides.add(Math.sign(z - az));
  }
  assert.deepEqual(sides, new Set([-1, 1]));
});

test('inland ponds sit just below their surveyed banks without draining the hills to sea level', () => {
  const ponds = JSON.parse(readFileSync('public/v006/ponds.json'));
  for (const [x, z] of [
    [-2258, -4676],
    [-4454, 870],
  ]) {
    const pond = ponds.find(({ ring }) => data.land[ring].some(([u, v]) => Math.hypot(x - u, z - v) < 45));
    assert.ok(pond && pond.level > 5);
    assert.ok(!city.onLand(x, z));
    assert.ok(ground(x, z) < pond.level && ground(x, z) > pond.level - 1);
    for (const p of data.land[pond.ring]) assert.ok(Math.abs(ground(...p) - pond.level) < 2);
  }
});

test('I-93 and Frontage Rd remain separate and level across both shoulders at Broadway', () => {
  const road = (id) => data.streets.find((s) => s.id === id);
  const highway = road('s18529');
  const service = ['s1555', 's19266', 's19360'].map(road);
  const width = city.roadWidth(highway.name) / 2 + city.roadWidth(service[0].name) / 2;
  const gap = (x, z, [a, b], [c, d]) => {
    const u = c - a,
      v = d - b;
    const t = Math.min(1, Math.max(0, ((x - a) * u + (z - b) * v) / (u * u + v * v)));
    return Math.hypot(x - a - t * u, z - b - t * v);
  };
  let min = Infinity,
    bank = 0,
    samples = 0;
  for (const street of [highway, service[1]]) {
    const { path } = street;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = path[i - 1],
        [c, d] = path[i];
      const length = Math.hypot(c - a, d - b),
        u = (c - a) / length,
        v = (d - b) / length;
      for (let t = 0; t <= length; t += 0.5) {
        const x = a + u * t,
          z = b + v * t;
        if (street === highway)
          for (const s of service) {
            for (let j = 1; j < s.path.length; j++) min = Math.min(min, gap(x, z, s.path[j - 1], s.path[j]));
          }
        if (Math.hypot(x + 1849.89, z + 3345.04) > 80) continue;
        samples++;
        bank = Math.max(bank, Math.abs(ground(x - v * 5.5, z + u * 5.5) - ground(x + v * 5.5, z - u * 5.5)));
        for (let r = -5.5; r <= 5.5; r += 0.5) {
          const px = x - v * r,
            pz = z + u * r;
          assert.ok(city.onLand(px, pz));
          assert.ok(Math.abs(ground(px, pz) - ground(px + u * 2, pz + v * 2)) < 0.1);
        }
      }
    }
  }
  assert.ok(samples > 400 && bank < 0.1 && min > width + 1.6, JSON.stringify({ samples, bank, min }));
  // Keep the intersection open even when the other street crosses a
  // bridge segment in the middle of the survey record.
  assert.equal(city.clearOfRoad(-1883.72, -3319.62, 0.45, highway.name), false);
  assert.equal(city.clearOfRoad(-1862.32, -3350.53, 0.45, highway.name), true);
});
