import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, MeshBasicMaterial } from 'three';
import { runnerImport } from 'vite';

const {
  module: {
    views,
    garage,
    changeGarage,
    defaultGarage,
    driveCameraKey,
    parseGarage,
    subscribeGarage,
    traction,
    transmission,
  },
} = await runnerImport('./lib/v007/vehicle.ts');
const {
  module: { grandTourer },
} = await runnerImport('./components/v006/vehicle/body.ts');
const {
  module: { damage, hinge },
} = await runnerImport('./components/v007/coachwork.ts');
const {
  module: { halfWidth, halfLength },
} = await runnerImport('./lib/v005/traffic.ts');
const {
  module: { ChaseCamera },
} = await runnerImport('./lib/v005/chase.ts');
const {
  module: { Handling, contact },
} = await runnerImport('./lib/v005/handling.ts');

test('garage restores valid options and ignores stale or corrupt settings', () => {
  assert.deepEqual(parseGarage('!'), defaultGarage());
  assert.deepEqual(
    parseGarage('{"vehicle":"__proto__","paint":"constructor","view":"bad","mirrors":0}'),
    defaultGarage(),
  );
  const build = { vehicle: 'suv', paint: 'Spruce', view: 'Hood', mirrors: false };
  assert.deepEqual(parseGarage(JSON.stringify(build)), build);
  let updates = 0;
  const remove = subscribeGarage(() => updates++);
  changeGarage(build);
  assert.deepEqual(garage(), build);
  remove();
  changeGarage(defaultGarage());
  assert.equal(updates, 1);
});

test('keyboard shortcuts select and cycle each of the five driving cameras', () => {
  for (const [i, view] of views.entries()) {
    assert.equal(driveCameraKey('Digit' + (i + 1)), true);
    assert.equal(garage().view, view);
    assert.equal(driveCameraKey('KeyC'), true);
    assert.equal(garage().view, views[(i + 1) % views.length]);
  }
  assert.equal(driveCameraKey('Digit6'), false);
  assert.equal(garage().view, 'Chase');
});

test('the tachometer and engine share gears with a fall in RPM between shifts', () => {
  for (const id of ['gt', 'sedan', 'suv']) {
    assert.equal(transmission(-2, id).gear, -1);
    assert.equal(transmission(0, id).gear, 0);
    const first = transmission(4.8, id),
      second = transmission(5.9, id);
    assert.equal(first.gear, 1);
    assert.equal(second.gear, 2);
    assert.ok(first.rpm > second.rpm);
    assert.equal(transmission(17, id).gear, 4);
    assert.ok(traction(id, 0, 0) > traction(id, 1, 0));
    assert.ok(traction(id, 1, 0) > traction(id, 0.35, 1));
  }
  assert.ok(traction('suv', 0.35, 1) > traction('gt', 0.35, 1));
});

test('garage models have distinct roofs and retain the collision and wheel footprint', () => {
  let height = 0;
  for (const id of ['gt', 'sedan', 'suv']) {
    const { shell, axle, track } = grandTourer(id);
    shell.computeBoundingBox();
    const { min, max } = shell.boundingBox;
    assert.ok(min.x >= -halfWidth && max.x <= halfWidth && min.z >= -halfLength && max.z <= halfLength);
    assert.equal(axle, 1.38);
    assert.equal(track, 0.81);
    assert.ok(max.y > height + 0.06);
    height = max.y;
    const material = new MeshBasicMaterial();
    const door = hinge(shell, material);
    assert.ok(door.pin.children[0].geometry.index.count > 200);
    assert.equal(
      door.pin.children[0].geometry.index.count + shell.index.count,
      shell.attributes.position.count,
    );
    for (let i = 0; i < 29; i++) door.update(true, 1 / 60, 0);
    assert.ok(door.pin.rotation.y < -0.7);
    for (let i = 0; i < 32; i++) door.update(true, 1 / 60, 0);
    assert.ok(Math.abs(door.pin.rotation.y) < 0.001);
    for (let i = 0; i < 28; i++) door.update(false, 1 / 60, 0);
    assert.ok(door.pin.rotation.y < -0.7);
    door.dispose();
    material.dispose();
    shell.dispose();
  }
});

test('hard impacts leave local, bounded deformation without moving the opposite bumper', () => {
  const { shell } = grandTourer('gt');
  const dent = damage(shell);
  const position = shell.attributes.position;
  const original = position.array.slice();
  const pose = new Matrix4().makeRotationY(Math.PI / 2).setPosition(23, 6, -30);
  const impact = { id: 11, time: 0, x: 25.1, z: -30, nx: -1, nz: 0, speed: 2 };
  dent(impact, pose);
  assert.deepEqual(position.array, original);
  impact.speed = 13;
  dent(impact, pose);
  const first = position.array.slice();
  dent(impact, pose);
  assert.deepEqual(position.array, first);
  let affected = 0;
  for (let i = 12; i < 30; i++) dent({ ...impact, id: i }, pose);
  for (let i = 0; i < position.count; i++) {
    const z = position.getZ(i),
      was = original[3 * i + 2];
    if (was < 0) assert.equal(z, was);
    if (was - z > 0.02) affected++;
    assert.ok(Math.abs(z - was) < 0.221);
  }
  assert.ok(affected > 50);
  shell.dispose();
});

function emptyRoad() {
  return { v007: true, cars: [], terrain: { edges: () => [], props: () => [] } };
}

test('upper level traffic does not obstruct the lower player or chase camera', () => {
  const traffic = emptyRoad();
  const bus = { x: 0, z: 4, yaw: 0, width: 2.46, length: 8.8, speed: 0, progress: 0 };
  traffic.cars.push(bus);
  const separate = (c) => c === bus;
  assert.ok(contact([0, 0], 0, traffic));
  traffic.separate = separate;
  assert.equal(contact([0, 0], 0, traffic), null);
  const cam = new ChaseCamera(() => false, traffic.cars, separate);
  assert.equal(cam.follow(0, 0, 0, false, 0.016).back, 6.8);
  cam.reset();
  assert.equal(cam.follow(0, 0, 0, false, 0.016, 5.22).back, 5.22);
  bus.z = 6.33;
  traffic.separate = () => false;
  assert.ok(contact([0, 0], 0, traffic));
});

test('enhanced acceleration is scoped to v007 and keeps pedestrian clearance', () => {
  for (const v007 of [false, true]) {
    const handling = new Handling(),
      traffic = { ...emptyRoad(), v007 };
    let speed = 0;
    for (let i = 0; i < 360; i++) speed = handling.advance(traffic, [0, 0], 0, speed, 0, 15, false).speed;
    assert.equal(speed, v007 ? 18 : 15);
    traffic.pedestrians = { nearby: [{}], speedLimit: () => 0, blocksCar: () => false };
    const next = handling.advance(traffic, [0, 0], 0, speed, 0, 15, false);
    assert.equal(next.speed, 0);
    assert.equal(handling.yielding, true);
  }
});

const {
  module: { nearbyBench, currentSeat, sit, stand, updateBench },
} = await runnerImport('./lib/v007/bench.ts');
test('seating reserves an available bench, returns to clear ground, and releases on travel or movement', () => {
  const occupied = { kind: 'bench', yaw: 0, x: 0, z: 0 };
  const open = { kind: 'bench', yaw: 0.4, x: 0.5, z: 0 };
  const j = {
    mode: 'walk',
    pos: [0, 1.6],
    path: [],
    speed: 2,
    input: { keys: new Set(), stick: [0, 0] },
    clear() {},
    cancel() {},
    landing: (point) => point,
    campus: { ground: () => 0, v007: true, trees: [occupied, open], visible: () => true },
  };
  assert.equal(nearbyBench(j), open);
  sit(j);
  assert.equal(currentSeat(j), open);
  assert.deepEqual(j.pos, [0.5, 0]);
  assert.equal(j.speed, 0);
  j.input.keys.add('KeyW');
  updateBench(j);
  assert.equal(currentSeat(j), undefined);
  assert.deepEqual(j.pos, [0, 1.6]);
  j.input.keys.clear();
  sit(j);
  j.pos = [-2000, -2400];
  stand(j);
  assert.deepEqual(j.pos, [-2000, -2400]);
  assert.equal(currentSeat(j), undefined);
  j.pos = [0, 1.6];
  j.campus.v007 = false;
  assert.equal(nearbyBench(j), undefined);
});
