import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const {
  module: { contact },
} = await runnerImport('./lib/v005/handling.ts');
const {
  module: { parkedOverlap },
} = await runnerImport('./lib/v006/traffic.ts');
const {
  module: { sidewalks },
} = await runnerImport('./lib/v006/sidewalks.ts');
const read = (file) => JSON.parse(readFileSync(file));
const city = makeCity(
  read('public/v006/boston.json'),
  gunzipSync(readFileSync('public/v006/terrain.gz')).buffer,
);
const home = city.homes(read('public/rebuilt/index.json'))[0];

for (const [parking, angle] of [
  ['parallel', 0],
  ['diagonal', 0.46],
]) {
  test(`Beacon Street ${parking} parking keeps oncoming traffic moving after the player walks away`, () => {
    const j = new Journey(home, city);
    const { pos, yaw } = city.stops.find((s) => s.name === 'Beacon Hill');
    j.explore(pos, yaw + angle);
    j.advance();
    j.vehicle();
    assert.equal(j.mode, 'drive');
    j.advance();
    j.vehicle();
    j.advance();
    assert.equal(j.mode, 'walk');
    assert.deepEqual(j.parked, { p: pos, yaw: yaw + angle });
    const parked = j.parked;

    // Distances along and across the street use the road heading, even
    // when the driver has left the car at an angle to the kerb.
    const along = (c) => (c.x - pos[0]) * Math.sin(yaw) - (c.z - pos[1]) * Math.cos(yaw);
    const across = (c) => (c.x - pos[0]) * Math.cos(yaw) + (c.z - pos[1]) * Math.sin(yaw);
    const following = j.traffic.cars.find((c) => along(c) < -18 && along(c) > -60 && Math.abs(across(c)) < 1);
    const oncoming = j.traffic.cars.find(
      (c) => along(c) > 20 && along(c) < 90 && across(c) < -2 && across(c) > -4,
    );
    assert.ok(following && oncoming);
    j.input.keys.add('KeyA');
    let braking = false,
      passed = false;
    for (let i = 0; i < 16 * 60; i++) {
      if (i === 140) j.input.keys.clear();
      j.advance();
      assert.deepEqual(j.traffic.parkedPlayer, parked);
      // Check actual collision geometry independently of the traffic predictor.
      assert.equal(contact(parked.p, parked.yaw, j.traffic), null);
      braking ||= following.braking;
      if (Math.abs(along(oncoming)) < 1) {
        assert.ok(oncoming.speed > 4);
        passed = true;
      }
    }
    assert.ok(Math.hypot(j.pos[0] - pos[0], j.pos[1] - pos[1]) > 6);
    assert.ok(braking && following.speed < 0.01 && along(following) < -4 && along(following) > -8);
    assert.ok(passed && along(oncoming) < -8, 'The opposite lane must remain open');

    j.input.keys.add('KeyD');
    for (let i = 0; i < 140; i++) j.advance();
    j.input.keys.clear();
    j.vehicle();
    j.advance();
    assert.equal(j.mode, 'drive');
    assert.deepEqual(j.pos, parked.p);
    assert.equal(j.parked, null);
    assert.equal(j.traffic.parkedPlayer, null);
  });
}

test('angled parking distinguishes a protruding bumper from a clear corner on a rotated street', () => {
  const c = { x: 21, z: -8, yaw: 0.63, length: 4.7, width: 1.9 };
  const pose = (side, along, turn) => ({
    p: [
      c.x + side * Math.cos(c.yaw) - along * Math.sin(c.yaw),
      c.z - side * Math.sin(c.yaw) - along * Math.cos(c.yaw),
    ],
    yaw: turn - c.yaw,
  });
  assert.ok(!parkedOverlap(c, pose(3, 0, 0)));
  assert.ok(parkedOverlap(c, pose(3, 0, Math.PI / 4)));
  assert.ok(!parkedOverlap(c, pose(3, 4.5, Math.PI / 4)));
  assert.ok(parkedOverlap(c, pose(-3, 0, -Math.PI / 4)));
});

test('the Chestnut Street sidewalk turns walkers around before the Willow Street junction', () => {
  const street = city.streets.find((s) => s.id === 's2329');
  const cross = city.streets.find((s) => s.id === 's16254');
  // Trace only Chestnut using the full Boston road index. The last few
  // metres of its pavement would otherwise continue into Willow Street.
  const paths = sidewalks({ ...city, nearStreets: () => [street] });
  paths.update(...street.path[0]);
  assert.ok(paths.routes.length > 0);
  const [[x, z], [u, v]] = cross.path;
  const dx = u - x,
    dz = v - z;
  let closest = Infinity;
  for (const path of paths.routes) {
    for (let d = 0; d < 72; d += 0.15) {
      const p = path.at(d / path.speed);
      const t = Math.max(0, Math.min(1, ((p.x - x) * dx + (p.z - z) * dz) / (dx * dx + dz * dz)));
      const gap = Math.hypot(p.x - x - dx * t, p.z - z - dz * t) - city.roadWidth(cross.name) / 2;
      closest = Math.min(closest, gap);
    }
  }
  assert.ok(closest > 0.5 && closest < 2, 'Walkers should approach the corner and stay off the asphalt');
});

test('Boston walking paths keep clear of cross streets and moving traffic at every map stop', () => {
  const traffic = city.traffic();
  let encounters = 0,
    walks = 0;
  for (const {
    pos: [x, z],
    name,
  } of city.stops) {
    const player = { x, z };
    traffic.advance(1 / 60, player);
    const paths = traffic.walkers.routes;
    assert.ok(paths.length > 0 && traffic.cars.length > 0, name);
    for (const path of paths) {
      walks++;
      // At most 36 metres per leg. Check a complete out-and-back pass,
      // including samples between the route builder's clearance probes.
      for (let d = 0; d < 72; d += 0.32) {
        const p = path.at(d / path.speed);
        assert.ok(city.clearOfRoad(p.x, p.z, 0.48), path.id);
        assert.ok(city.walkable([p.x, p.z]), path.id);
      }
    }
    for (let i = 0; i < 120; i++) {
      traffic.advance(0.1, player);
      for (const path of paths) {
        const p = path.at(traffic.time);
        if (Math.hypot(p.x - x, p.z - z) > 105) continue;
        assert.ok(!traffic.blocked(p.x, p.z, 0.25), path.id);
        if (traffic.blocked(p.x, p.z, 4)) encounters++;
      }
    }
  }
  assert.ok(walks > 250 && encounters > 100, 'Exercise busy sidewalks and actual passing vehicles');
});

test('the chase camera clears a following van without pulling in for an adjacent lane', async () => {
  const {
    module: { ChaseCamera },
  } = await runnerImport('./lib/v005/chase.ts');
  const van = { x: 3.45, z: 5.2, width: 1.97, length: 5.15, yaw: 0 };
  const camera = new ChaseCamera(() => false, [van]);
  assert.equal(camera.follow(0, 0, 0, false, 0.016).back, 6.8);
  van.x = 0;
  van.z = 7.2;
  const near = camera.follow(0, 0, 0, false, 0.016);
  assert.ok(near.back < van.z - van.length / 2);
  van.z = 20;
  const eased = camera.follow(0, 0, 0, false, 0.016);
  assert.ok(eased.back > near.back && eased.back < 6.8);
});

test('traffic recognizes a stopped car across a lane while the driver is still inside', () => {
  const traffic = city.traffic();
  const { pos, yaw } = city.stops.find((s) => s.name === 'Beacon Hill');
  const p = [pos[0] + 2.6 * Math.cos(yaw), pos[1] + 2.6 * Math.sin(yaw)];
  const heading = yaw + Math.PI / 2;
  traffic.drive(1 / 60, p, heading);
  const along = (c) => (c.x - pos[0]) * Math.sin(yaw) - (c.z - pos[1]) * Math.cos(yaw);
  const across = (c) => (c.x - pos[0]) * Math.cos(yaw) + (c.z - pos[1]) * Math.sin(yaw);
  const following = traffic.cars.find((c) => along(c) < -18 && along(c) > -60 && Math.abs(across(c)) < 1);
  assert.ok(following);
  for (let i = 0; i < 600; i++) {
    traffic.drive(1 / 60, p, heading);
    assert.ok(!parkedOverlap(following, { p, yaw: heading }));
    const queue = traffic.cars.filter((c) => Math.abs(across(c)) < 0.5 && Math.abs(along(c)) < 20);
    for (const other of queue) {
      if (other !== following)
        assert.ok(Math.abs(along(other) - along(following)) > (other.length + following.length) / 2);
    }
  }
  assert.ok(following.speed < 0.01 && along(following) < -3 && along(following) > -10);
  traffic.push(following, -5);
  const before = along(following);
  for (let i = 0; i < 30; i++) traffic.drive(1 / 60, p, heading);
  assert.ok(along(following) < before - 0.6 && traffic.longitudinalSpeed(following) >= 0);
});
