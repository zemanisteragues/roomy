import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { BostonDrive, steering },
} = await runnerImport('./lib/v008/drive.ts');
const {
  module: { RoadSupport },
} = await runnerImport('./lib/v008/support.ts');
const {
  module: { Handling },
} = await runnerImport('./lib/v005/handling.ts');

const level = () => 0;
const asphalt = () => false;
const scene = { v007: true, v008: true, cars: [], terrain: { edges: () => [], props: () => [] } };
function track({
  speed = 0,
  turn = 0,
  lock = 0,
  correction = 0,
  brake = false,
  target = 15,
  ground = level,
  soft = asphalt,
  steps = 210,
} = {}) {
  const road = new RoadSupport(ground, soft);
  const drive = new BostonDrive(road);
  const h = new Handling(drive);
  let b = { pos: [0, 0], yaw: 0, speed },
    steer = 0;
  const frames = [];
  road.sample(b.pos, b.yaw, Math.abs(speed));
  for (let i = 0; i < steps; i++) {
    const input =
      i < Math.abs(turn) ? Math.sign(turn) : i < Math.abs(turn) + correction ? -Math.sign(turn) : 0;
    steer = steering(steer, input, b.speed, 'gt');
    b = h.advance(scene, b.pos, b.yaw, b.speed, steer, target, brake, i < lock, road.grade);
    road.sample(b.pos, b.yaw, Math.hypot(b.speed, h.slide));
    frames.push({
      ...b,
      slide: h.slide,
      spin: h.spin,
      slip: drive.slip,
      loads: [...drive.loads],
      air: road.clearance,
      landing: road.landingSpeed,
    });
  }
  return frames;
}

test('weight transfers rearward on throttle, forward on braking and outward when turning', () => {
  const launch = track()[28].loads;
  const braking = track({ speed: 16, brake: true })[22].loads;
  assert.ok(launch[0] < 0.89 && launch[2] > 1.11);
  assert.ok(braking[0] > 1.2 && braking[2] < 0.8);
  const right = track({ speed: 14, turn: 35 })[30].loads;
  const left = track({ speed: 14, turn: -35 })[30].loads;
  assert.ok(right[0] > right[1] && right[2] > right[3]);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(right[i] - left[i ^ 1]) < 1e-6);
});

test('split surface braking pulls toward pavement and a dry stop beats a soft shoulder', () => {
  const stop = (soft) => track({ speed: 16, brake: true, soft }).at(-1);
  const dry = stop(asphalt),
    mixed = stop((x) => x > 0),
    grass = stop(() => true);
  assert.ok(-dry.pos[1] > 12 && -dry.pos[1] < 15);
  assert.ok(dry.pos[1] > mixed.pos[1] && mixed.pos[1] > grass.pos[1]);
  assert.ok(mixed.yaw < -0.04 && mixed.pos[0] < -0.1);
  for (const f of [dry, mixed, grass]) assert.ok(!f.speed && !f.spin && !f.slide);
});

test('release and countersteer catch a power slide without zeroing speed', () => {
  const go = (lock, correction = 0) => track({ speed: 16, turn: 30, lock, correction });
  const regular = go(0),
    drift = go(30),
    corrected = go(30, 15);
  assert.ok(drift[25].slip > 0.95 && drift[45].speed > 8);
  assert.ok(Math.abs(drift[45].slide) > Math.abs(regular[45].slide) + 2);
  assert.ok(drift.at(-1).yaw > corrected.at(-1).yaw + 0.18);
  for (const f of [drift.at(-1), corrected.at(-1)]) {
    assert.ok(Math.abs(f.slide) < 0.01 && f.slip === 0 && f.speed > 10);
  }
});

test('all vehicles pull away on a steep grade, coast, brake to rest and reverse', () => {
  function run(vehicle, grade = 0, grip = 1) {
    const d = new BostonDrive(new RoadSupport(level, asphalt));
    let speed = 0;
    const step = (target, brake = false) =>
      (speed = d.step(vehicle, speed, 0, 0, 0, target, brake, false, grip, grade, false, false).speed);
    for (let i = 0; i < 126; i++) assert.ok(step(15) >= 0);
    const launch = speed;
    for (let i = 0; i < 500; i++) step(15);
    const top = speed;
    assert.ok(step(0) < top && speed > top - 1);
    let distance = 0;
    for (let i = 0; i < 440; i++) {
      assert.ok(step(0, true) >= 0);
      distance += speed / 60;
    }
    assert.equal(speed, 0);
    for (let i = 0; i < 125; i++) step(-4);
    assert.ok(speed < -1);
    return { launch, top, distance };
  }
  const cars = ['gt', 'sedan', 'suv'];
  const [gt, sedan, suv] = cars.map((car) => run(car));
  assert.ok(gt.launch > sedan.launch && sedan.launch > suv.launch);
  assert.ok(gt.top > sedan.top && sedan.top > suv.top && suv.top > 22);
  for (const car of cars) assert.ok(run(car, 0.34).launch > 1);
  assert.ok(run('gt', 0, 0.6).distance > gt.distance);
});

test('a car clears a crest under gravity, loses all drive in flight and settles after landing', () => {
  const hill = (_x, z) => Math.min(0, -(z + 16) * 0.21);
  const frames = track({ speed: 18, ground: hill, target: 0, steps: 170 });
  const launch = frames.findIndex((f) => f.air > 0);
  const peak = Math.max(...frames.map((f) => f.air));
  const landing = frames.findIndex((f) => f.landing > 0);
  assert.ok(launch > 5 && landing > launch + 10 && peak > 0.2);
  assert.ok(frames[landing].landing > 2);
  assert.equal(frames.at(-1).air, 0);
  const first = frames[launch];
  for (const f of frames.slice(launch + 1, landing)) {
    assert.ok(f.loads.every((n) => n === 0));
    assert.equal(f.speed, first.speed);
  }
  const ramp = track({ speed: 14, ground: (_x, z) => -0.06 * z, target: 15, steps: 220 });
  assert.ok(ramp.every((f) => !f.air && !f.landing));
});

test('steering and brakes cannot generate grip in midair and reset clears vertical state', () => {
  const road = new RoadSupport(level, asphalt),
    drive = new BostonDrive(road);
  road.clearance = 0.3;
  const step = drive.step('gt', 16, 2, 0.6, 0.5, 15, true, true, 1, 0, false, false);
  assert.deepEqual(step, { speed: 16, slide: 2, spin: 0.6 });
  assert.deepEqual(drive.loads, [0, 0, 0, 0]);
  drive.reset();
  assert.deepEqual(drive.loads, [1, 1, 1, 1]);
  assert.ok(!drive.handbrake && !road.airborne && !road.landingSpeed);
});

test('a raised sidewalk compresses individual tires without turning the curb into a ramp', () => {
  const road = new RoadSupport((x, z) => (z < 0 && z > -2.15 && x < 0.9 ? 0.112 : 0), asphalt, level);
  let load = 0,
    twist = 0;
  for (let i = -30; i < 45; i++) {
    road.sample([i * 0.064, -i * 0.31], 0.16, 19);
    assert.equal(road.clearance, 0);
    assert.equal(road.landingSpeed, 0);
    load = Math.max(load, road.normal);
    twist = Math.max(twist, Math.abs(road.twist));
  }
  assert.ok(load > 1 && twist > 0.02);
});
