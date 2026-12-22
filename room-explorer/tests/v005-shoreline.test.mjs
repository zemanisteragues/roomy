import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { origin, bounds, land, buildings, streets, roadWidth },
} = await runnerImport('./lib/v005/campus.ts');
const {
  module: { polygonHit, length },
} = await runnerImport('./lib/v005/site.ts');
const dry = (x, z) => land.some((path) => polygonHit(path, x, z, 0));

test('Columbia Point has a measured shoreline and usable outlines', () => {
  assert.deepEqual(origin, { lat: 42.314, lon: -71.0385, tilt: 0 });
  assert.ok(dry(0, 0) && dry(340, -210) && dry(-200, -580));
  assert.ok(!dry(500, 0) && !dry(0, 450) && !dry(360, -360));
  for (const ring of land) {
    for (const [x, z] of ring) {
      assert.ok(x >= bounds.left && x <= bounds.right && z >= bounds.top && z <= bounds.bottom);
    }
  }
  const features = [...streets, ...buildings];
  assert.equal(new Set(features.map((f) => f.id)).size, features.length);
  for (const { id, path } of [...buildings, ...land.map((path) => ({ id: 'coast', path }))]) {
    assert.ok(path.length >= 3 && path.every(([x, z]) => Number.isFinite(x + z)), id);
    assert.equal(new Set(path.map(String)).size, path.length, id);
  }
});

test('both lanes of University Drive and the two campus access roads clear the water and buildings', () => {
  const roads = streets.filter((r) => /^(University Dr |Campus Center Drive|Columbia Point)/.test(r.name));
  for (const name of [
    'University Dr East',
    'University Dr North',
    'University Dr South',
    'University Dr West',
    'Campus Center Drive',
    'Columbia Point',
  ])
    assert.ok(
      roads.some((r) => r.name === name),
      name,
    );
  for (const { id, path, name } of roads) {
    const xs = path.map(([x]) => x),
      zs = path.map(([, z]) => z);
    const radius = roadWidth(name) / 2;
    const left = Math.min(...xs) - radius,
      right = Math.max(...xs) + radius;
    const top = Math.min(...zs) - radius,
      bottom = Math.max(...zs) + radius;
    const nearby = buildings.filter(
      (b) =>
        !(
          b.path.every(([x]) => x < left) ||
          b.path.every(([x]) => x > right) ||
          b.path.every(([, z]) => z < top) ||
          b.path.every(([, z]) => z > bottom)
        ),
    );
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        d = length(a, b),
        n = Math.ceil(d);
      assert.ok(d > 0, id);
      const u = b[0] - a[0],
        v = b[1] - a[1];
      for (let j = 0; j <= n; j++) {
        const x = a[0] + (u * j) / n,
          z = a[1] + (v * j) / n;
        for (const side of [-radius, radius]) assert.ok(dry(x - (side * v) / d, z + (side * u) / d), id);
        for (const lot of nearby) assert.ok(!polygonHit(lot.path, x, z, radius), id + ' crosses ' + lot.id);
      }
    }
  }
});
