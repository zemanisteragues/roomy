import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { TrafficSimulation, laneOffset },
} = await runnerImport('./lib/v004/traffic.ts');
const {
  module: { grid, columns, rows, direction },
} = await runnerImport('./lib/v004/site.ts');

function checkCars(cars) {
  assert.ok(cars.length > 0 && cars.length < 150);
  for (const [i, car] of cars.entries()) {
    const vertical = car.street === 'Exeter';
    const index = vertical ? grid.indexX(car.x) : grid.indexZ(car.z);
    const sign = direction(vertical, index);
    const offset = vertical ? grid.crossX(index) - car.x : car.z - grid.crossZ(index);
    assert.ok(Math.abs(offset - sign * laneOffset) < 1e-6);
    assert.equal(car.progress * sign, vertical ? car.z : car.x);
    const forward = vertical ? -Math.cos(car.yaw) : -Math.sin(car.yaw);
    assert.ok(Math.abs(forward - sign) < 1e-6, 'front of car must point along its lane');
    for (let j = 0; j < i; j++) {
      const b = cars[j];
      if (Math.abs(car.x - b.x) > 6 || Math.abs(car.z - b.z) > 6) continue;
      const bVertical = b.street === 'Exeter';
      const dx =
        Math.abs(car.x - b.x) - ((vertical ? car.width : car.length) + (bVertical ? b.width : b.length)) / 2;
      const dz =
        Math.abs(car.z - b.z) - ((vertical ? car.length : car.width) + (bVertical ? b.length : b.width)) / 2;
      assert.ok(Math.max(dx, dz) > 0.08, 'overlap near ' + [car.x, car.z]);
    }
  }
}

test('v004 ambient cars use the right lane on all ten mapped street axes', () => {
  assert.deepEqual(
    columns.map((c) => c.sign),
    [1, -1, 1, -1, 1],
  );
  assert.deepEqual(
    rows.map((r) => r.sign),
    [1, -1, 1, -1, 1],
  );
  assert.equal(rows[1].name, 'Commonwealth Ave');
  assert.equal(rows[2].name, 'Commonwealth Ave');
  const sim = new TrafficSimulation();
  const travelled = new Set();
  for (const i of [-2, -1, 0, 1, 2]) {
    const player = { x: grid.crossX(i) + 8, z: grid.crossZ(i - 1) + 8 };
    sim.advance(1 / 60, player);
    const previous = new Map(sim.cars.map((c) => [c, [c.x, c.z]]));
    sim.advance(1 / 30, player);
    checkCars(sim.cars);
    for (const car of sim.cars) {
      if (!previous.has(car) || !car.speed) continue;
      const [x, z] = previous.get(car);
      const vertical = car.street === 'Exeter';
      const index = vertical ? grid.indexX(x) : grid.indexZ(z);
      assert.ok((vertical ? car.z - z : car.x - x) * direction(vertical, index) > 0);
      travelled.add((vertical ? 'v' : 'h') + index);
    }
  }
  for (let i = -2; i <= 2; i++) {
    assert.ok(travelled.has('v' + i));
    assert.ok(travelled.has('h' + (i - 1)));
  }
});

test('v004 both Commonwealth carriageways obey red signals at Fairfield', () => {
  const sim = new TrafficSimulation();
  const focus = { x: grid.crossX(-1) + 8, z: grid.crossZ(-1) + 8 };
  const crossed = new Set();
  for (let i = 0; i < 90 * 60; i++) {
    const red = sim.signal('Newbury') === 'red';
    sim.advance(1 / 60, focus);
    if (i % 6 === 0) checkCars(sim.cars);
    for (const car of sim.carsNear(focus.x, focus.z, 75)) {
      if (car.street !== 'Newbury') continue;
      const row = grid.indexZ(car.z);
      if (row !== -1 && row !== -2) continue;
      const line = grid.crossX(-1) * direction(false, row) - 10.1;
      const nose = car.progress + car.length / 2;
      if (nose > line + 1e-6 && nose - car.speed / 60 <= line + 1e-6) {
        assert.equal(red, false, 'car entered the crossing against red');
        crossed.add(row);
      }
    }
  }
  assert.deepEqual(crossed, new Set([-1, -2]));
});

test('v004 traffic can stop immediately for the player car and pass in a separate lane', () => {
  const sim = new TrafficSimulation();
  const lead = sim.cars.find((c) => c.street === 'Newbury' && c.progress === 39);
  const driver = { x: lead.x - lead.length / 2 - 1.67, z: lead.z, radius: 1.65 };
  assert.ok(lead.speed > 0);
  for (let i = 0; i < 180; i++) {
    sim.advance(1 / 60, driver);
    assert.equal(sim.blocked(driver.x, driver.z, driver.radius), false);
    assert.ok(lead.braking);
  }
  driver.z = laneOffset;
  for (let i = 0; i < 240; i++) {
    sim.advance(1 / 60, driver);
    assert.equal(sim.blocked(driver.x, driver.z, driver.radius), false);
  }
  assert.ok(lead.x < driver.x && lead.speed > 0, 'car should resume in the right lane');
});

test('v004 a right turn at Fairfield waits for a car alongside and then reaches the entrance', async () => {
  const {
    module: { Journey },
  } = await runnerImport('./lib/v004/journey.ts');
  const [plan] = JSON.parse(readFileSync(new URL('../public/rebuilt/index.json', import.meta.url)));
  const j = new Journey({
    id: 'test',
    title: 'Test unit',
    buildingId: 'b12251',
    kind: 'apartment',
    floor: 3,
    plan,
  });
  // Start late in the signal cycle to bring a westbound car alongside at the turn.
  j.traffic.advance(27, { x: j.pos[0], z: j.pos[1], radius: 0.28 });
  j.drive();
  for (let i = 0; i < 110 * 60 && j.path.length; i++) {
    j.advance();
    assert.ok(!j.traffic.blocked(...j.pos, j.driving ? 1.65 : 0.25));
  }
  assert.equal(j.driving, false);
  assert.ok(j.arrived, 'stuck at ' + j.pos);
});

test('v004 traffic stays continuous when crossing beyond mapped streets and returning', () => {
  const sim = new TrafficSimulation();
  let previous = [];
  for (let i = 0; i < 2600; i++) {
    const player = { x: 8, z: 8 - Math.min(i, 2600 - i) * 0.55 };
    sim.advance(0.05, player);
    if (i % 10 === 0) checkCars(sim.cars);
    assert.ok(previous.every((c) => sim.allCars.includes(c)));
    previous = sim.carsNear(player.x, player.z, 115);
  }
});
