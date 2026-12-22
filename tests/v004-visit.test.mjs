import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Visit },
} = await runnerImport('./lib/v004/visit.ts');

function checkPath(floor, returning, distance) {
  const visit = new Visit(floor, returning, distance);
  const stages = new Set([visit.stage]),
    floors = new Set([visit.floor]);
  const { ride, camera } = visit;
  const direct = floor === 1;
  assert.equal(visit.height, (33 * (floor - 1)) / 10);
  assert.equal(ride.height, returning ? visit.height : 0);
  assert.equal(ride.lift, 0);
  assert.equal(ride.entry, direct && returning ? 1 : 0);
  assert.equal(ride.unit, !direct && returning ? 1 : 0);
  assert.equal(camera.yaw, direct && returning ? Math.PI : 0);
  assert.equal(visit.elapsed, 0);
  assert.ok(direct ? visit.duration < 3 : visit.duration >= 10 && visit.duration < 15);
  if (returning) assert.ok(Math.abs(visit.roomDepth - 0.48) < 1e-10);
  else assert.equal(visit.streetDepth, distance);

  let streetCrossings = 0,
    liftCrossings = 0,
    unitCrossings = 0;
  for (let frame = 0; frame < 15 * 60 && !visit.done; frame++) {
    const { y, z, yaw } = camera;
    const { streetDepth, roomDepth } = visit;
    const { height, entry, lift, unit } = ride;
    visit.advance(1 / 60);
    stages.add(visit.stage);
    floors.add(visit.floor);
    assert.ok(Math.abs(camera.y - y - (ride.height - height)) < 1e-10, 'eye and cab disagree');
    assert.ok(camera.yaw - yaw >= 0 && camera.yaw - yaw < 0.044, 'sudden camera turn');
    assert.ok(Math.abs(camera.z - z) < 0.05, 'horizontal position jumped');
    assert.ok(Math.abs(ride.entry - entry) < 0.035);
    assert.ok(Math.abs(ride.unit - unit) < 0.035);
    assert.ok(Math.abs(ride.lift - lift) < 0.036);
    if (height !== ride.height) {
      assert.equal(visit.stage, 'Elevator');
      assert.equal(ride.lift, 0);
      assert.equal(camera.z, z);
      assert.equal(returning, ride.height < height);
    }
    if (ride.height !== 0) {
      assert.equal(ride.entry, 0);
      assert.equal(visit.streetDepth, -100);
    }
    if (ride.height !== visit.height) {
      assert.equal(ride.unit, 0);
      assert.equal(visit.roomDepth, -100);
    }
    if (streetDepth < 0 !== visit.streetDepth < 0) streetCrossings++;
    if (roomDepth < 0 !== visit.roomDepth < 0) unitCrossings++;
    if (z < -10 !== camera.z < -10) liftCrossings++;
    if (Math.abs(visit.streetDepth) < 0.28) assert.equal(ride.entry, 1, 'closed street door');
    if (Math.abs(camera.z + 10) < 0.28) assert.equal(ride.lift, 1, 'closed elevator door');
    if (direct) {
      assert.equal(ride.lift, 0);
      assert.equal(ride.unit, 0);
      assert.equal(visit.roomDepth, -visit.streetDepth);
    } else if (Math.abs(visit.roomDepth) < 0.28) {
      assert.equal(ride.unit, 1, 'closed apartment door');
    }
  }
  assert.ok(visit.done);
  const order = direct ? ['Entrance'] : ['Entrance', 'Lobby', 'Elevator', 'Hall'];
  assert.deepEqual([...stages], returning ? order.reverse() : order);
  assert.deepEqual(
    [...floors],
    Array.from({ length: floor }, (_, i) => (returning ? floor - i : i + 1)),
  );
  assert.equal(streetCrossings, 1);
  assert.equal(liftCrossings, direct ? 0 : 2);
  assert.equal(unitCrossings, 1);
  assert.equal(ride.lift, 0);
  assert.equal(ride.entry, direct && !returning ? 1 : 0);
  assert.equal(ride.unit, direct || returning ? 0 : 1);
  assert.equal(ride.height, returning ? 0 : visit.height);
  assert.equal(camera.yaw, direct && !returning ? 0 : Math.PI);
  assert.ok(Math.abs(camera.pitch) < 1e-10);
  if (returning) assert.equal(visit.streetDepth, distance);
  else assert.ok(Math.abs(visit.roomDepth - 0.48) < 1e-10);
}

for (const returning of [false, true]) {
  test('v004 ' + (returning ? 'leaves' : 'enters') + ' a ground-level home without the lift', () => {
    for (const distance of [0.32, 2.05, 3.6]) checkPath(1, returning, distance);
  });
  test(
    'v004 ' + (returning ? 'descends to the lobby' : 'ascends to the selected hall') + ' without camera slip',
    () => {
      for (const floor of [2, 7, 14, 40]) {
        for (const distance of [0.32, 2.05, 3.6]) checkPath(floor, returning, distance);
      }
    },
  );
}

test('v004 street doors open before the visitor steps forward', () => {
  for (const floor of [1, 7]) {
    const v = new Visit(floor, false);
    v.advance(0.4);
    assert.equal(v.streetDepth, 2.05);
    assert.equal(v.ride.entry, 0.5);
    v.advance(0.4);
    assert.equal(v.streetDepth, 2.05);
    assert.equal(v.ride.entry, 1);
    v.advance(0.84);
    assert.ok(v.streetDepth > 0);
    v.advance(0.06);
    assert.ok(v.streetDepth < 0);
  }
});

test('v004 elevator follows elapsed time across pauses and variable frame rates', () => {
  const single = new Visit(17, false),
    split = new Visit(17, false);
  single.advance(6.25);
  for (let i = 0; i < 100; i++) split.advance(1 / 16);
  split.advance(0);
  assert.deepEqual(single, split);
  single.advance(100);
  split.advance(split.duration - 6.25);
  assert.equal(single.done, true);
  assert.deepEqual(single, split);
  for (const floor of [0, 2.5, 41]) assert.throws(() => new Visit(floor, false), RangeError);
  for (const distance of [0.1, 3.9, NaN]) assert.throws(() => new Visit(1, false, distance), RangeError);
});
