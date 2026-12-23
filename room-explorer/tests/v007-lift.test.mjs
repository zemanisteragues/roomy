import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { WalkVisit },
} = await runnerImport('./lib/v007/lift.ts');
const {
  module: { newInput, step },
} = await runnerImport('./lib/navigation.ts');

function walk(visit, seconds, key, fast = false) {
  const input = newInput();
  if (key) input.keys.add(key);
  visit.walk(input, seconds, fast);
}

function board(v) {
  walk(v, 8, 'KeyW');
  assert.equal(v.stage, v.returning ? 'Hall' : 'Lobby');
  assert.ok(v.camera.z > -10, 'cannot walk through the closed lift');
  assert.equal(v.action, 'Call elevator');
  assert.ok(v.activate());
  assert.ok(!v.activate(), 'a second press cannot select a floor from the hall');
  const start = { ...v.camera };
  walk(v, 30);
  assert.equal(v.ride.lift, 1);
  assert.deepEqual(v.camera, start, 'calling never moves the player');
  assert.equal(v.action, null);
  walk(v, 0.8, 'ArrowUp');
  assert.equal(v.stage, 'Elevator');
  assert.equal(v.action, v.returning ? 'Go to lobby' : 'Go to floor ' + v.floorNumber);
  walk(v, 30);
  assert.equal(v.floor, v.returning ? v.floorNumber : 1);
  assert.equal(v.ride.lift, 1, 'wait for a floor choice');
}

test('the player walks to both landings, calls the lift and chooses when to ride and exit', () => {
  for (const floor of [2, 7, 40]) {
    for (const returning of [false, true]) {
      const v = new WalkVisit(floor, returning);
      const spawn = { ...v.camera };
      walk(v, 30);
      assert.deepEqual(v.camera, spawn);
      assert.equal(v.destination, null);
      assert.ok(!v.activate());
      board(v);
      assert.ok(v.activate());
      assert.ok(!v.activate());
      const { x, z, pitch, yaw } = v.camera;
      const floors = new Set([v.floor]);
      for (let i = 0; i < 7 * 60; i++) {
        const previous = v.ride.height;
        walk(v, step);
        assert.equal(v.camera.y, v.ride.height + 1.61);
        if (v.ride.height !== previous) {
          assert.equal(v.ride.lift, 0);
          assert.equal(v.action, null);
          assert.equal(v.ride.height < previous, returning);
          floors.add(v.floor);
        }
      }
      assert.equal(floors.size, floor);
      assert.equal(v.ride.height, returning ? 0 : v.height);
      walk(v, 30);
      assert.deepEqual(v.camera, { x, z, pitch, yaw, y: v.ride.height + 1.61 });
      assert.match(v.hint, /Turn around/);
      assert.equal(v.ride.lift, 1);
      assert.equal(v.destination, null);
      const turn = newInput();
      turn.turn = Math.PI;
      v.walk(turn, step, false);
      walk(v, 8, 'KeyW', true);
      assert.equal(v.destination, returning ? 'street' : 'room');
      assert.equal(v.action, null);
      if (returning) assert.equal(v.streetDepth, v.streetDistance);
      else assert.ok(Math.abs(v.roomDepth - 0.48) < 1e-10);
    }
  }
});

test('the cab allows movement and free look during travel but keeps the player inside', () => {
  const v = new WalkVisit(7, false);
  board(v);
  v.activate();
  const i = newInput();
  i.turn = Math.PI / 2;
  i.tilt = 0.31;
  i.stick = [0, -1];
  v.walk(i, 1.25, true);
  assert.equal(i.turn, 0);
  assert.equal(i.tilt, 0);
  assert.equal(v.camera.pitch, 0.31);
  assert.equal(v.camera.yaw, -Math.PI / 2);
  assert.ok(v.camera.x > 0.9 && v.camera.x < 1.1, 'right wall');
  assert.ok(v.ride.height > 0 && v.ride.height < v.height);
  walk(v, 1, 'KeyD', true);
  assert.ok(v.camera.z <= -10.4, 'closed doors');
  walk(v, 1, 'KeyA', true);
  assert.ok(v.camera.z >= -12.3 && v.camera.z < -12, 'rear wall');
  walk(v, 0.2, 'ArrowLeft');
  assert.ok(v.camera.yaw > -Math.PI / 2);
});

test('backtracking can reverse a ride or abandon an approach at either end', () => {
  const v = new WalkVisit(7, false);
  board(v);
  v.activate();
  walk(v, 8);
  assert.equal(v.action, 'Go to lobby');
  v.activate();
  walk(v, 8);
  assert.equal(v.floor, 1);
  walk(v, 8, 'KeyS');
  assert.equal(v.destination, 'street');
  for (const floor of [1, 7]) {
    for (const returning of [false, true]) {
      const visit = new WalkVisit(floor, returning);
      walk(visit, 0.3, 'KeyW');
      walk(visit, 1, 'KeyS');
      assert.equal(visit.destination, returning ? 'room' : 'street');
    }
  }
});

test('ground floor homes use a walkable doorway in both directions without a lift', () => {
  for (const returning of [false, true]) {
    for (const distance of [0.32, 2.05, 3.6]) {
      const v = new WalkVisit(1, returning, distance);
      walk(v, 2);
      assert.equal(v.destination, null);
      assert.ok(!v.activate());
      walk(v, 3, 'KeyW', true);
      assert.equal(v.destination, returning ? 'street' : 'room');
      assert.equal(v.ride.lift, 0);
      assert.equal(v.stage, 'Entrance');
    }
  }
});

test('sprinting cannot cross the lobby furniture or bypass the elevator at the wall', () => {
  const v = new WalkVisit(7, false);
  walk(v, 3, 'KeyW');
  walk(v, 2, 'KeyD', true);
  assert.ok(v.camera.x > 3 && v.camera.x < 3.3, 'sofa');
  walk(v, 3, 'KeyW', true);
  assert.ok(v.camera.z > -10 && v.camera.z < -7, 'planter or wall');
  assert.equal(v.action, null, 'out of reach of the call button');
  walk(v, 3, 'KeyS', true);
  assert.ok(v.camera.z < 0, 'the exit is across the lobby');
  assert.equal(v.destination, null);
});
