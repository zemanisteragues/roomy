import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Drivetrain, steerWheel },
} = await runnerImport('./lib/v007/dynamics.ts');
const {
  module: { Handling, contact },
} = await runnerImport('./lib/v005/handling.ts');
const {
  module: { BostonTraffic },
} = await runnerImport('./lib/v006/traffic.ts');
const terrain = { edges: () => [], props: () => [] };
const road = { v007: true, cars: [], terrain };

function runTurn(lock, dir = 1, counter = false) {
  const h = new Handling();
  let body = { pos: [0, 0], yaw: 0, speed: 16 },
    steer = 0;
  const frames = [];
  for (let n = 0; n < 240; n++) {
    const turn = n < 35 ? dir : counter && n < 50 ? -dir : 0;
    steer = steerWheel(steer, turn, body.speed, 'gt');
    body = h.advance(road, body.pos, body.yaw, body.speed, steer, 15, false, n < lock);
    frames.push({ ...body, slide: h.slide, spin: h.spin, slip: h.drivetrain.slip });
  }
  return frames;
}

test('rear lock breaks traction progressively, countersteer limits rotation and tires regain grip', () => {
  const normal = runTurn(0),
    skid = runTurn(30),
    opposite = runTurn(30, -1),
    corrected = runTurn(30, 1, true);
  assert.ok(Math.abs(skid[0].spin) < 0.08);
  assert.ok(skid[12].slip > 0.95);
  assert.ok(Math.abs(skid[34].slide) > Math.abs(normal[34].slide) + 2);
  assert.ok(skid[50].yaw > normal[50].yaw + 0.33);
  assert.ok(skid[50].speed > 7);
  assert.ok(corrected[90].yaw < skid[90].yaw);
  assert.ok(Math.abs(skid[210].slide) < 0.005 && skid[210].slip === 0);
  assert.ok(normal[50].speed > 15, 'steering alone should not force an automatic slowdown');
  assert.equal(skid[50].yaw, -opposite[50].yaw);
  assert.equal(skid[50].pos[0], -opposite[50].pos[0]);
  assert.equal(skid[50].pos[1], opposite[50].pos[1]);
});

test('steady throttle gives distinct power and inertia to the GT, sedan and SUV', () => {
  function drive(vehicle) {
    const drive = new Drivetrain();
    let speed = 0;
    for (let n = 0; n < 70; n++)
      speed = drive.step(vehicle, speed, 0, 0, 0, 15, false, false, 1, 0, false, false).speed;
    return {
      speed,
      spin: new Drivetrain().step(vehicle, 12, 0, 0, -0.16, 0, false, false, 1, 0, false, false).spin,
    };
  }
  const gt = drive('gt'),
    sedan = drive('sedan'),
    suv = drive('suv');
  assert.ok(gt.speed > sedan.speed && sedan.speed > suv.speed);
  assert.ok(gt.spin > sedan.spin && sedan.spin > suv.spin);
});

test('grades change coasting, rough ground and bad weather lengthen stops, brakes hold on hills', () => {
  function stop(grip, grade = 0, rough = false) {
    const drive = new Drivetrain();
    let distance = 0,
      speed = 16;
    for (let i = 0; i < 360; i++) {
      speed = drive.step('gt', speed, 0, 0, 0, 0, true, false, grip, grade, rough, false).speed;
      assert.ok(speed >= -1e-10);
      distance += speed / 60;
    }
    assert.ok(Math.abs(speed) < 1e-6);
    return distance;
  }
  function coast(grade) {
    return new Drivetrain().step('gt', 12, 0, 0, 0, 0, false, false, 1, grade, false, false).speed;
  }
  assert.ok(coast(-0.08) > coast(0) && coast(0) > coast(0.08));
  assert.ok(stop(1) > 10 && stop(1) < 14);
  assert.ok(stop(1, 0, true) > stop(1));
  assert.ok(stop(0.8) > stop(1) && stop(0.6) > stop(0.8));
  assert.ok(stop(1, -0.1) > stop(1, 0.1));
});

test('a brake application during a turn settles without a spin or residual movement', () => {
  const h = new Handling();
  let body = { pos: [0, 0], yaw: 0, speed: 16 },
    steer = 0;
  for (let n = 0; n < 210; n++) {
    steer = steerWheel(steer, n < 30 ? 1 : 0, body.speed, 'gt');
    body = h.advance(road, body.pos, body.yaw, body.speed, steer, 0, true);
  }
  assert.ok(body.yaw > 0.1 && body.yaw < 0.5);
  assert.equal(body.speed, 0);
  assert.equal(h.slide, 0);
  assert.equal(h.spin, 0);
});

test('an oblique corner strike turns the car away, a head-on wall strike rebounds straight back', () => {
  function collide(yaw) {
    const traffic = {
      ...road,
      terrain: {
        ...terrain,
        edges: () => [
          [
            [-20, 0],
            [20, 0],
          ],
        ],
      },
    };
    const h = new Handling();
    let body = { pos: [0, 4], yaw, speed: 15 };
    for (let n = 0; n < 15 && !h.impact; n++)
      body = h.advance(traffic, body.pos, body.yaw, body.speed, 0, 15, false);
    assert.equal(h.impact?.kind, 'solid');
    assert.equal(contact(body.pos, body.yaw, traffic), null);
    return { ...body, spin: h.spin };
  }
  const straight = collide(0),
    angled = collide(0.64);
  assert.ok(straight.speed < 0 && straight.spin === 0);
  assert.ok(angled.spin > 0 && angled.speed > straight.speed);
});

function testStreet() {
  const streets = [
    {
      id: 'north',
      name: 'Interstate',
      path: [
        [0, 0],
        [0, -120],
      ],
      direction: 'FT',
    },
  ];
  const city = {
    v007: true,
    streets,
    trees: [],
    bridges: [],
    terrain,
    roadWidth: () => 9,
    nearStreets: () => streets,
    onLand: () => true,
    obstructed: () => false,
  };
  const traffic = new BostonTraffic(city);
  traffic.drive(1 / 60, [0, 0], 0);
  const other = traffic.cars[0];
  other.speed = 0;
  const h = new Handling();
  const pos = [other.x - 2.25 - other.width / 2 - 0.13, other.z - 1.42];
  const body = h.advance(traffic, pos, Math.PI / 2, 14, 0, 15, false);
  assert.equal(h.impact?.kind, 'traffic');
  assert.ok(body.speed > 2);
  assert.ok(other.displacement.speed > 1 && other.displacement.spin > 0.1);
  return { city, traffic, other, body };
}

test('side impact moves and rotates a traffic car, then its lane controller recovers', () => {
  const { traffic, other } = testStreet();
  const x = other.x;
  for (let n = 0; n < 15; n++) traffic.drive(1 / 60, [0, 0], 0);
  assert.ok(other.x > x + 0.35 && other.yaw < -0.1);
  for (let n = 0; n < 320; n++) traffic.drive(1 / 60, [0, 0], 0);
  assert.ok(!other.displacement && other.speed > 1);
  assert.ok(Math.abs(other.x - x) < 0.001 && other.yaw === 0);
});

test('a displaced driver cannot get pushed through a wall', () => {
  const { city, traffic, other } = testStreet();
  const x = other.x;
  city.obstructed = () => true;
  for (let n = 0; n < 90; n++) traffic.drive(1 / 60, [0, 0], 0);
  assert.equal(other.x, x);
  assert.equal(other.yaw, 0);
});

test('reset clears yaw, axle slip, handbrake and weight transfer', () => {
  const h = new Handling();
  for (let n = 0; n < 25; n++) h.advance(road, [0, 0], 0, 16, -0.15, 15, false, true);
  assert.ok(h.drivetrain.handbrake && h.drivetrain.slip > 0.5);
  h.reset();
  assert.deepEqual(h, new Handling());
});

test('a cinematic orbit holds a clear view beside a post and resumes once clear', async () => {
  const {
    module: { ChaseCamera },
  } = await runnerImport('./lib/v005/chase.ts');
  let post = true;
  const camera = new ChaseCamera((x, z, r) => post && Math.hypot(x + 0.68, z - 3.8) < r + 0.12);
  const frame = (angle) => camera.follow(0, 0, angle, false, 1 / 60, 9.55, true);
  frame(0);
  let held;
  for (let n = 0; n < 60; n++) held = frame(0.17);
  assert.ok(held.back > 9 && held.yaw < 0.08);
  post = false;
  for (let n = 0; n < 60; n++) held = frame(0.17);
  assert.ok(Math.abs(held.yaw - 0.17) < 0.01);
});

test('a sliding car keeps a nearby cinematic sightline around a tree after its old angle becomes blocked', async () => {
  const {
    module: { ChaseCamera },
  } = await runnerImport('./lib/v005/chase.ts');
  const camera = new ChaseCamera((x, z, r) => Math.hypot(x + 0.69, z - 3) < r + 0.22);
  for (let i = 0; i <= 35; i++) {
    const view = camera.follow(-0.02 * i, 0, 0, false, 1 / 60, 9.55, true);
    assert.ok(view.back > 8);
    assert.ok(Math.abs(view.yaw) < 0.4);
  }
});
