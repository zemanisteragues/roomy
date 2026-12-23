import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { runnerImport } from 'vite';

const {
  module: { windowGround },
} = await runnerImport('./components/v007/windowGround.ts');

test('the window terrain follows street elevations and covers its footprint exactly once', () => {
  const ground = (x, z) => 12 + Math.sin(x * 0.01) + Math.cos(z * 0.03);
  const view = windowGround({ ground }, -3378.3, -4045.25, 'Medium');
  let area = 0;
  for (const mesh of view.group.children) {
    assert.ok(mesh.receiveShadow);
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      assert.equal(p.getY(i), Math.fround(ground(p.getX(i), p.getZ(i))));
    }
    const indices = mesh.geometry.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2];
      const twiceArea =
        (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
      assert.ok(twiceArea > 0);
      area += twiceArea / 2;
    }
  }
  assert.equal(area, 1024 ** 2);
  view.dispose();
});

test('window paving increases detail with quality and releases only its own masks and materials', async (t) => {
  const previous = globalThis.document;
  globalThis.document = {
    createElement() {
      const canvas = {};
      canvas.getContext = () => ({ canvas, fillRect() {}, translate() {}, setTransform() {} });
      return canvas;
    },
  };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const city = {
    v007: true,
    trees: [],
    ground: () => 5,
    onLand: () => true,
    land: Array(32).fill([
      [0, 0],
      [2, 0],
      [0, 3],
    ]),
    nearBuildings: () => [],
    nearStreets: () => [],
  };
  const {
    module: { streetMaps },
  } = await runnerImport('./components/v006/ground/paint.ts');
  const images = streetMaps.map(() => new T.Texture());
  const sky = new T.Texture();
  let sharedDisposals = 0;
  for (const texture of [...images, sky]) texture.addEventListener('dispose', () => sharedDisposals++);
  t.after(() => [...images, sky].forEach((texture) => texture.dispose()));
  let previousSize = 0;
  for (const quality of ['Low', 'Medium', 'High']) {
    const view = windowGround(city, -3378, -4046, quality, { images, sky });
    const tiles = view.group.children.filter((m) => m.material.map?.isCanvasTexture);
    assert.equal(tiles.length, 10);
    const owned = new Set();
    let released = 0;
    let pixels = 0;
    for (const { geometry, material } of tiles) {
      pixels += material.map.image.width ** 2;
      for (const item of [geometry, material, material.map]) owned.add(item);
    }
    for (const item of owned) item.addEventListener('dispose', () => released++);
    assert.ok(pixels > previousSize);
    previousSize = pixels;
    view.dispose();
    assert.equal(released, owned.size);
    assert.equal(sharedDisposals, 0);
  }
});
