import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

const {
  module: { TrafficSimulation },
} = await runnerImport('./lib/v003/traffic.ts');
const {
  module: { indexX, indexZ, crossX, crossZ },
} = await runnerImport('./lib/v003/district.ts');

function verifyLanes(sim, player) {
  const cars = sim.allCars;
  const near = sim.carsNear(player.x, player.z, 105);
  assert.deepEqual(
    near,
    cars.filter((c) => Math.hypot(c.x - player.x, c.z - player.z) <= 105),
  );
  assert.ok(near.length > 0, 'nearby streets have traffic');
  assert.ok(cars.length < 150, 'the active vehicle count stays bounded');
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i],
      vertical = c.street === 'Exeter';
    assert.ok(c.speed >= 0 && c.speed <= c.cruise);
    if (vertical) assert.equal(c.x, crossX(indexX(c.x)));
    else assert.equal(c.z, crossZ(indexZ(c.z)));
    for (let j = 0; j < i; j++) {
      const b = cars[j];
      if (Math.abs(c.x - b.x) > 6 || Math.abs(c.z - b.z) > 6) continue;
      const otherVertical = b.street === 'Exeter';
      const dx =
        Math.abs(c.x - b.x) - ((vertical ? c.width : c.length) + (otherVertical ? b.width : b.length)) / 2;
      const dz =
        Math.abs(c.z - b.z) - ((vertical ? c.length : c.width) + (otherVertical ? b.length : b.width)) / 2;
      assert.ok(Math.max(dx, dz) > 0.08, 'traffic overlap at ' + c.x + ', ' + c.z);
    }
  }
}

test('v003 streams traffic along a kilometre of new blocks without overlap or losing nearby cars', () => {
  const sim = new TrafficSimulation();
  const initial = new Set(sim.allCars);
  let last = [];
  // Include both directions and the original x=151 m recycling point.
  for (let i = 0; i < 3400; i++) {
    const player = { x: 8 + i * 0.35, z: 8, radius: 0.28 };
    sim.advance(0.05, player);
    if (i % 4 === 0) verifyLanes(sim, player);
    const active = sim.allCars;
    for (const c of last) assert.ok(active.includes(c), 'vehicle disappeared in plain view');
    last = sim.carsNear(player.x, player.z, 96);
  }
  assert.ok(sim.allCars.every((c) => !initial.has(c)));
});

test('v003 shifting across vertical blocks in reverse preserves the one-way direction', () => {
  const sim = new TrafficSimulation();
  let last = new Map();
  for (let i = 0; i < 1800; i++) {
    const p = { x: -8, z: -8 - i * 0.5 };
    sim.advance(0.075, p);
    if (i % 3 === 0) verifyLanes(sim, p);
    for (const [v, progress] of last) assert.ok(v.progress >= progress);
    last = new Map(sim.carsNear(p.x, p.z, 60).map((v) => [v, v.progress]));
  }
});

test('v003 drivers clear a blocked crossing on a generated street and then resume', () => {
  const sim = new TrafficSimulation();
  const player = { x: crossX(1), z: crossZ(1) + 8, radius: 0.28 };
  for (let i = 0; i < 650; i++) {
    sim.advance(0.1, player);
    assert.equal(sim.blocked(player.x, player.z, 0.23), false);
  }
  assert.ok(sim.carsNear(player.x, player.z, 5).some((v) => v.braking && v.speed < 1e-6));
  let resumed = false;
  for (let i = 0; i < 420; i++) {
    sim.advance(0.1, { x: player.x + 8, z: player.z });
    if (sim.blocked(player.x, player.z, 0.23)) resumed = true;
  }
  assert.equal(resumed, true);
});

test('v003 moving traffic is independent of frame rate and freezes when paused', () => {
  const a = new TrafficSimulation(),
    b = new TrafficSimulation();
  const player = { x: 8, z: 8 };
  for (let i = 0; i < 360; i++) a.advance(1 / 20, player);
  for (let i = 0; i < 2160; i++) b.advance(1 / 120, player);
  a.advance(0, player);
  assert.deepEqual(a.allCars, b.allCars);
  assert.equal(a.time, b.time);
});

test('v003 reset immediately restores traffic along both roads after distant travel', () => {
  const sim = new TrafficSimulation();
  for (const x of [2000, -3500, 0]) {
    sim.advance(1 / 60, { x: x + 8, z: 8 });
    const nearby = sim.carsNear(x, 0, 120);
    assert.ok(nearby.some((c) => c.street === 'Newbury' && c.z === 0));
    assert.ok(nearby.some((c) => c.street === 'Exeter'));
  }
});
