import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

const {
  module: { TrafficSimulation },
} = await runnerImport('./lib/v002/traffic.ts');
const streets = ['Exeter', 'Newbury'];
function check(sim) {
  const { cars } = sim;
  assert.ok(streets.some((st) => sim.signal(st) === 'red'));
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i],
      horizontal = a.street === 'Newbury';
    assert.ok(a.speed >= 0 && a.speed <= a.cruise + 0.001);
    assert.equal(horizontal ? a.z : a.x, 0);
    assert.equal(horizontal ? -a.x : a.z, a.progress);
    for (let j = 0; j < i; j++) {
      const b = cars[j],
        x = b.street === 'Newbury';
      const gapX = Math.abs(a.x - b.x) - ((horizontal ? a.length : a.width) + (x ? b.length : b.width)) / 2;
      const gapZ = Math.abs(a.z - b.z) - ((horizontal ? a.width : a.length) + (x ? b.width : b.length)) / 2;
      assert.ok(Math.max(gapX, gapZ) > 0.1, `cars ${i} and ${j} too close at t=${sim.time}`);
    }
  }
}

test('v002 traffic queues, clears both streets and recycles with no overlap', () => {
  const sim = new TrafficSimulation();
  const phases = new Set(),
    queued = new Set(),
    passed = { Exeter: 0, Newbury: 0 };
  let last = sim.cars.map((c) => c.progress);
  for (let frame = 0; frame < 180 * 30; frame++) {
    sim.advance(1 / 30, null);
    phases.add(sim.phase);
    check(sim);
    for (const [i, c] of sim.cars.entries()) {
      if (c.speed < 0.1 && c.progress < -10) queued.add(c.street);
      if (last[i] < 0 && c.progress >= 0) passed[c.street]++;
      const front = c.progress + c.length / 2,
        prev = last[i] + c.length / 2;
      if (prev <= -10.09 && front > -10.09)
        assert.notEqual(sim.signal(c.street), 'red', `runs red on ${c.street} at ${sim.time}`);
      last[i] = c.progress;
    }
  }
  assert.deepEqual([...phases].sort(), ['Clearance', 'Exeter', 'Newbury', 'Walk']);
  assert.deepEqual([...queued].sort(), streets);
  for (const street of streets)
    assert.ok(passed[street] > 12, `insufficient traffic on ${street}: ${passed[street]}`);
});

test('v002 cars brake for a person in the road and traffic resumes when the person leaves', () => {
  const sim = new TrafficSimulation();
  const player = { x: 0, z: 24 };
  for (let i = 0; i < 500; i++) {
    sim.advance(0.1, player);
    check(sim);
    assert.equal(sim.blocked(player.x, player.z, 0.35), false);
  }
  assert.ok(sim.cars.some((c) => c.braking && c.z > 19 && c.z < 24));
  sim.advance(1.2, null);
  assert.ok(sim.blocked(player.x, player.z, 0.35));
  assert.equal(sim.blocked(8, 8, 0.3), false);
});

test('v002 obstructed intersection protects crossing traffic and walk signals', () => {
  const sim = new TrafficSimulation();
  const player = { x: -6, z: 0 };
  for (let i = 0; i < 400; i++) {
    sim.advance(0.1, player);
    check(sim);
    assert.equal(sim.blocked(player.x, player.z, 0.32), false);
    if (i > 10) assert.equal(sim.walk('Exeter'), false);
  }
  let exeterMoved = false;
  for (let i = 0; i < 400; i++) {
    sim.advance(0.1, null);
    check(sim);
    if (sim.cars.some((c) => c.street === 'Exeter' && Math.abs(c.z) < 1)) exeterMoved = true;
  }
  assert.ok(exeterMoved);
});

test('v002 simulation is deterministic across display speeds and pauses', () => {
  const slow = new TrafficSimulation(),
    fast = new TrafficSimulation();
  for (let i = 0; i < 250; i++) slow.advance(0.1, null);
  for (let i = 0; i < 3000; i++) fast.advance(1 / 120, null);
  slow.advance(0, null);
  assert.deepEqual(fast.cars, slow.cars);
  assert.equal(slow.time, 25);
});

test("v002 cars travel with the city's one-way segments at the modeled intersection", async () => {
  const { default: roads } = await import('../lib/v002/back-bay.json', { with: { type: 'json' } });
  const atJunction = roads.lines.filter((line) => line.path.some(([x, z]) => Math.hypot(x, z) < 0.1));
  assert.equal(atJunction.length, 4);
  const sim = new TrafficSimulation();
  const start = sim.cars.map((car) => [car.x, car.z]);
  sim.advance(1 / 60, null);
  for (const road of atJunction) {
    assert.equal(road.direction, 'FT');
    const [x0, z0] = road.path[0];
    const [x1, z1] = road.path.at(-1);
    const i = sim.cars.findIndex((car) => car.street === road.name && car.speed > 0);
    assert.ok(i >= 0);
    const dx = sim.cars[i].x - start[i][0];
    const dz = sim.cars[i].z - start[i][1];
    assert.ok(dx * (x1 - x0) + dz * (z1 - z0) > 0);
  }
});
