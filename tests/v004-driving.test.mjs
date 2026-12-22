import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Journey },
} = await runnerImport('./lib/v004/journey.ts');
const {
  module: { demos, grid, fronts },
} = await runnerImport('./lib/v004/site.ts');
const {
  module: { vehicle },
} = await runnerImport('./lib/v002/traffic.ts');
const {
  module: { build },
} = await runnerImport('./components/v003/vehicles/model.ts');
const [, loft, house] = demos(
  JSON.parse(readFileSync(new URL('../public/rebuilt/index.json', import.meta.url))),
);

// Derive physical dimensions independently from the drawn mesh, including
// mirrors and bumpers. The old centre-radius check missed angled contact.
const dimensions = new Map();
for (const style of ['sport', 'sedan', 'estate', 'van', 'taxi']) {
  const { shell, brake } = build(style);
  shell.computeBoundingBox();
  dimensions.set(style, shell.boundingBox.max);
  shell.dispose();
  brake.dispose();
}
const player = dimensions.get('sport');
function verifyClear(j, obstacles) {
  const s = Math.sin(j.yaw),
    c = Math.cos(j.yaw),
    a = Math.abs(s),
    b = Math.abs(c);
  for (const v of obstacles) {
    const x = v.x - j.pos[0],
      z = v.z - j.pos[1];
    if (Math.abs(x) > 6 || Math.abs(z) > 6) continue;
    const style = vehicle(v.variant).body;
    const body = dimensions.get(style === 'suv' ? 'estate' : style);
    const vertical = Math.abs(Math.cos(v.yaw)) > 0.9;
    const w = vertical ? body.x : body.z,
      h = vertical ? body.z : body.x;
    const gap = Math.max(
      Math.abs(x) - w - player.z * a - player.x * b,
      Math.abs(z) - h - player.z * b - player.x * a,
      Math.abs(x * s - z * c) - w * a - h * b - player.z,
      Math.abs(x * c + z * s) - w * b - h * a - player.x,
    );
    assert.ok(gap > 0, 'contact at ' + j.pos + ' with ' + [v.x, v.z]);
  }
}
function step(j) {
  const speed = j.speed,
    yaw = j.yaw;
  j.advance();
  if (!j.driving) return;
  if (Math.abs(j.speed - speed) >= 0.26) {
    assert.ok(
      !j.auto && j.contactImpulse > 0,
      'speed changed without a collision at ' + j.pos + ' from ' + speed + ' to ' + j.speed,
    );
  }
  assert.ok(Math.abs(j.yaw - yaw) < 0.044, 'steering snap at ' + j.pos);
  verifyClear(j, j.traffic.cars);
  verifyClear(j, j.traffic.grid.parkingNear(grid.indexX(j.pos[0]), grid.indexZ(j.pos[1])));
}
function run(j, n) {
  for (let i = 0; i < n; i++) step(j);
}
function make(home, delay) {
  const j = new Journey(home);
  j.traffic.advance(delay, { x: j.pos[0], z: j.pos[1], radius: 0.28 });
  return j;
}

// Keep the full traffic simulation opt-in. The regular suite checks the
// route geometry for every entrance and replays the tricky turns below.
if (process.env.ROAM_DRIVE_ALL === '1') {
  test('v004 reaches every entrance through moving traffic from the starting intersection', (t) => {
    let visited = 0;
    for (const buildingId of fronts.keys()) {
      const j = make({ ...loft, buildingId }, 0);
      j.drive();
      for (let i = 0; i < 60 * 330 && j.auto; i++) step(j);
      assert.ok(j.arrived, 'failed to reach ' + buildingId + ' at ' + j.pos);
      visited++;
    }
    assert.ok(visited > 0);
    t.diagnostic('Reached ' + visited + ' entrances');
  });
}

for (const guided of [false, true]) {
  test((guided ? 'guided' : 'manual') + ' driving crosses Fairfield on any signal', () => {
    const x = grid.crossX(-1);
    const signals = new Set();
    for (const offset of [0, 3, 12, 25.1, 29]) {
      const j = make(loft, offset);
      if (guided) j.drive();
      else {
        j.vehicle();
        j.input.keys.add('KeyW');
      }
      for (let i = 0; i < 60 * 24 && j.pos[0] > x - 15; i++) {
        const before = j.pos[0];
        step(j);
        assert.doesNotMatch(j.hint, /Red light|Amber light/);
        if (before > x && j.pos[0] <= x) signals.add(j.traffic.signal('Newbury'));
        // With a clear lane the car holds its cruising speed, even on red.
        if (offset === 0 && Math.abs(j.pos[0] - x) < 25) assert.equal(j.speed, guided ? 14 : 15);
      }
      assert.ok(j.pos[0] < x - 14, 'failed to clear Fairfield');
    }
    assert.deepEqual(signals, new Set(['red', 'amber', 'green']));
  });
}

test('cross traffic yields on green and resumes after the driver clears the junction', () => {
  const j = make(loft, 3);
  j.vehicle();
  j.input.keys.add('KeyW');
  const x = grid.crossX(-1);
  for (let i = 0; i < 60 * 20 && j.pos[0] > x; i++) step(j);
  assert.ok(Math.abs(j.pos[0] - x) < 0.26);
  assert.equal(j.traffic.signal('Exeter'), 'green');
  const waiting = j.traffic.cars.find(
    (v) => v.street === 'Exeter' && Math.abs(v.x - x) < 2 && Math.abs(v.z - 12.5) < 0.5,
  );
  assert.ok(waiting?.braking && waiting.speed === 0);
  run(j, 60 * 4);
  assert.ok(waiting.z < 0 && waiting.speed > 0);
});

test('manual driving can go east against one-way traffic on Newbury', () => {
  const j = make(loft, 12);
  j.vehicle();
  const x = grid.crossX(1);
  j.pos[0] = x - 95;
  j.yaw = Math.PI / 2;
  j.input.keys.add('KeyW');
  for (let i = 0; i < 60 * 13 && j.pos[0] < x + 15; i++) {
    step(j);
    assert.equal(j.yaw, Math.PI / 2);
  }
  assert.ok(j.pos[0] >= x + 15);
  assert.equal(j.traffic.signal('Newbury'), 'red');
});
test('guided right turns leave room for the westbound taxi at Fairfield', () => {
  for (const offset of [0, 25.1, 27]) {
    const j = make(house, offset);
    j.drive();
    for (let i = 0; i < 60 * 215 && j.auto; i++) step(j);
    assert.ok(j.arrived);
    assert.ok(j.parked);
  }
});
test('manual steering near parked vehicles can reverse and rejoin guidance without a sideways snap', () => {
  for (const [frames, key, hold, reverse] of [
    [75, 'KeyA', 55, 0],
    [75, 'KeyD', 120, 0],
    [150, 'KeyD', 8, 220],
    [235, 'KeyA', 120, 0],
  ]) {
    const j = make(loft, 0);
    j.vehicle();
    j.input.keys.add('KeyW');
    run(j, frames);
    j.input.keys.add(key);
    run(j, hold);
    if (reverse) {
      j.input.keys.clear();
      j.input.keys.add('KeyS');
      run(j, reverse);
      assert.ok(j.speed < 0);
    }
    j.drive();
    for (let i = 0; i < 60 * 145 && j.auto; i++) step(j);
    assert.ok(j.arrived);
  }
});

function manualHit(frames, key, delay = 0) {
  const j = make(loft, delay);
  j.vehicle();
  j.input.keys.add('KeyW');
  run(j, frames);
  assert.equal(j.impact, null);
  assert.equal(j.speed, 15);
  j.input.keys.add(key);
  for (let i = 0; i < 90 && !j.impact; i++) step(j);
  assert.ok(j.impact, 'expected a physical impact');
  assert.ok(j.contactImpulse > 0);
  assert.ok(!j.waiting && !j.auto);
  assert.ok(Math.abs(Math.hypot(j.impact.nx, j.impact.nz) - 1) < 1e-8);
  j.clear();
  return j;
}

// Replays from the default spawn. The old crash test released W on the
// first impact, which hid a second contact pinning the car indefinitely.
for (const [kind, start, steer, duration] of [
  ['parked', 150, 'KeyA', 30],
  ['traffic', 130, 'KeyD', 20],
]) {
  test('holding W carries the player past a ' + kind + ' car after impact', () => {
    const j = make(loft, 0);
    j.vehicle();
    j.input.keys.add('KeyW');
    let x, tick;
    for (let i = 0; i < 420; i++) {
      if (i === start) j.input.keys.add(steer);
      if (i === start + duration) j.input.keys.delete(steer);
      step(j);
      if (j.impact && tick === undefined) {
        tick = i;
        x = j.pos[0];
        assert.equal(j.impact.kind, kind);
        assert.ok(j.impact.speed > 5 && j.speed > 3);
      }
      if (tick === undefined) continue;
      assert.ok(!j.waiting && !j.auto);
      if (i === tick + 60) assert.ok(x - j.pos[0] > 5, 'stuck against the bumper');
      if (i === tick + 180) assert.ok(x - j.pos[0] > 20, 'failed to clear the other car');
    }
    assert.ok(tick < 240 && j.speed > 10);
  });
}

test('a centred impact pushes a parked car without moving the shared map or another drive', () => {
  const j = make(loft, 0);
  j.vehicle();
  j.pos = [-3, 4.57];
  j.speed = 15;
  j.input.stick = [0, -1];
  const row = j.traffic.grid.parkingNear(0, 0);
  const index = row.findIndex((v) => v.x === -14.5 && v.z === 4.57);
  const struck = row[index];
  const next = row.filter((c) => c.z === struck.z && c.x < struck.x).sort((a, b) => b.x - a.x)[0];
  run(j, 30);
  assert.equal(j.impact?.kind, 'parked');
  assert.ok(j.speed > 3);
  run(j, 100);
  assert.ok(struck.x < -15.5 && j.pos[0] < struck.x - 3);
  assert.ok(struck.x - next.x > (vehicle(struck.variant).length + vehicle(next.variant).length) / 2);
  assert.equal(grid.parkingNear(0, 0)[index].x, -14.5);
  assert.equal(make(loft, 0).traffic.grid.parkingNear(0, 0)[index].x, -14.5);
  assert.ok(j.traffic.grid.parkingNear(-1, 0).includes(struck), 'position lost across tiles');
  j.reset();
  assert.equal(struck.x, -14.5);
});

test('a head-on crash pushes stopped traffic back while the driver slides past', () => {
  const j = make(loft, 0);
  j.vehicle();
  j.pos = [-107, -1.48];
  j.yaw = Math.PI / 2;
  j.speed = 15;
  j.input.keys.add('KeyW');
  for (let i = 0; i < 90 && !j.impact; i++) step(j);
  assert.equal(j.impact?.kind, 'traffic');
  const struck = j.traffic.cars.find((c) => c.z === -1.48 && Math.abs(c.x - j.impact.x) < 3);
  assert.ok(struck);
  const x = struck.x;
  run(j, 15);
  assert.ok(struck.x > x + 0.5);
  assert.equal(struck.x, -struck.progress);
  run(j, 140);
  assert.ok(j.pos[0] > x + 10 && j.speed > 10);
});

test('a high-speed bumper strike carries momentum and still permits reverse and braking', () => {
  const j = manualHit(200, 'KeyA');
  assert.equal(j.impact.kind, 'parked');
  assert.ok(j.impact.speed > 10 && j.speed > 3 && j.speed < 10);
  const start = j.pos,
    angle = j.yaw,
    id = j.impact.id;
  run(j, 18);
  assert.ok(start[0] - j.pos[0] > 0.55);
  assert.ok(Math.abs(j.yaw - angle) > 0.04);
  assert.equal(j.impact.id, id);
  j.input.keys.add('KeyS');
  run(j, 80);
  assert.ok(j.speed < -2);
  j.input.keys.clear();
  j.input.keys.add('Space');
  run(j, 90);
  assert.equal(j.impact, null);
  assert.equal(j.speed, 0);
  assert.ok(j.roadSpeed < 0.01);
});

test('sideswiping a moving car keeps momentum along the lane', () => {
  const j = manualHit(221, 'KeyD', 0.5);
  assert.equal(j.impact.kind, 'traffic');
  assert.ok(j.impact.speed > 1 && j.impact.speed < 6);
  assert.ok(j.speed > 10);
  const x = j.pos[0];
  run(j, 10);
  assert.ok(x - j.pos[0] > 1);
  j.vehicle();
  assert.equal(j.impact, null);
  assert.equal(j.roadSpeed, 0);
});

test('curbs deflect a glancing hit and reset clears the skid', () => {
  const j = manualHit(181, 'KeyA');
  assert.equal(j.impact.kind, 'curb');
  assert.ok(j.roadSpeed > 3);
  assert.ok(j.impact.nz < -0.95);
  run(j, 8);
  j.reset();
  assert.equal(j.impact, null);
  assert.equal(j.contactImpulse, 0);
  assert.equal(j.roadSpeed, 0);
});

test('guidance can resume beside a parked car after a crash and reverse', () => {
  for (const [frames, key, hold, reverse] of [
    [0, 'KeyA', 55, 0],
    [0, 'KeyD', 250, 160],
    [75, 'KeyD', 55, 160],
    [202, 'KeyD', 55, 0],
  ]) {
    const j = make(loft, 0);
    j.vehicle();
    j.input.keys.add('KeyW');
    run(j, frames);
    j.input.keys.add(key);
    run(j, hold);
    j.clear();
    j.input.keys.add('KeyS');
    run(j, reverse);
    j.drive();
    assert.equal(j.impact, null);
    for (let i = 0; i < 60 * 100 && j.auto; i++) step(j);
    assert.ok(j.arrived);
  }
});
