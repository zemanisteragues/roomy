import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { runnerImport } from 'vite';

const {
  module: { windowBuildings },
} = await runnerImport('./components/v007/windowBuildings.ts');

function parcel(id, x) {
  return {
    id,
    height: 15,
    path: [
      [x, -5],
      [x + 12, -5],
      [x + 12, 5],
      [x, 5],
    ],
  };
}
const city = {
  ground: () => 2,
  region: () => 'Back Bay',
  nearBuildings: () => [
    parcel('host', -30),
    parcel('observer', -6),
    parcel('opposite', 10),
    parcel('block', 80),
    parcel('distant', 200),
  ],
};

test('apartment windows use street façades once per nearby parcel and retain borrowed materials', (t) => {
  const paint = Object.fromEntries(
    ['brick', 'trim', 'skyline', 'window', 'store', 'text', 'light', 'brass'].map((key) => [
      key,
      new T.MeshBasicMaterial(),
    ]),
  );
  let sharedDisposals = 0;
  for (const mat of Object.values(paint)) mat.addEventListener('dispose', () => sharedDisposals++);
  t.after(() => Object.values(paint).forEach((mat) => mat.dispose()));

  for (const [quality, count] of [
    ['Low', 1],
    ['Medium', 1],
    ['High', 2],
  ]) {
    const view = windowBuildings(city, new Set(['host']), 0, 0, quality, paint);
    const meshes = view.group.getObjectsByProperty('isMesh', true);
    const walls = meshes.find((m) => m.material === paint.brick);
    assert.equal(walls.geometry.index.count, count * 4 * 6);
    assert.ok(meshes.some((m) => m.material === paint.window && m.isInstancedMesh && m.count > 0));
    assert.equal(
      meshes.some((m) => m.material === paint.trim && m.castShadow),
      quality !== 'Low',
    );
    // A rectangular proxy has four walls plus a roof, two triangles each.
    const skyline = view.group.getObjectByName('Distant façades and rooftops');
    assert.equal(skyline.geometry.drawRange.count, (3 - count) * 5 * 6);

    const owned = new Set(meshes.map((m) => m.geometry));
    let disposed = 0;
    for (const geo of owned) geo.addEventListener('dispose', () => disposed++);
    view.dispose();
    assert.equal(disposed, owned.size);
    assert.equal(sharedDisposals, 0);
  }
});

test('the skyline can render without street assets while the textures load', () => {
  const view = windowBuildings(city, new Set(['host']), 0, 0, 'Medium');
  const skyline = view.group.getObjectByName('Distant façades and rooftops');
  assert.equal(skyline.geometry.index.count, 3 * 5 * 6);
  view.dispose();
});
