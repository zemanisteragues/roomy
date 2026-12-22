import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Journey },
} = await runnerImport('./lib/v002/journey.ts');
const {
  module: { start, entry, highFloor, apartmentDoor, roomX, curb },
} = await runnerImport('./lib/v002/site.ts');
const plans = JSON.parse(readFileSync(new URL('../public/rebuilt/index.json', import.meta.url), 'utf8'));
const room = plans.find((p) => p.id === 'daylight');
const create = () => new Journey(room);
const near = (a, b, epsilon = 0.025) => assert.ok(Math.abs(a - b) < epsilon, 'expected ' + a + ' near ' + b);

function tick(j) {
  const { x, z } = j.pose;
  const height = j.ride.height;
  j.advance();
  const p = j.pose,
    r = j.ride;
  if (j.driving) {
    assert.ok(!j.traffic.blocked(p.x, p.z, 1.92), 'driver must stay clear of other cars');
    assert.ok(Math.min(Math.abs(p.x), Math.abs(p.z)) < curb);
    return;
  }
  assert.ok(Math.hypot(p.x - x, p.z - z) < 0.08, 'unexpected horizontal jump');
  assert.ok(j.nav.isFree(p.x, p.z), 'walk through wall, street fixture or furniture');
  if (!j.upper) assert.ok(!j.traffic.blocked(p.x, p.z, 0.23), 'car overlaps the walker');
  if (j.guided && j.place === 'street') {
    if (Math.abs(x) >= curb && Math.abs(p.x) < curb) assert.ok(j.traffic.walk('Newbury'));
    if (Math.abs(z) >= curb && Math.abs(p.z) < curb) assert.ok(j.traffic.walk('Exeter'));
  }
  if (r.height !== height) {
    assert.equal(j.place, 'lift');
    assert.equal(r.lift, 0, 'moving lift must have closed doors');
    assert.ok(Math.abs(r.height - height) < 0.16, 'lift must rise continuously');
  }
  // Exercise each animated threshold from both sides, including on the way back.
  if (Math.abs(p.z - entry[1]) < 1) {
    const doors = [[21, r.lift], j.upper ? [apartmentDoor, r.unit] : [entry[0], r.entry]];
    for (const [at, openness] of doors)
      if (x < at !== p.x < at) assert.ok(openness > 0.3, 'walked through a closed door');
  }
}
function until(j, goal, maxSeconds = 90) {
  for (let i = 0; i < maxSeconds * 60 && !goal(); i++) tick(j);
  assert.ok(goal(), 'timed out at ' + j.place + ' on floor ' + j.ride.floor);
}
function walkForward(j, yaw, goal) {
  j.input.turn = yaw - j.pose.yaw;
  j.input.keys.add('KeyW');
  until(j, goal, 40);
  j.input.keys.clear();
  for (let frame = 0; frame < 45; frame++) tick(j);
}

test('v002 guided tour crosses only on walk signals and rides all seven floors from different traffic phases', () => {
  const phases = new Set();
  for (const offset of [0, 9, 12.5, 16, 25, 30]) {
    const j = create();
    j.traffic.advance(offset, null);
    phases.add(j.traffic.phase);
    const places = new Set([j.place]),
      floors = new Set([j.ride.floor]),
      states = new Set();
    j.tour();
    for (let i = 0; i < 90 * 60 && j.guided; i++) {
      tick(j);
      places.add(j.place);
      floors.add(j.ride.floor);
      states.add(j.trip);
    }
    assert.deepEqual([...places], ['street', 'lobby', 'lift', 'hall', 'apartment']);
    assert.deepEqual([...floors], [1, 2, 3, 4, 5, 6, 7]);
    for (const state of ['closing', 'moving', 'opening']) assert.ok(states.has(state));
    assert.equal(j.place, 'apartment');
    assert.equal(j.guided, false);
    near(j.ride.height, highFloor);
    assert.ok(j.pose.x < apartmentDoor);
    assert.equal(j.drive(), false);
  }
  assert.deepEqual([...phases].sort(), ['Clearance', 'Exeter', 'Newbury', 'Walk']);
});

test('v002 manual movement from the sidewalk through the lobby, elevator and apartment doorway', () => {
  const j = create();
  walkForward(j, Math.PI / 2, () => j.pose.x > 8.35);
  assert.equal(j.place, 'street');
  walkForward(j, Math.PI, () => j.pose.z > entry[1] - 0.1);
  walkForward(j, Math.PI / 2, () => j.pose.x > entry[0] + 1);
  assert.equal(j.place, 'lobby');
  assert.equal(j.drive(), false);
  walkForward(j, Math.PI / 2, () => j.pose.x > 22.1);
  assert.equal(j.place, 'lift');
  assert.equal(j.ride.floor, 1);
  j.next();
  until(j, () => j.trip === 'moving', 5);
  assert.equal(j.go(8, 24), false);
  assert.equal(j.drive(), false);
  until(j, () => j.place === 'hall' && !j.route.length, 12);
  assert.equal(j.ride.floor, 7);
  walkForward(j, -Math.PI / 2, () => j.pose.x < apartmentDoor - 1);
  assert.equal(j.place, 'apartment');
  assert.equal(j.guided, false);
});

test('v002 routes around the captured coffee table, then takes the elevator back to the street', () => {
  const j = create();
  j.tour();
  until(j, () => !j.guided);
  // Project the captured object through the same 90° apartment rotation.
  const table = room.objects.find((o) => o.label === 'table');
  const x = roomX + table.z,
    z = entry[1] - table.x;
  assert.equal(j.nav.isFree(x, z), false);
  assert.ok(j.go(x - 0.68, z));
  assert.ok(j.route.length > 1, 'the table is between the entrance and requested destination');
  until(j, () => !j.route.length, 8);
  near(j.pose.x, x - 0.68);
  near(j.pose.z, z);
  assert.ok(j.go(x, z));
  until(j, () => !j.route.length, 5);
  assert.ok(Math.hypot(j.pose.x - x, j.pose.z - z) > table.depth / 2 + 0.2);
  assert.ok(j.go(14.6, 26.8));
  until(j, () => !j.route.length, 8);
  near(j.pose.x, 14.6);
  near(j.pose.z, 26.8);
  const places = new Set([j.place]),
    floors = new Set([j.ride.floor]);
  j.tour();
  for (let i = 0; i < 40 * 60 && j.guided; i++) {
    tick(j);
    places.add(j.place);
    floors.add(j.ride.floor);
  }
  assert.deepEqual([...places], ['apartment', 'hall', 'lift', 'lobby', 'street']);
  assert.deepEqual([...floors], [7, 6, 5, 4, 3, 2, 1]);
  assert.equal(j.guided, false);
  assert.equal(j.upper, false);
  assert.equal(j.ride.height, 0);
  assert.ok(j.pose.x < entry[0]);
});

test('v002 manual control cancels guidance, and driving and parking keep the player on the street', () => {
  const j = create();
  j.tour();
  for (let frame = 0; frame < 36; frame++) tick(j);
  assert.ok(j.guided && j.route.length);
  j.input.keys.add('KeyA');
  tick(j);
  assert.ok(!j.guided && !j.route.length);
  j.input.keys.clear();
  j.reset();
  assert.ok(j.drive());
  assert.ok(j.driving);
  assert.equal(j.go(...entry), false);
  const { x, z } = j.pose;
  j.input.keys.add('KeyW');
  until(j, () => Math.hypot(j.pose.x - x, j.pose.z - z) > 22, 14);
  j.input.keys.clear();
  j.input.keys.add('Space');
  until(j, () => j.car.speed === 0, 4);
  assert.ok(j.drive());
  assert.equal(j.place, 'street');
  assert.ok(!j.driving && j.nav.isFree(j.pose.x, j.pose.z));
  assert.ok(Math.min(Math.abs(j.pose.x), Math.abs(j.pose.z)) > curb);
});

test('v002 walking east on Newbury stays outside even past the lift longitude', () => {
  const j = create();
  assert.ok(j.go(26, -8.6));
  until(j, () => !j.route.length, 45);
  near(j.pose.x, 26);
  near(j.pose.z, -8.6);
  assert.equal(j.place, 'street');
  assert.equal(j.ride.lift, 0);
  assert.equal(j.ride.entry, 0);
});

test('v002 reset during the elevator ride restores the starting map and all doors', () => {
  const j = create();
  j.tour();
  until(j, () => j.ride.floor === 4);
  j.input.reset = true;
  j.advance();
  assert.equal(j.place, 'street');
  assert.deepEqual([j.pose.x, j.pose.z], start);
  assert.ok(!j.guided && !j.upper && !j.driving && !j.route.length);
  assert.ok(j.nav.isFree(...start));
  assert.equal(j.trip, 'idle');
  assert.deepEqual(j.ride, { entry: 0, lift: 0, unit: 0, height: 0, floor: 1 });
});

test('v002 parking in the middle of an intersection returns the visitor to a sidewalk', () => {
  for (const [x, z] of [
    [0, 0],
    [1.75, 3],
    [-3, -1.75],
  ]) {
    const j = create();
    assert.ok(j.drive());
    Object.assign(j.pose, { x, z });
    assert.ok(j.drive());
    assert.ok(!j.driving && j.nav.isFree(j.pose.x, j.pose.z));
    assert.ok(Math.min(Math.abs(j.pose.x), Math.abs(j.pose.z)) > curb);
  }
});

test('v002 a pedestrian can finish crossing after the walk signal expires', () => {
  const j = create();
  Object.assign(j.pose, { x: 8, z: -8 });
  j.traffic.advance(30.75, null);
  j.tour();
  until(j, () => j.pose.z > 6, 15);
  assert.equal(j.guided, true);
});

test('v002 the next action button completes each leg of a self-paced round trip', () => {
  const j = create();
  for (const [action, arrival, floor] of [
    ['Walk to lobby', 'lobby', 1],
    ['Enter elevator', 'lift', 1],
    ['Ride to floor 7', 'hall', 7],
    ['Enter apartment', 'apartment', 7],
    ['Return to elevator', 'lift', 7],
    ['Ride to lobby', 'lobby', 1],
    ['Exit building', 'street', 1],
  ]) {
    assert.equal(j.action, action);
    j.next();
    until(j, () => !j.route.length && j.trip === 'idle');
    assert.equal(j.place, arrival);
    assert.equal(j.ride.floor, floor);
    assert.equal(j.guided, false);
  }
});
