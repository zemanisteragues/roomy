import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as T from 'three';
import { runnerImport } from 'vite';

const {
  module: { halos, pools },
} = await runnerImport('./components/v006/ground/lamps.ts');
const {
  module: { architecture },
} = await runnerImport('./components/v006/Architecture.tsx', {
  environments: { inline: { resolve: { noExternal: ['@react-three/fiber'], mainFields: ['module'] } } },
  oxc: { jsx: { runtime: 'automatic' } },
});

test('lamp pools stay on the 2 m ground grid and move with the visible lamps', () => {
  const lamps = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial(), 2);
  const ground = (x, z) => 4 + x * 0.03 - z * 0.1;
  const glow = halos(lamps);
  const spill = pools(ground);
  const geo = spill.mesh.geometry;
  assert.equal(glow.instanceMatrix, lamps.instanceMatrix);
  lamps.setMatrixAt(0, new T.Matrix4().makeTranslation(63.5, 5, -65.25));
  lamps.setMatrixAt(1, new T.Matrix4().makeTranslation(554, 7, -80));
  spill.update(lamps, 65, -60);
  const { position, uv } = geo.attributes;
  const indices = geo.index.array;
  assert.ok(geo.drawRange.count > 0);
  const end = Math.max(...indices.subarray(0, geo.drawRange.count));
  for (let i = 0; i <= end; i++) {
    const x = position.getX(i),
      z = position.getZ(i);
    assert.ok(x % 2 === 0 && z % 2 === 0);
    assert.ok(Math.abs(ground(x, z) - position.getY(i)) < 1e-5);
    assert.equal(x - uv.getX(i), 63.5);
    assert.equal(z - uv.getY(i), -65.25);
  }
  spill.update(lamps, 554, -80);
  assert.equal(geo.attributes.position, position);
  assert.equal(position.getX(0) - uv.getX(0), 554);
  spill.update(lamps, 0, 400);
  assert.equal(geo.drawRange.count, 0);
  for (const m of [lamps, glow, spill.mesh]) {
    m.dispose?.();
    m.material.dispose();
    m.geometry.dispose();
  }
});

test('near blocks replace the skyline once, including queued transitions and fast travel', () => {
  const buildings = [-21, 10].map((z, i) => ({
    id: 'house' + i,
    address: 'Test',
    height: 12,
    path: [
      [145, z],
      [145, z + 10],
      [156, z + 10],
      [156, z],
    ],
  }));
  const paint = Object.fromEntries(
    ['brick', 'trim', 'skyline', 'window', 'store', 'text', 'light', 'brass'].map((k) => [
      k,
      new T.MeshBasicMaterial(),
    ]),
  );
  const view = architecture({ buildings, ground: () => 5 }, [], paint);
  const faces = () => {
    let distant = 0,
      near = 0;
    view.group.traverseVisible((o) => {
      if (o.material === paint.brick) near++;
      if (o.name === 'Distant façades and rooftops') {
        const { geometry: g } = o;
        const used = g.index.array.subarray(0, g.drawRange.count);
        assert.ok(used.every((i) => i < g.attributes.position.count));
        // Four side panels with two triangles each and a rectangular roof.
        distant += used.length / 30;
      }
    });
    return { distant, near };
  };
  view.update(0, 0);
  assert.deepEqual(faces(), { distant: 2, near: 0 });
  view.update(7, 0);
  assert.deepEqual(faces(), { distant: 1, near: 1 });
  view.update(7, 0);
  assert.deepEqual(faces(), { distant: 0, near: 2 });
  view.update(2020, 0);
  assert.deepEqual(faces(), { distant: 0, near: 0 });
  view.update(142, 0);
  assert.deepEqual(faces(), { distant: 0, near: 2 });
  view.update(-18, 0);
  assert.deepEqual(faces(), { distant: 2, near: 0 });
  view.dispose();
  for (const mat of Object.values(paint)) mat.dispose();
});
