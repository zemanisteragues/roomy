import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const {
  module: { stationing },
} = await runnerImport('./lib/v007/roads.ts');
const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const {
  module: { contact },
} = await runnerImport('./lib/v005/handling.ts');
const {
  module: { curbs },
} = await runnerImport('./components/v007/RoadCurbs.ts');
const {
  module: { deckGeometry },
} = await runnerImport('./components/v007/Roads.tsx', {
  environments: { inline: { resolve: { noExternal: ['@react-three/fiber'], mainFields: ['module'] } } },
  oxc: { jsx: { runtime: 'automatic' } },
});
const data = JSON.parse(gunzipSync(readFileSync('public/v007/city.gz')));
const city = makeCity(data, gunzipSync(readFileSync('public/v007/terrain.gz')).buffer, true);
const deck = city.decks;
const home = city.homes(JSON.parse(readFileSync('public/rebuilt/index.json')))[0];
const stop = (name) => city.stops.find((s) => s.name === name);
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

test('the viaduct rejoins both approaches with clear traffic lanes and smooth grades', () => {
  const traffic = city.traffic();
  for (const offset of [-1.7, 0, 1.7]) {
    let previous;
    for (let i = 0; i <= Math.ceil(deck.length); i++) {
      const d = Math.min(i, deck.length);
      const p = deck.at(d, offset);
      deck.track(p);
      const { nx, nz } = deck.sample(d);
      const y = deck.playerGround(...p);
      if (previous !== undefined) assert.ok(Math.abs(y - previous) < 0.116, 'grade discontinuity near ' + d);
      previous = y;
      if (i > 0 && i < deck.length) assert.equal(deck.upper, true);
      assert.equal(contact(p, Math.atan2(nz, nx), traffic), null, 'lane blocked near ' + d);
    }
    assert.equal(deck.upper, false);
  }
  const { deckTop, structure } = deckGeometry(deck, city.ground);
  assert.ok(structure.attributes.position.count > 0);
  const p = deckTop.attributes.position;
  for (let i = 0; i < p.count; i++) {
    assert.ok(deckTop.attributes.normal.getY(i) > 0.98);
    assert.ok(Math.abs(p.getY(i) - deck.height(p.getX(i), p.getZ(i))) < 0.03);
  }
  deckTop.dispose();
  structure.dispose();
});

test('Frontage Road can pass under the highway without climbing or colliding with its piers', () => {
  const j = new Journey(home, city);
  const s = stop('Underpass');
  j.explore(s.pos, s.yaw);
  const lower = city.streets.filter((s) => ['s1555', 's19266'].includes(s.id));
  let beneath = 0;
  for (const street of lower) {
    const path = stationing(street.path);
    for (let i = 0; i < path.length; i += 0.5) {
      const p = path.at(i);
      const { nx, nz } = path.frame(i);
      deck.track(p);
      assert.equal(deck.upper, false);
      assert.ok(Math.abs(j.ground(...p) - city.ground(...p)) < 0.001);
      assert.equal(contact(p, Math.atan2(nz, nx), j.traffic), null);
      if (deck.over(...p)) {
        assert.ok(deck.height(...p) - j.ground(...p) > 6);
        beneath++;
      }
    }
  }
  assert.ok(beneath > 100);
  for (const p of deck.piers) {
    assert.ok(city.clearOfRoad(p.x, p.z, 2.5));
    assert.ok(city.obstructed(p.x, p.z));
  }
  const pier = deck.piers.find((p) => p.offset === 0);
  const above = deck.at(pier.d);
  deck.track(above, true);
  assert.ok(!city.obstructed(...above));
  assert.ok(deck.upper);
  const edge = deck.at(pier.d, 4.1);
  assert.equal(deck.footpath(edge), false);
  assert.equal(contact(edge, 0, j.traffic)?.kind, 'solid');
  j.reset();
});

test('map guidance follows the active level at an overlapping pair of roads', () => {
  const j = new Journey(home, city);
  const p = deck.at(328);
  const door = j.front.step;
  deck.track(p, true);
  const fromTop = city.route(p, door);
  assert.ok(fromTop.length > 3);
  assert.ok(dist(fromTop[0], p) < 0.1);
  assert.ok(dist(fromTop[1], deck.at(360.7)) < 2 || dist(fromTop[1], deck.at(305)) < 2);
  j.reset();
  const below = city.route(p, door);
  assert.ok(below.length > 3);
  assert.ok(dist(fromTop[1], below[1]) > 2);
});

test('I-93 South tunnel remains above water with collision walls and usable exits', () => {
  const t = city.tunnel;
  const j = new Journey(home, city);
  for (const offset of [-1.7, 0, 1.7]) {
    let last;
    for (let d = 1; d < t.length; d++) {
      const p = t.at(d, offset);
      const { nx, nz } = t.frame(d);
      const y = city.ground(...p);
      assert.ok(city.onLand(...p) && y > 0.3);
      if (last !== undefined) assert.ok(Math.abs(y - last) < 0.14);
      last = y;
      if (d > t.portal && d < t.exit) assert.ok(y < 0.8);
      assert.equal(contact(p, Math.atan2(nz, nx), j.traffic), null);
    }
  }
  assert.ok(city.obstructed(...t.at(125, 4.87)));
  const stopHere = stop('Tunnel');
  j.explore(stopHere.pos, stopHere.yaw);
  j.vehicle();
  j.input.keys.add('KeyW');
  let bottom = Infinity;
  for (let tick = 0; tick < 515; tick++) {
    j.advance();
    bottom = Math.min(bottom, j.ground(...j.pos));
  }
  assert.ok(bottom < 0.7 && dist(j.pos, stopHere.pos) > 102, 'drive from the approach through both portals');
});

test('the Newbury raised curb meets the painted crossing at pavement level', () => {
  const s = city.streets.find((s) => s.id === 's8610');
  const path = stationing(s.path);
  const crossing = path.at(path.length - 9.1, 5.25);
  const sidewalk = path.at(path.length - 27, 5.25);
  assert.equal(city.pavement(...crossing), city.ground(...crossing));
  assert.ok(city.pavement(...sidewalk) - city.ground(...sidewalk) > 0.1);
  const g = curbs(city, Math.floor(sidewalk[0] / 64) * 64, Math.floor(sidewalk[1] / 64) * 64, 64);
  const pos = g.attributes.position;
  let count = 0;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i),
      v = pos.getZ(i);
    if (dist([u, v], sidewalk) < 1.5 && pos.getY(i) - city.ground(u, v) > 0.1) count++;
  }
  assert.ok(count > 0);
  g.dispose();
});

test('East Boston and Logan can route locally without inventing a harbor crossing', () => {
  const airport = stop('Logan Airport').pos;
  const east = stop('East Boston').pos;
  const downtown = stop('Beacon Hill').pos;
  deck.track(east, true);
  for (const [a, b] of [
    [east, airport],
    [airport, east],
  ]) {
    const route = city.route(a, b);
    assert.ok(route.length > 10);
    assert.ok(dist(a, route[0]) < 250 && dist(b, route.at(-1)) < 250);
    assert.deepEqual(city.route(a, downtown), []);
    assert.deepEqual(city.route(downtown, b), []);
  }
});
