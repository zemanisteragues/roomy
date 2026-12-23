import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';
const {
  module: { BostonDrive },
} = await runnerImport('./lib/v008/drive.ts');
const {
  module: { RoadSupport },
} = await runnerImport('./lib/v008/support.ts');

const {
  module: { vehicleCollision, recoverLane },
} = await runnerImport('./lib/v008/collision.ts');
const {
  module: { trafficMass },
} = await runnerImport('./lib/v007/trafficImpact.ts');
const {
  module: { chassis },
} = await runnerImport('./lib/v007/dynamics.ts');
const {
  module: { Handling, contact },
} = await runnerImport('./lib/v005/handling.ts');
const {
  module: { BostonTraffic },
} = await runnerImport('./lib/v006/traffic.ts');

const dt = 1 / 60;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' ≠ ' + b);

test('a glancing blow exchanges normal and friction impulses without creating momentum or energy', () => {
  const c = { x: 0, z: 0, yaw: 0, length: 4.65, width: 1.85, speed: 4 };
  const a = chassis.gt.mass,
    b = trafficMass(c);
  const inertiaA = a * chassis.gt.inertia;
  const inertiaB = (b * (c.width ** 2 + c.length ** 2)) / 12;
  const hit = { x: -1, z: -0.55, nx: -1, nz: 0 };
  const pos = [-3.25, -0.28];
  const initial = { x: 11, z: -1, spin: 0.26 };
  const kick = vehicleCollision(c, chassis.gt, hit, pos, initial.x, initial.z, initial.spin);
  assert.ok(kick.normal > 0 && Math.abs(kick.tangent) > 0.05);
  assert.ok(Math.abs(kick.tangent) <= kick.normal * 0.24);
  const vx = initial.x - kick.normal,
    vz = initial.z - kick.tangent;
  const omega = initial.spin + kick.rotation;
  const ox = c.displacement.speed,
    oz = -c.speed - kick.forward;
  const spin = c.displacement.spin;
  near(a * vx + b * ox, a * initial.x);
  near(a * vz + b * oz, a * initial.z - b * c.speed);
  near(
    a * (pos[0] * vz - pos[1] * vx) + omega * inertiaA + spin * inertiaB,
    a * (pos[0] * initial.z - pos[1] * initial.x) + initial.spin * inertiaA,
  );
  const after =
    a * (vx ** 2 + vz ** 2) + b * (ox ** 2 + oz ** 2) + omega ** 2 * inertiaA + spin ** 2 * inertiaB;
  const before = a * (initial.x ** 2 + initial.z ** 2) + b * c.speed ** 2 + initial.spin ** 2 * inertiaA;
  assert.ok(after < before);
});

test('a bus absorbs less velocity than a taxi, and separating bumpers receive no second kick', () => {
  const kick = (service, speed) => {
    const c = {
      x: 0,
      z: 0,
      yaw: 0,
      length: service ? 8.8 : 4.65,
      width: service ? 2.4 : 1.85,
      speed: 0,
      service,
    };
    const z = c.length / 2;
    const result = vehicleCollision(c, chassis.gt, { x: 0, z, nx: 0, nz: 1 }, [0, z + 2.25], 0, -speed, 0);
    assert.equal(result.rotation, 0);
    return result;
  };
  const bus = kick('bus', 15),
    taxi = kick(undefined, 15);
  assert.ok(bus.forward < taxi.forward * 0.4 && taxi.forward > 6);
  assert.equal(kick(undefined, -1).normal, 0);
});

test('road grip changes skid distance and both elevated and surface skids settle', () => {
  function run(grip, bridge = false) {
    let d = { speed: 5, spin: 2.1, offset: 0, turn: 0, skid: 0.43 },
      max = 0;
    for (let i = 0; i < 540 && d; i++) {
      max = Math.max(max, d.offset);
      d = recoverLane(d, dt, bridge, grip);
    }
    assert.equal(d, undefined);
    return max;
  }
  assert.ok(run(0.64) > run(1));
  assert.ok(run(0.64, true) <= 0.72);
});

function street() {
  const streets = [
    {
      id: 'north',
      name: 'Interstate',
      path: [
        [0, 0],
        [0, -220],
      ],
      direction: 'FT',
    },
  ];
  const city = {
    v008: true,
    v007: true,
    streets,
    trees: [],
    bridges: [],
    terrain: { edges: () => [], props: () => [] },
    roadWidth: () => 9,
    nearStreets: () => streets,
    onLand: () => true,
    obstructed: () => false,
  };
  const traffic = new BostonTraffic(city);
  traffic.drive(dt, [0, 0], 0);
  const other = traffic.cars[0];
  other.speed = 0;
  return {
    traffic,
    other,
    h: new Handling(
      new BostonDrive(
        new RoadSupport(
          () => 0,
          () => false,
        ),
      ),
    ),
    city,
  };
}

test('an off-centre side hit turns both cars then traffic can return to its lane', () => {
  const { traffic, other, h } = street();
  const x = other.x;
  const pos = [x - 2.25 - other.width / 2 - 0.13, other.z - 1.35];
  const body = h.advance(traffic, pos, Math.PI / 2, 17, 0, 15, false);
  assert.equal(h.impact?.kind, 'traffic');
  assert.ok(h.spin < -0.3 && other.displacement.spin > 1);
  assert.ok(body.speed > 6 && Math.abs(h.slide) > 0.25);
  assert.equal(contact(body.pos, body.yaw, traffic), null);
  for (let i = 0; i < 18; i++) traffic.drive(dt, [0, 0], 0);
  assert.ok(other.x > x + 1 && other.yaw < -0.4);
  for (let i = 0; i < 480; i++) traffic.drive(dt, [0, 0], 0);
  near(other.x, x);
  assert.ok(!other.displacement && other.speed > 1);
});

test('a driven bumper hit moves both cars with no overlap or immediate stop', () => {
  const { traffic, other, h } = street();
  const z = other.z;
  let body = { pos: [other.x, z + 2.25 + other.length / 2 + 0.12], yaw: 0, speed: 17 };
  for (let i = 0; i < 90; i++) {
    body = h.advance(traffic, body.pos, body.yaw, body.speed, 0, 15, false);
    if (!i) assert.equal(h.impact?.kind, 'traffic');
    assert.ok(body.speed > 5);
    assert.equal(contact(body.pos, body.yaw, traffic), null);
    traffic.drive(dt, body.pos, body.yaw);
  }
  assert.ok(other.z < z - 10);
});

test('a skid cannot throw a traffic car through a wall', () => {
  const { traffic, other, h, city } = street();
  const x = other.x;
  h.advance(traffic, [x - 2.25 - other.width / 2 - 0.13, other.z - 1.35], Math.PI / 2, 17, 0, 15, false);
  city.obstructed = (px) => px > x + 0.8;
  for (let i = 0; i < 90; i++) {
    traffic.drive(dt, [0, 0], 0);
    assert.ok(other.x <= x + 0.8);
  }
});

test('opposing drivers regain clearance on an open street under sustained throttle', () => {
  for (const speed of [15, 24, 30]) {
    const { traffic, other, h } = street();
    other.speed = 10;
    let body = { pos: [other.x, other.z - 2.25 - other.length / 2 - 0.12], yaw: Math.PI, speed };
    for (let i = 0; i < 300; i++) {
      body = h.advance(traffic, body.pos, body.yaw, body.speed, 0, 15, false);
      assert.equal(contact(body.pos, body.yaw, traffic), null);
      traffic.drive(dt, body.pos, body.yaw);
    }
    assert.ok(body.speed > 8 && Math.hypot(body.pos[0] - other.x, body.pos[1] - other.z) > 8);
  }
});
