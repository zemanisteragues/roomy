import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { harborHome, sunroom },
} = await runnerImport('./lib/v007/modeledRooms.ts');
const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const {
  module: { Motion, footprint },
} = await runnerImport('./lib/v001/motion.ts');
const {
  module: { polygonHit },
} = await runnerImport('./lib/v005/site.ts');
const {
  module: { doorways, EXIT, approachPoint },
} = await runnerImport('./lib/v007/suite.ts');

const original = Object.freeze({
  id: 'demo-harbor',
  title: 'Harbor Point demo',
  buildingId: 'b25431',
  kind: 'apartment',
  floor: 3,
  demo: true,
  plan: Object.freeze({ id: 'daylight', photo: '/rebuilt/daylight.jpg', panorama: true }),
});
const home = harborHome(original);
const { rooms } = home.layout;

test('Harbor Point uses distinct modeled rooms and plan thumbnails without borrowed captures', () => {
  assert.equal(home.buildingId, original.buildingId);
  assert.equal(home.plan, rooms[0].plan);
  assert.equal(rooms.length, 2);
  assert.notEqual(rooms[0].plan.photo, rooms[1].plan.photo);
  assert.match(home.layout.drawing, /^data:image\/svg\+xml,/);
  for (const { plan } of rooms) {
    assert.notEqual(plan.id, original.plan.id);
    assert.match(plan.photo, /^data:image\/svg\+xml,/);
    assert.equal(plan.panorama, false);
    assert.equal(plan.modeled, true);
    assert.ok(plan.windows.length);
    assert.equal(new Set(plan.objects.map((o) => o.id)).size, plan.objects.length);
    for (const o of plan.objects) {
      assert.equal(o.source, 'modeled');
      assert.equal(o.score, undefined);
      if (o.support) assert.equal(plan.objects.find((t) => t.id === o.support).height, o.base);
    }
  }
});

test('Harbor furniture stays inside each room and leaves access to the glazing, bedroom and lift', () => {
  for (const [index, { plan }] of rooms.entries()) {
    const nav = new Motion(plan);
    assert.deepEqual([nav.pose.x, nav.pose.z], plan.spawn);
    const solid = plan.objects.filter((o) => o.solid);
    for (const item of solid) {
      for (const [x, z] of footprint(item)) {
        assert.ok(polygonHit(plan.boundary, x, z, 0), item.id + ' outside plan');
        for (const other of solid) {
          if (other !== item)
            assert.ok(!polygonHit(footprint(other), x, z, 0.01), item.id + ' clips ' + other.id);
        }
      }
    }
    const doors = doorways(home.layout, index, nav, index === 0 ? 'Elevator' : undefined);
    assert.deepEqual(
      doors.map((d) => d.to),
      index === 0 ? [1, EXIT] : [0],
    );
    assert.ok(Math.abs(doors[0].z) < 0.1);
    for (const d of doors) assert.ok(nav.canReach(...approachPoint(d)));
    assert.ok(nav.canReach(0, -2.4), 'cannot walk to front window');
    nav.dispose();
  }
});

test('the bedroom doorway supports collision-aware walks both ways', () => {
  const j = new Journey(home);
  j.mode = 'room';
  j.switchRoom(0);
  for (const to of [1, 0]) {
    const door = j.portals.find((p) => p.to === to);
    assert.ok(door?.next);
    assert.ok(j.useDoor(door));
    for (let tick = 0; tick < 800 && (j.roomIndex !== to || j.nav.route.length); tick++) {
      j.advance();
      assert.ok(j.nav.isFree(j.nav.pose.x, j.nav.pose.z));
    }
    assert.equal(j.roomIndex, to);
    assert.equal(j.nav.route.length, 0);
    assert.equal(j.home.plan, rooms[to].plan);
  }
});

test('the Daylight sunroom matches the two glazed walls and leaves a route to the living room', () => {
  const plan = sunroom();
  const nav = new Motion(plan);
  assert.deepEqual(
    plan.windows.map((o) => o.side),
    [0, 1],
  );
  assert.equal(plan.panorama, false);
  assert.deepEqual([nav.pose.x, nav.pose.z], plan.spawn);
  const solid = plan.objects.filter((o) => o.solid);
  for (const item of solid) {
    for (const [x, z] of footprint(item)) {
      assert.ok(polygonHit(plan.boundary, x, z, 0), item.id + ' outside plan');
      for (const other of solid)
        if (other !== item)
          assert.ok(!polygonHit(footprint(other), x, z, 0.01), item.id + ' clips ' + other.id);
    }
  }
  const pins = [
    { name: 'Living room', x: 0.3, y: 0.45, north: 0, parent: null },
    { name: 'Sunroom', x: 0.78, y: 0.31, north: 0, parent: 0, plan },
  ];
  const doors = doorways({ rooms: pins }, 1, nav);
  assert.equal(doors.length, 1);
  assert.ok(nav.canReach(...approachPoint(doors[0])));
  assert.ok(nav.canReach(0, -1.68));
  nav.dispose();
});
