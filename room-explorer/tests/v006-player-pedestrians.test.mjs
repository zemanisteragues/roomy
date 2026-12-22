import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { runnerImport } from 'vite';

const {
  module: { makeCity },
} = await runnerImport('./lib/v006/city.ts');
const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const read = (file) => JSON.parse(readFileSync(file));
const city = makeCity(
  read('public/v006/boston.json'),
  gunzipSync(readFileSync('public/v006/terrain.gz')).buffer,
);
const home = city.homes(read('public/rebuilt/index.json'))[0];

// On this stretch of Beacon Street the first walker is six metres ahead,
// coming directly towards us. The parallel traffic lane is four metres left.
const yaw = -1.869278;
function encounter({ reverse = false, lane = false, ahead = 6 } = {}) {
  const j = new Journey(home, city);
  const offset = lane ? -4 : 0;
  const start = [
    -2151.599 + offset * Math.cos(yaw) + (6 - ahead) * Math.sin(yaw),
    -4813.779 + offset * Math.sin(yaw) - (6 - ahead) * Math.cos(yaw),
  ];
  j.explore(start, yaw + (reverse ? Math.PI : 0));
  j.advance();
  const route = j.traffic.walkers.routes.find((r) => r.id === 's17791-5-3');
  assert.ok(route);
  const walker = () => route.at(j.traffic.time);
  const { x, z, yaw: heading } = walker();
  const dx = x - start[0],
    dz = z - start[1];
  assert.ok(Math.abs(dx * Math.sin(yaw) - dz * Math.cos(yaw) - ahead) < 0.05);
  // The walker can already have taken one lateral step after spawning.
  assert.ok(Math.abs(dx * Math.cos(yaw) + dz * Math.sin(yaw) + offset) < 0.03);
  assert.ok(Math.cos(heading + yaw) > 0.999);
  return { j, walker, start };
}

for (const mode of ['walking', 'sprinting', 'click-to-walk', 'standing still']) {
  test(`${mode} keeps the player clear of approaching pedestrians`, () => {
    const { j, walker, start } = encounter();
    if (mode === 'click-to-walk') {
      assert.ok(j.go([start[0] + 9 * Math.sin(yaw), start[1] - 9 * Math.cos(yaw)]));
    } else if (mode !== 'standing still') j.input.keys.add('KeyW');
    if (mode === 'sprinting') j.input.keys.add('ShiftLeft');
    for (let frame = 0; frame < 6 * 60; frame++) {
      j.advance();
      const { x, z } = walker();
      const gap = Math.hypot(x - j.pos[0], z - j.pos[1]);
      assert.ok(gap >= 0.66 - 1e-6, `Player and walker only ${gap} m apart at frame ${frame}`);
    }
    if (mode !== 'standing still') assert.ok(Math.hypot(j.pos[0] - start[0], j.pos[1] - start[1]) > 1);
  });
}

// Measure from the nearest point of the rotated car, including its
// corners. A centre-to-centre comparison misses bumper contact.
function carClearance(j, { x, z }) {
  const [cx, cz] = j.parked?.p ?? j.pos;
  const angle = j.parked?.yaw ?? j.yaw;
  const along = (x - cx) * Math.sin(angle) - (z - cz) * Math.cos(angle);
  const across = (x - cx) * Math.cos(angle) + (z - cz) * Math.sin(angle);
  return Math.hypot(Math.max(0, Math.abs(along) - 2.25), Math.max(0, Math.abs(across) - 1.17));
}

test('entering the car beside a pedestrian chooses a clear space before the first drive frame', () => {
  const { j, walker } = encounter({ ahead: 1.8 });
  assert.equal(carClearance(j, walker()), 0, 'The default spawn would overlap this pedestrian');
  j.vehicle();
  assert.ok(j.driving);
  assert.ok(carClearance(j, walker()) >= 0.39);
});

for (const mode of ['accelerating', 'at full speed', 'reversing', 'parked']) {
  test(`the player's car stays clear of an oncoming pedestrian, even when ${mode}`, () => {
    const { j, walker, start } = encounter({ reverse: mode === 'reversing' });
    j.vehicle();
    assert.ok(j.driving);
    assert.deepEqual(j.pos, start);
    if (mode === 'parked') {
      j.vehicle();
      assert.ok(j.parked);
    } else {
      j.input.keys.add(mode === 'reversing' ? 'KeyS' : 'KeyW');
      if (mode === 'at full speed') j.speed = 15;
    }
    for (let frame = 0; frame < 6 * 60; frame++) {
      j.advance();
      const gap = carClearance(j, walker());
      assert.ok(gap >= 0.39 - 1e-6, `Pedestrian only ${gap} m from the car at frame ${frame}`);
    }
  });
}

test('driving past the same pedestrian in the adjacent lane does not trigger braking', () => {
  const { j, walker } = encounter({ lane: true });
  j.vehicle();
  assert.ok(j.driving);
  j.input.keys.add('KeyW');
  for (let frame = 0; frame < 120; frame++) {
    const before = j.speed;
    j.advance();
    assert.ok(j.speed >= before);
  }
  const { x, z } = walker();
  assert.ok(j.speed > 11);
  assert.ok((x - j.pos[0]) * Math.sin(yaw) - (z - j.pos[1]) * Math.cos(yaw) < -6);
});

test('braking for a walker releases once they step clear, without a crash or teleport', () => {
  const { j, walker, start } = encounter();
  j.vehicle();
  j.input.keys.add('KeyW');
  let yielding = false,
    previous = walker();
  for (let i = 0; i < 165; i++) {
    j.advance();
    const p = walker();
    assert.ok(Math.hypot(p.x - previous.x, p.z - previous.z) < 0.045);
    assert.ok(city.clearOfRoad(p.x, p.z, 0.48) && city.walkable([p.x, p.z]));
    assert.equal(j.impact, null);
    yielding ||= j.yielding;
    previous = p;
  }
  assert.ok(yielding && !j.yielding && j.speed > 5);
  assert.ok(Math.hypot(j.pos[0] - start[0], j.pos[1] - start[1]) > 8);
});

test('a sideways skid cannot push an otherwise clear door through a pedestrian', async () => {
  const {
    module: { Handling },
  } = await runnerImport('./lib/v005/handling.ts');
  const { j, start } = encounter();
  const driver = new Handling();
  // Place a walker just beyond the passenger door, outside the braking corridor.
  const pedestrian = { x: start[0] + 1.64 * Math.cos(yaw), z: start[1] + 1.64 * Math.sin(yaw) };
  j.traffic.pedestrians.nearby.splice(0, Infinity, pedestrian);
  driver.slide = 9;
  const result = driver.advance(j.traffic, start, yaw, 0, 0, 0, false);
  assert.ok(driver.yielding && !driver.impact);
  assert.ok(carClearance(result, pedestrian) >= 0.39);
  assert.ok(Math.abs(driver.slide) < 0.01);
});
