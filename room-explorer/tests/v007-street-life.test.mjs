import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';

const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const {
  module: { streetBatches },
} = await runnerImport('./components/v007/StreetLife.tsx', { oxc: { jsx: { runtime: 'automatic' } } });
const {
  module: { contact },
} = await runnerImport('./lib/v005/handling.ts');
const read = (file) => gunzipSync(readFileSync('public/v007/' + file + '.gz'));
const city = makeCity(JSON.parse(read('city')), read('terrain').buffer, true);

test('vendors and construction stay clear of travel lanes, entrances and map spawns', () => {
  const byName = new Map(city.installations.map((site) => [site.stop, site.kind]));
  assert.equal(byName.get('Back Bay'), 'cart');
  assert.equal(byName.get('UMass Boston'), 'cart');
  assert.equal(byName.get('South End'), 'works');
  assert.equal(byName.get('Fort Point'), 'works');
  const traffic = { terrain: city.terrain, cars: [] };
  for (const { stop, x, z, y, footprint } of city.installations) {
    const origin = city.stops.find((s) => s.name === stop).pos;
    assert.ok(Math.hypot(origin[0] - x, origin[1] - z) < 61);
    assert.equal(y, city.pavement(x, z));
    assert.equal(city.walkable([x, z]), false);
    assert.ok(contact([x, z], 0, traffic), 'drivers should collide with ' + stop);
    for (const p of footprint) {
      assert.ok(city.onLand(p.x, p.z));
      assert.ok(city.clearOfRoad(p.x, p.z, p.r + 1.95));
      assert.equal(city.blocked(p.x, p.z, p.r), false);
      assert.ok(city.terrain.props(p.x, p.z).includes(p));
      for (const s of city.stops) assert.ok(Math.hypot(s.pos[0] - p.x, s.pos[1] - p.z) > 5.2);
    }
  }
});

test('street details use only two reusable meshes and disappear outside the active radius', () => {
  const view = streetBatches(city);
  assert.equal(view.group.children.length, 2);
  for (const mesh of view.group.children) {
    assert.ok(mesh.isInstancedMesh);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(mesh.geometry.index.count / 3 < 6000);
  }
  for (const { x, z } of city.installations) {
    view.update(x, z);
    assert.ok(view.group.children.some((m) => m.visible && m.count > 0));
  }
  view.update(9000, 9000);
  assert.ok(view.group.children.every((m) => !m.visible && m.count === 0));
  view.dispose();
});
