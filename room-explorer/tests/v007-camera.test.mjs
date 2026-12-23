import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

const {
  module: { WalkingCamera, lookDown, lookUp },
} = await runnerImport('./lib/v007/walkCamera.ts');

function setup() {
  const rig = new WalkingCamera();
  const j = {
    mode: 'walk',
    pos: [0, 0],
    speed: 0,
    yaw: 0,
    pitch: 0,
    ground: () => 0,
    thirdPerson: true,
    walkZoom: 1,
    walkShoulder: 1,
    campus: { obstructed: () => false },
    traffic: { cars: [] },
  };
  const tick = (dt = 1 / 60, reduced = false, portrait = false) => rig.update(j, portrait, dt, reduced);
  return { j, tick };
}

test('turns use the short arc across north and keep the walker in frame at steep angles', () => {
  const { j, tick } = setup();
  j.yaw = Math.PI - 0.01;
  tick();
  j.yaw = -Math.PI + 0.01;
  const turn = tick();
  assert.ok(turn.yaw < j.yaw && turn.yaw > j.yaw - 0.02);
  j.pitch = lookDown;
  const down = tick();
  assert.ok(down.y > 5 && Math.abs(down.z) < 1.1 && down.opacity === 1);
  j.pitch = lookUp;
  const up = tick();
  assert.ok(up.pitch > 1 && up.y >= 0.59);
  j.thirdPerson = false;
  const head = tick(0.016, true);
  assert.equal(head.pitch, lookUp);
  assert.equal(head.opacity, 0);
});

test('the camera retracts before a wall, fades the body and eases back out', () => {
  const { j, tick } = setup();
  const open = tick();
  let wall = 2.4;
  j.campus.obstructed = (_, z, r) => z + r >= wall;
  const blocked = tick();
  assert.ok(blocked.z <= wall - 0.23);
  for (let n = 0; n < 25; n++) tick();
  assert.ok(tick().z < blocked.z);
  wall = 0.7;
  const tight = tick();
  assert.ok(tight.z < 0.5);
  assert.equal(tight.opacity, 0);
  wall = Infinity;
  const clear = tick();
  assert.ok(clear.z > tight.z && clear.z < open.z - 1);
  for (let n = 0; n < 90; n++) tick();
  assert.deepEqual(tick(), open);
});

test('a parked car blocks the view only across its footprint, traffic on a different deck stays clear', () => {
  const { j, tick } = setup();
  j.parked = { p: [0, 3], yaw: 0 };
  const rear = tick();
  assert.ok(rear.z <= 0.55 && rear.opacity === 0);
  j.parked.yaw = Math.PI / 2;
  const side = tick(0.016, true);
  assert.ok(side.z > 1.7 && side.z < 1.75);
  j.parked = null;
  j.traffic.cars = [{ x: 0, z: 3, yaw: 0, width: 2, length: 4 }];
  assert.ok(tick().z < 0.9);
  j.traffic.separate = () => true;
  assert.ok(tick(0.016, true).z > 3.9);
});

test('curbs are damped, fast travel and room switches never fly through the old space', () => {
  const { j, tick } = setup();
  j.thirdPerson = false;
  const start = tick();
  j.ground = () => 0.2;
  const curb = tick();
  assert.ok(curb.y > start.y && curb.y < start.y + 0.1);
  assert.deepEqual(tick(0), curb);
  j.pos = [70, 100];
  const jumped = tick();
  assert.equal(jumped.x, 70);
  assert.equal(jumped.y, 1.61 + 0.2);
  j.mode = 'room';
  j.home = { id: 'suite' };
  j.roomIndex = 0;
  j.nav = { pose: { x: 1, z: 0, yaw: 0, pitch: 0, speed: 0 } };
  assert.equal(tick().x, 1);
  j.nav.pose.x = 1.2;
  const step = tick();
  assert.ok(step.x > 1 && step.x < 1.2);
  j.roomIndex = 1;
  assert.equal(tick().x, 1.2);
});

test('reduced motion disables sprint FOV changes and zoom transitions on phone and desktop', () => {
  for (const portrait of [false, true]) {
    const { j, tick } = setup();
    const start = tick(0.016, false, portrait);
    j.speed = 7;
    const sprint = tick(0.1, false, portrait);
    assert.ok(sprint.fov > start.fov);
    j.walkZoom = 1.5;
    const reduced = tick(0.016, true, portrait);
    assert.equal(reduced.fov, start.fov);
    assert.ok(Math.abs(reduced.z / start.z - 1.5) < 0.001);
  }
});
