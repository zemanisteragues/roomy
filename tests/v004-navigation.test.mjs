import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Journey, start },
} = await runnerImport('./lib/v004/journey.ts');
const {
  module: { address, blocked, demos, direction, entriesFor, frontOf, fronts, grid, length, station },
} = await runnerImport('./lib/v004/site.ts');
const {
  module: { lane, openLine, streetRoute, walkRoute },
} = await runnerImport('./lib/v004/routes.ts');
const {
  module: { outsideBlocked },
} = await runnerImport('./lib/v004/outskirts.ts');

const homes = demos(JSON.parse(readFileSync(new URL('../public/rebuilt/index.json', import.meta.url))));
const [suite, loft, house, studio] = homes;

function advance(j, frames) {
  for (let i = 0; i < frames; i++) j.advance();
}

function until(j, seconds, done) {
  for (let i = 0; i < seconds * 60 && !done(); i++) {
    const before = j.pos,
      driving = j.driving;
    j.advance();
    if (driving && j.driving) {
      assert.ok(length(before, j.pos) < 0.26, 'car jumped along the route');
      assert.ok(!j.traffic.blocked(...j.pos, 1.65), 'car overlapped traffic at ' + j.pos);
    }
  }
  assert.ok(done(), j.home.title + ' timed out in ' + j.mode + ' at ' + j.pos);
}

test('v004 each demo plan is linked to the correct street address and shares a door with other units', () => {
  assert.deepEqual(
    homes.map((h) => [h.plan.id, address(frontOf(h)), h.kind, h.floor]),
    [
      ['daylight', '28 Exeter St', 'apartment', 7],
      ['loft', '255 Newbury St', 'apartment', 3],
      ['villa', '174 Marlborough St', 'house', 1],
      ['studio', '125 Newbury St', 'apartment', 4],
    ],
  );
  const entries = entriesFor([...homes, { ...suite, id: 'another-unit', floor: 2 }]);
  assert.equal(entries.length, homes.length);
  for (const home of homes) {
    const entry = entries.find((e) => e.buildingId === home.buildingId);
    const f = frontOf(home);
    assert.deepEqual([entry.x, entry.z], f.door);
    assert.equal(entry.yaw, f.yaw);
    assert.equal(entry.number, address(f).split(' ')[0]);
    assert.ok(blocked(...f.door));
    assert.ok(length(f.step, f.door) < 3.6);
  }
});

test('v004 every selectable building has a clear walking route and a legal one-way approach by car', () => {
  assert.ok(fronts.size > homes.length);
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
    assert.ok(length(drive.at(-1), f.curb) < 10, id);
  }
});

test('v004 a nearby apartment requires reaching its door, riding up and returning to the same step', () => {
  const j = new Journey(suite);
  j.enter();
  assert.equal(j.mode, 'walk');
  j.action();
  assert.ok(j.auto && !j.driving);
  until(j, 45, () => j.mode === 'visit');
  assert.equal(j.visit.floorNumber, suite.floor);
  until(j, 15, () => j.mode === 'room');
  assert.equal(j.nav.plan, suite.plan);
  const pose = { ...j.nav.pose };
  j.photo();
  assert.equal(j.mode, 'photo');
  j.input.turn = 1;
  j.advance();
  j.select(house);
  assert.equal(j.home, suite);
  j.photo();
  assert.deepEqual(j.nav.pose, pose);
  j.leave();
  assert.ok(j.visit.returning);
  until(j, 15, () => j.mode === 'walk');
  assert.ok(j.arrived);
  assert.deepEqual(j.pos, j.front.step);
  assert.equal(j.nav, null);
});

test('v004 distant trips park and walk to the selected door, with direct entry for the house', () => {
  const j = new Journey(loft);
  for (const target of [loft, house, studio]) {
    j.select(target);
    j.action();
    assert.ok(j.auto && j.driving);
    assert.equal(j.parked, null);
    until(j, 220, () => j.arrived && !j.auto);
    assert.ok(j.parked);
    assert.deepEqual(j.pos, frontOf(target).step);
    until(j, 1, () => j.mode === 'visit');
    assert.equal(j.visit.stage, 'Entrance');
    assert.equal(j.visit.floorNumber, target.floor);
    until(j, 1, () => j.doorOpen === 1);
    until(j, target === house ? 2 : 15, () => j.mode === 'room');
    assert.equal(j.mode, 'room');
    assert.equal(j.nav.plan, target.plan);
    j.leave();
    assert.equal(j.visit.returning, true);
    until(j, target === house ? 3 : 15, () => j.mode === 'walk');
    assert.ok(j.arrived);
    advance(j, 100);
    assert.equal(j.mode, 'walk', 'exiting should not immediately trigger another visit');
  }
});

test('v004 enters a nearby home on foot or joystick but lets people walk past', () => {
  for (const home of homes) {
    const j = new Journey(house);
    j.homes = homes;
    const { step, yaw } = frontOf(home);
    j.pos = step;
    j.yaw = -yaw + Math.PI / 2;
    j.input.keys.add('KeyW');
    advance(j, 12);
    assert.equal(j.mode, 'walk');
    j.pos = step;
    j.yaw = -yaw;
    if (home === house) {
      j.input.keys.clear();
      j.input.stick = [0, -1];
    }
    j.advance();
    assert.equal(j.home, home);
    assert.equal(j.visit.stage, 'Entrance');
    assert.equal(j.doorOpen, 0);
    advance(j, 24);
    assert.ok(j.doorOpen > 0 && j.doorOpen < 1);
    j.skip();
    assert.equal(j.mode, 'room');
    j.reset();
    assert.equal(j.doorOpen, 0);
  }
});

test('v004 walking into a shared entrance keeps the selected apartment', () => {
  const unit = { ...suite, id: 'floor-ten', floor: 10 };
  const j = new Journey(unit);
  j.homes = [...homes, unit];
  j.pos = j.front.step;
  j.yaw = -j.front.yaw;
  j.input.keys.add('KeyW');
  j.advance();
  assert.equal(j.visit.floorNumber, 10);
});

test('v004 manual controls allow sprinting, taking over a trip, braking and parking', () => {
  const j = new Journey(loft);
  j.yaw = Math.PI;
  j.input.keys.add('KeyW');
  advance(j, 80);
  const walkSpeed = j.speed;
  assert.ok(j.pos[1] > start[1] + 3);
  j.input.keys.add('ShiftLeft');
  advance(j, 60);
  assert.ok(j.speed > 2 * walkSpeed);
  j.reset();
  j.drive();
  advance(j, 15);
  assert.ok(j.auto);
  const from = j.pos;
  j.input.keys.add('KeyW');
  advance(j, 100);
  assert.ok(j.driving && !j.auto);
  assert.ok(j.speed > 8 && j.pos[0] < from[0] - 8);
  j.input.keys.add('Space');
  advance(j, 80);
  assert.equal(j.speed, 0);
  j.vehicle();
  assert.ok(j.parked && !j.driving && !blocked(...j.pos));
  j.reset();
  assert.equal(j.parked, null);
  assert.deepEqual(j.pos, start);
  assert.equal(j.input.keys.size, 0);
});

test('v004 click-to-walk respects walls in mapped and generated blocks', () => {
  const j = new Journey(suite);
  assert.equal(j.go(j.front.door), false);
  const target = [start[0], start[1] + 2];
  assert.ok(j.go(target));
  advance(j, 180);
  assert.deepEqual(j.pos, target);
  j.pos = [520, 8];
  assert.ok(!outsideBlocked(...j.pos) && outsideBlocked(520, 24));
  assert.equal(j.go([520, 24]), false);
  j.yaw = Math.PI;
  j.input.keys.add('KeyW');
  advance(j, 180);
  assert.ok(j.pos[1] > 8 && !outsideBlocked(...j.pos));
});
