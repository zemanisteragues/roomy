import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';
import * as T from 'three';

const {
  module: { terrainStream, tileKey },
} = await runnerImport('./lib/v008/streaming.ts');
const {
  module: { patch },
} = await runnerImport('./components/v006/ground/relief.ts');
const {
  module: { architecture },
} = await runnerImport('./components/v006/Architecture.tsx', {
  environments: { inline: { resolve: { noExternal: ['@react-three/fiber'], mainFields: ['module'] } } },
  oxc: { jsx: { runtime: 'automatic' } },
});

function grid() {
  const staged = new Set();
  let builds = 0,
    releases = 0;
  const stream = terrainStream(
    64,
    4,
    (i, j) => {
      const id = tileKey(i, j);
      assert.ok(!staged.has(id), 'duplicate patch');
      staged.add(id);
      builds++;
      return id;
    },
    (id) => {
      releases++;
      assert.ok(staged.delete(id), 'released twice');
    },
  );
  const step = (x, z, refining = false) => {
    const prev = builds,
      { x: u, z: v } = stream;
    const built = stream.advance(x, z, refining);
    assert.equal(builds - prev, Number(built), 'at most one patch per frame');
    assert.ok(staged.size <= 17, 'bounded warm strip');
    if (u === stream.x && v === stream.z) return;
    if (Math.abs(stream.x - u) > 1 || Math.abs(stream.z - v) > 1) {
      assert.equal(staged.size, 0, 'cold load cannot retain the old strip');
      return;
    }
    for (let i = stream.x - 4; i <= stream.x + 4; i++)
      for (let j = stream.z - 4; j <= stream.z + 4; j++) {
        const next = stream.take(i, j);
        if (Math.abs(i - u) <= 4 && Math.abs(j - v) <= 4) {
          assert.equal(next, undefined, 'old and new grids share unchanged tiles');
        } else {
          assert.equal(next, tileKey(i, j), 'missing tile at the seam');
          assert.ok(staged.delete(next));
        }
      }
    assert.equal(staged.size, 0, 'all staged geometry is now live');
  };
  return {
    stream,
    step,
    staged,
    get builds() {
      return builds;
    },
    get releases() {
      return releases;
    },
  };
}

test('v008 warms a strip before a seam and swaps all 9 edge patches together', () => {
  const g = grid();
  g.step(31, 31);
  for (let x = 32; x < 64; x++) g.step(x, 31, x % 2 === 0);
  assert.equal(g.staged.size, 9);
  assert.equal(g.stream.x, 0);
  g.step(64, 31);
  assert.equal(g.builds, 9);
  assert.equal(g.stream.x, 1);
  assert.equal(g.staged.size, 0);
});

test('diagonal moves, a reversal and a teleport never expose holes or keep stale work', () => {
  const g = grid();
  g.step(0, 0);
  for (let i = 0; i < 16; i++) g.step(-1, -1);
  assert.deepEqual([g.stream.x, g.stream.z], [0, 0]);
  assert.equal(g.staged.size, 16);
  g.step(-1, -1);
  assert.deepEqual([g.stream.x, g.stream.z], [-1, -1]);
  for (let i = 0; i < 6; i++) g.step(i, 2 * i);
  g.step(-3, 0);
  assert.ok(g.releases > 0);
  g.step(2400, -1200);
  assert.deepEqual([g.stream.x, g.stream.z], [37, -19]);
  g.step(2410, -1200);
  assert.ok(g.staged.size > 0);
  g.stream.dispose();
  assert.equal(g.staged.size, 0);
  g.step(0, 0);
  for (let i = 0; i < 1800; i++) g.step(230 * Math.sin(i / 40), 320 * Math.cos(i / 53));
  g.stream.dispose();
  assert.equal(g.staged.size, 0);
});

test('height halo preserves vertex, UV, winding and seam normals with fewer terrain samples', () => {
  let calls = 0;
  const city = {
    ground: (x, z) => {
      calls++;
      return Math.sin(x / 15 + z / 52) * 8 + Math.cos(z / 38);
    },
  };
  const scratch = new Float64Array(35 * 35);
  for (const [x, z] of [
    [-128, 64],
    [-64, 64],
    [64, -256],
  ]) {
    calls = 0;
    const base = patch(city, x, z),
      before = calls;
    calls = 0;
    const fast = patch(city, x, z, scratch);
    assert.ok(calls < before / 4);
    assert.deepEqual(fast.index.array, base.index.array);
    for (const field of ['position', 'uv', 'normal'])
      assert.deepEqual(fast.attributes[field].array, base.attributes[field].array);
    base.dispose();
    fast.dispose();
  }
});

test('the camera-facing block upgrades first after travel, retaining a proxy on the other side', () => {
  const buildings = [-72, 66].map((x, i) => ({
    id: 'test' + i,
    height: 19,
    path: [
      [x, -10],
      [x + 16, -10],
      [x + 16, 10],
      [x, 10],
    ],
  }));
  const paint = Object.fromEntries(
    ['brick', 'trim', 'skyline', 'window', 'store', 'text', 'light', 'brass'].map((k) => [
      k,
      new T.MeshBasicMaterial(),
    ]),
  );
  const model = architecture(
    { buildings, ground: () => 4, v007: true, v008: true, region: () => 'Logan Airport' },
    [],
    paint,
  );
  const count = () => {
    let near = [],
      far = 0;
    model.group.traverseVisible((o) => {
      if (o.material === paint.skyline) near.push(o.geometry.attributes.position.getX(0));
      if (o.name === 'Distant façades and rooftops')
        far += Math.min(o.geometry.index.count, o.geometry.drawRange.count) / 30;
    });
    return { near, far };
  };
  try {
    model.update(0, 0, 'Medium', Math.PI / 2);
    const frame = count();
    assert.equal(frame.near.length, 1);
    assert.ok(frame.near[0] > 0, 'facing east should prioritize eastern frontage');
    assert.equal(frame.far, 1);
    model.update(0, 0, 'Medium', Math.PI / 2);
    assert.equal(count().near.length, 2);
    assert.equal(count().far, 0);
    model.update(1800, 0);
    assert.equal(count().near.length, 0);
    model.update(0, 0, 'Medium', -Math.PI / 2);
    assert.ok(count().near[0] < 0, 'direction changes must reprioritize the new view');
    assert.equal(count().far, 1);
  } finally {
    model.dispose();
    Object.values(paint).forEach((m) => m.dispose());
  }
});
