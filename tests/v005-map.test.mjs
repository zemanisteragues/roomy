import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const load = async (file) => (await runnerImport('./lib/' + file + '.ts')).module;
const old = await load('v004/site');
const {
  bounds,
  buildings,
  columns,
  columnZero,
  demos,
  direction,
  frontOf,
  fronts,
  grid,
  nearbyBuildings,
  origin,
  rows,
  rowZero,
  station,
  streets,
  within,
} = await load('v005/site');
const { start } = await load('v005/journey');
const { lane, openLine, streetRoute, walkRoute } = await load('v005/routes');
const { outsideBlocked, outskirts } = await load('v005/outskirts');

test('the larger Boston extract preserves the original homes and selectable addresses', () => {
  assert.deepEqual(origin, old.origin);
  const area = (b) => (b.right - b.left) * (b.bottom - b.top);
  assert.ok(area(bounds) > 4 * area(old.bounds));
  assert.ok(streets.length > old.streets.length * 3);
  assert.ok(buildings.length > old.buildings.length * 3);
  assert.ok(fronts.size > old.fronts.size * 3);
  for (const id of old.fronts.keys()) assert.ok(fronts.has(id), id);
  const plans = JSON.parse(readFileSync(new URL('../public/rebuilt/index.json', import.meta.url)));
  const homes = demos(plans);
  assert.deepEqual(homes, old.demos(plans));
  for (const home of homes) assert.deepEqual(frontOf(home), old.frontOf(home));
  const doors = [...fronts.values()].map((f) => f.door);
  for (const [axis, edge, sign] of [
    [0, 'left', -1],
    [0, 'right', 1],
    [1, 'top', -1],
    [1, 'bottom', 1],
  ]) {
    assert.ok(
      doors.some((p) => (p[axis] - old.bounds[edge]) * sign > 75),
      edge,
    );
  }
});

test('named streets keep stable indices and connect continuously to generated blocks', () => {
  assert.equal(grid.streetX(0), 'Exeter St');
  assert.equal(grid.streetZ(0), 'Newbury St');
  assert.ok(columns.some((r) => r.name === 'Massachusetts Ave'));
  assert.ok(rows.some((r) => r.name === 'Beacon St'));
  for (const [vertical, lines, zero, before, at, index, name] of [
    [true, columns, columnZero, old.columns, grid.crossX, grid.indexX, grid.streetX],
    [false, rows, rowZero, old.rows, grid.crossZ, grid.indexZ, grid.streetZ],
  ]) {
    for (const oldRoad of before)
      assert.ok(
        lines.some((r) => r.name === oldRoad.name && r.at === oldRoad.at && r.sign === oldRoad.sign),
        oldRoad.name,
      );
    for (let i = -zero - 2; i <= lines.length - zero + 1; i++) {
      const road = lines[i + zero];
      if (road) {
        assert.equal(at(i), road.at);
        assert.equal(name(i), road.name);
        assert.equal(direction(vertical, i), road.sign);
      }
      assert.equal(index(at(i)), i);
      const mid = (at(i) + at(i + 1)) / 2;
      assert.ok(at(i + 1) - at(i) > 40);
      assert.equal(index(mid - 0.01), i);
      assert.equal(index(mid + 0.01), i + 1);
    }
  }
});

test('building collision lookup covers the car across cell edges and keeps generated lots outside the survey', () => {
  for (const building of buildings) {
    for (const [x, z] of building.path) {
      for (const dx of [-3, 3])
        for (const dz of [-3, 3]) assert.ok(nearbyBuildings(x + dx, z + dz).includes(building), building.id);
    }
  }
  let count = 0;
  for (let i = grid.indexX(bounds.left) - 2; i <= grid.indexX(bounds.right) + 1; i++) {
    for (let j = grid.indexZ(bounds.top) - 2; j <= grid.indexZ(bounds.bottom) + 1; j++) {
      for (const { left, right, top, bottom } of outskirts(i, j)) {
        assert.ok(
          right <= bounds.left || left >= bounds.right || bottom <= bounds.top || top >= bounds.bottom,
        );
        const p = [(left + right) / 2, (top + bottom) / 2];
        assert.ok(!within(p) && outsideBlocked(...p));
        count++;
      }
    }
  }
  assert.ok(count > 0);
});

test('every v005 entrance has a clear sidewalk route and a connected guided drive', () => {
  for (const [id, f] of fronts) {
    const walk = walkRoute(start, f);
    assert.deepEqual(walk[0], start, id);
    assert.deepEqual(walk.at(-1), f.step, id);
    for (let i = 1; i < walk.length; i++) assert.ok(openLine(walk[i - 1], walk[i]), id);

    const drive = streetRoute(start, f);
    for (let i = 1; i < drive.length; i++) {
      const a = drive[i - 1],
        b = drive[i];
      const vertical = a[0] === b[0];
      const index = vertical ? grid.indexX(a[0]) : grid.indexZ(a[1]);
      const road = { vertical, index };
      const axis = vertical ? 0 : 1;
      assert.equal(a[axis], b[axis], id);
      assert.ok(Math.abs(a[axis] - lane(road)) < 1e-6, id);
      assert.ok((station(road, b) - station(road, a)) * direction(vertical, index) > 0, id);
    }
    assert.equal(station(f.road, drive.at(-1)), station(f.road, f.curb), id);
  }
});

test('fitting Boston footprints preserves concave walls without crossings or doubled-back edges', () => {
  // Independently use orientation tests, so collinear overlaps fail as well.
  const turn = ([x, z], [a, b], [u, v]) => {
    const cross = (a - x) * (v - z) - (b - z) * (u - x);
    return Math.abs(cross) < 1e-8 ? 0 : Math.sign(cross);
  };
  const intersects = (a, b, c, d) => {
    for (const k of [0, 1]) {
      if (Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.max(c[k], d[k]) < Math.min(a[k], b[k]))
        return false;
    }
    return turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
  };
  for (const { id, path } of buildings) {
    const n = path.length;
    assert.ok(n >= 3 && new Set(path.map(String)).size === n, id);
    for (let i = 0; i < n; i++) {
      const a = path[i],
        b = path[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        assert.ok(!intersects(a, b, path[j], path[(j + 1) % n]), id + ' edges ' + i + ' and ' + j);
      }
    }
  }
  // These seven buildings used to cross themselves on the street setback.
  for (const id of ['b11737', 'b99291', 'b99350', 'b125183', 'b127458', 'b127604', 'b127656']) {
    const f = fronts.get(id);
    assert.ok(f, id);
    const { path } = f.building;
    const winding = new Set(
      path.map((p, i) => turn(p, path[(i + 1) % path.length], path[(i + 2) % path.length])),
    );
    assert.ok(winding.has(-1) && winding.has(1), id + ' lost its concavity');
  }
});
