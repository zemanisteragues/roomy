import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runnerImport } from 'vite';
const {
  module: { Journey },
} = await runnerImport('./lib/v005/journey.ts');
const {
  module: { approachPoint, doorDepth, sill },
} = await runnerImport('./lib/v007/suite.ts');
const {
  module: { tiles },
} = await runnerImport('./lib/v007/tiles.ts');
const {
  module: {
    driveSampling,
    qualityScale,
    preferences,
    levels,
    profiles,
    savedQuality,
    shadows,
    setQuality,
    setup,
  },
} = await runnerImport('./lib/v007/preferences.ts');
const [villa, daylight] = JSON.parse(readFileSync('public/rebuilt/index.json', 'utf8'));
const rooms = [
  { x: 0.25, y: 0.5, parent: null, north: 0, plan: daylight, name: 'Living' },
  { x: 0.75, y: 0.35, parent: 0, north: 0, plan: villa, name: 'Sunroom' },
];

function enterSuite(plan = daylight) {
  const j = new Journey({
    id: 'suite',
    buildingId: 'b99154',
    kind: 'apartment',
    floor: 7,
    plan,
    layout: { rooms: [{ ...rooms[0], plan }, rooms[1]] },
  });
  j.fastTravel();
  assert.equal(j.mode, 'room');
  return j;
}

function partitionedPlan(depth) {
  return {
    ...daylight,
    boundary: [
      [-4, -3],
      [4, -3],
      [4, 3],
      [-4, 3],
    ],
    spawn: [-2, 0],
    windows: [],
    objects: [{ x: 0, z: 0, yaw: 0, width: 0.5, depth, solid: true, shape: 'box' }],
  };
}

function lateral(door, pose) {
  return (pose.x - door.x) * Math.cos(door.yaw) + (pose.z - door.z) * Math.sin(door.yaw);
}

test('walking across the sill preserves a diagonal stride and backing up retraces the doorway', () => {
  const j = enterSuite();
  const [first] = j.portals;
  const [x, z] = approachPoint(first, 0.42);
  const pitch = -0.31,
    angle = 0.06;
  Object.assign(j.nav.pose, {
    x: x + 0.13 * Math.cos(first.yaw),
    z: z + 0.13 * Math.sin(first.yaw),
    yaw: first.yaw + angle,
    pitch,
  });
  for (const [key, to] of [
    ['KeyW', 1],
    ['KeyS', 0],
  ]) {
    const outgoing = j.nav;
    const [door] = j.portals;
    assert.equal(door.to, to);
    j.input.keys.add(key);
    j.advance();
    assert.equal(j.nav, outgoing, 'approaching a door must not jump to the next room');
    for (let tick = 0; tick < 90 && j.nav === outgoing; tick++) {
      assert.ok(doorDepth(door, outgoing.pose) > -sill / 2);
      assert.ok(outgoing.isFree(outgoing.pose.x, outgoing.pose.z));
      j.advance();
    }
    assert.equal(j.roomIndex, to);
    assert.equal(j.nav.plan.id, rooms[to].plan.id);
    const [entry] = j.portals;
    const pose = j.nav.pose;
    const depth = doorDepth(door, outgoing.pose);
    assert.ok(depth <= -sill / 2 && depth > -sill, 'cross at the sill midpoint');
    assert.ok(Math.abs(doorDepth(entry, pose) + depth + sill) < 1e-6, 'continuous depth');
    // The return doorway faces the other way, so its lateral axis reverses.
    assert.ok(Math.abs(lateral(door, outgoing.pose)) > 0.1);
    assert.ok(Math.abs(lateral(entry, pose) + lateral(door, outgoing.pose)) < 1e-6);
    assert.ok(Math.cos(pose.yaw - entry.yaw - angle - (to === 1 ? Math.PI : 0)) > 0.99999);
    assert.equal(pose.pitch, pitch);
    assert.equal(pose.speed, outgoing.pose.speed);
    assert.ok(j.input.keys.has(key));
    for (let tick = 0; tick < 14; tick++) {
      j.advance();
      assert.equal(j.roomIndex, to);
      assert.ok(pose.speed > 1.5, 'keep walking without a second acceleration');
      assert.ok(j.nav.isFree(pose.x, pose.z));
    }
    assert.ok(doorDepth(entry, pose) > 0.28, 'clear the jamb on the same held input');
    j.input.keys.delete(key);
  }
});

test('restoring saved object corrections at a threshold preserves the crossing pose', () => {
  const j = enterSuite();
  const [door] = j.portals;
  const [x, z] = approachPoint(door, 0.35);
  Object.assign(j.nav.pose, { x, z, yaw: door.yaw });
  j.input.keys.add('KeyW');
  for (let tick = 0; tick < 80 && j.roomIndex === 0; tick++) j.advance();
  assert.equal(j.roomIndex, 1);
  const arrival = { ...j.nav.pose };
  assert.ok(doorDepth(j.portals[0], arrival) < 0);
  const plan = j.nav.plan;
  j.nav.updatePlan({ ...plan, objects: plan.objects.slice(1) });
  j.refreshDoors();
  assert.deepEqual(j.nav.pose, arrival);
  for (let tick = 0; tick < 25; tick++) j.advance();
  assert.ok(doorDepth(j.portals[0], j.nav.pose) > 0.5);
});

test('the wall beside the opening still stops the player and a touch stick can cross the sill', () => {
  const j = enterSuite();
  const [door] = j.portals;
  const [x, z] = approachPoint(door, 0.42);
  Object.assign(j.nav.pose, {
    x: x + 0.6 * Math.cos(door.yaw),
    z: z + 0.6 * Math.sin(door.yaw),
    yaw: door.yaw,
  });
  j.input.stick = [0, -1];
  for (let tick = 0; tick < 50; tick++) j.advance();
  assert.equal(j.roomIndex, 0);
  assert.ok(doorDepth(door, j.nav.pose) > 0.2);
  Object.assign(j.nav.pose, { x, z });
  for (let tick = 0; tick < 45; tick++) j.advance();
  assert.equal(j.roomIndex, 1);
  assert.deepEqual(j.input.stick, [0, -1]);
  assert.ok(doorDepth(j.portals[0], j.nav.pose) > 0.3);
});

test('the floor plan can still switch rooms from a photo and exit a linked home', () => {
  const j = enterSuite();
  j.switchRoom(1);
  j.photo();
  j.switchRoom(0);
  assert.equal(j.mode, 'room');
  assert.equal(j.home.plan.id, 'daylight');
  j.switchRoom(4);
  assert.equal(j.roomIndex, 0);
  j.leave();
  j.skip();
  assert.equal(j.mode, 'walk');
});

test('selecting a door walks the collision route in both directions and enters facing into the room', () => {
  const j = enterSuite(partitionedPlan(4));
  for (const to of [1, 0]) {
    const from = j.roomIndex;
    const door = j.portals.find((p) => p.to === to);
    assert.ok(door);
    const nav = j.nav;
    const { x, z } = nav.pose;
    assert.ok(j.useDoor(door));
    assert.ok(nav.route.length > 0);
    if (from === 0) assert.ok(nav.route.length > 1, 'route around the partition');
    for (let tick = 0; tick < 900 && j.roomIndex === from; tick++) {
      j.advance();
      assert.ok(nav.isFree(nav.pose.x, nav.pose.z));
    }
    assert.ok(Math.hypot(nav.pose.x - x, nav.pose.z - z) > 0.1, 'walk before crossing');
    assert.equal(j.roomIndex, to);
    assert.equal(j.mode, 'room');
    assert.equal(j.doorTarget, null);
    assert.equal(j.nav.plan.id, rooms[to].plan.id);
    const back = j.portals.find((p) => p.to === from);
    // A tap continues a short distance into the destination after the
    // collision plan changes. Let the player finish before tapping back.
    for (let tick = 0; tick < 120 && j.nav.route.length; tick++) j.advance();
    assert.equal(j.nav.route.length, 0);
    const pose = j.nav.pose;
    assert.ok(doorDepth(back, pose) > 0.3);
    assert.ok(j.nav.isFree(pose.x, pose.z));
    assert.ok(Math.hypot(back.x - pose.x, back.z - pose.z) < 1);
    assert.ok(Math.cos(back.yaw - pose.yaw) < 0);
    assert.equal(j.useDoor(door), false, 'ignore stale taps from the previous room');
  }
});

test('manual movement and looking cancel a tapped door before arrival', () => {
  const j = enterSuite();
  for (const interrupt of [
    () => j.input.keys.add('KeyA'),
    () => (j.input.stick = [0.8, 0]),
    () => (j.input.turn = 0.3),
  ]) {
    assert.ok(j.useDoor(j.portals[0]));
    j.advance();
    interrupt();
    j.advance();
    assert.equal(j.doorTarget, null);
    assert.equal(j.nav.route.length, 0);
    j.clear();
  }
  for (let tick = 0; tick < 360; tick++) j.advance();
  assert.equal(j.roomIndex, 0);
  assert.equal(j.mode, 'room');
});

test('E stays in the home when looking away, returns from a photo and uses a facing door', () => {
  const j = enterSuite();
  const [door] = j.portals;
  Object.assign(j.nav.pose, {
    x: door.x - 0.65 * Math.sin(door.yaw),
    z: door.z + 0.65 * Math.cos(door.yaw),
    yaw: door.yaw + Math.PI,
  });
  j.action();
  assert.equal(j.mode, 'room');
  assert.equal(j.doorTarget, null);
  j.nav.pose.yaw = door.yaw;
  j.photo();
  assert.equal(j.useDoor(door), false);
  j.action();
  assert.equal(j.mode, 'room');
  assert.equal(j.doorTarget, null);
  j.action();
  assert.equal(j.doorTarget, door);
  for (let tick = 0; tick < 120 && j.roomIndex === 0; tick++) j.advance();
  assert.equal(j.roomIndex, 1);
  assert.equal(j.visit, null);
});

test('a wall of furniture disqualifies clear door approaches disconnected from the spawn', () => {
  const j = enterSuite(partitionedPlan(6));
  // The destination lies east on the plan. The east wall has plenty of
  // clearance, but there is no path around the partition.
  assert.ok(j.nav.isFree(3.55, 0));
  assert.equal(j.nav.canReach(3.55, 0), false);
  assert.ok(j.portals[0].x < 0);
  assert.ok(j.useDoor(j.portals[0]));
  for (let tick = 0; tick < 480 && j.roomIndex === 0; tick++) {
    assert.ok(j.nav.pose.x < 0);
    j.advance();
  }
  assert.equal(j.roomIndex, 1);
});

test('tile residency is bounded and abandoned requests cannot overwrite the new block', async () => {
  const seen = [];
  const jobs = tiles('demo', (url, { signal }) => new Promise((resolve) => seen.push({ signal, resolve })));
  jobs.scan(3, 18);
  jobs.scan(5, 12);
  assert.equal(seen.length, 9);
  jobs.scan(-2100, 2400);
  assert.ok(seen.slice(0, 9).every((j) => j.signal.aborted));
  seen.forEach((j) => j.resolve({ ok: true, json: async () => [] }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(jobs.cells.size, 9);
  assert.ok(!jobs.cells.has('0/0'));
  assert.ok(jobs.changed());
  assert.ok(!jobs.changed());
  jobs.dispose();
  assert.equal(jobs.cells.size, 0);
});
test('Medium preserves adaptive rendering, High supersamples and Low reduces pixel work', () => {
  assert.deepEqual(levels, ['Low', 'Medium', 'High']);
  assert.equal(preferences.quality, 'Medium');
  assert.equal(qualityScale(0.76, 2200000), 0.76);
  const pixels = 1440 * 900;
  for (const q of levels) {
    preferences.quality = q;
    const scale = qualityScale(1, pixels);
    if (q === 'Medium') assert.equal(scale, 1);
    else if (q === 'Low') assert.ok(scale < 0.8);
    else assert.equal(scale, 1.25);
    if (q === 'High') assert.equal(qualityScale(1, 5350000, false, true), 1);
    if (q !== 'Medium') {
      const wide = 5120 * 2880;
      for (const touch of [false, true]) {
        const limit = q === 'Low' ? 640000 : touch ? 1850000 : 3600000;
        assert.ok(qualityScale(1, wide, touch) ** 2 * wide <= limit + 1);
      }
    }
  }
  preferences.quality = 'Medium';
});
test('quality changes shadows and shading within the GPU atlas limit', () => {
  for (const touch of [false, true]) {
    const [low, medium, high] = levels.map((q) => shadows(q, touch, 8192));
    assert.ok(low.size < medium.size && medium.size < high.size);
    assert.ok(low.range < medium.range && medium.range < high.range);
    assert.ok(low.room < medium.room && medium.room < high.room);
    assert.equal(shadows('High', touch, 2048).size, 1024);
  }
  assert.ok(profiles.Low.ao < profiles.Medium.ao && profiles.Medium.ao < profiles.High.ao);
});
test('legacy presets migrate and blocked storage still allows session changes', () => {
  for (const value of [null, 'Medium', 'Auto', 'unknown', 'toString'])
    assert.equal(savedQuality(value), 'Medium');
  assert.equal(savedQuality('Ultra'), 'High');
  for (const level of levels) assert.equal(savedQuality(level), level);
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw Error('disabled');
      },
    });
    setup();
    assert.equal(preferences.quality, 'Medium');
    assert.equal(setQuality('High'), false);
    assert.equal(preferences.quality, 'High');
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
    preferences.quality = 'Medium';
  }
});

test('High keeps full detail for brief stalls and restores supersampling after a stop or recovery', () => {
  const update = driveSampling();
  const play = (hz, seconds, moving = true, active = true) => {
    let ratio;
    for (let i = 0; i < hz * seconds; i++) ratio = update(1 / hz, true, moving, active);
    return ratio;
  };
  assert.equal(play(60, 1), 1);
  assert.equal(update(0.51, true, true, true), 1);
  assert.equal(play(35, 1), 1);
  assert.equal(play(35, 2, true, false), 1);
  assert.equal(play(35, 1), 0.8);
  assert.equal(play(30, 1, false), 0.8);
  assert.equal(play(30, 2, false), 1);
  assert.equal(play(45, 2), 0.9);
  assert.equal(play(60, 10), 1);
  assert.equal(play(30, 2), 0.8);
  assert.equal(update(0.016, false, false, true), 1);
});

test('street motion runs only while a window is in view and never catches up skipped time', () => {
  const j = enterSuite();
  const ticks = [];
  j.traffic.advance = (dt) => ticks.push(dt);
  for (const [visible, count] of [
    [false, 0],
    [true, 30],
    [false, 30],
    [true, 60],
  ]) {
    j.windowVisible = visible;
    for (let i = 0; i < 60; i++) j.advance();
    assert.equal(ticks.length, count);
  }
  assert.ok(ticks.every((t) => Math.abs(t - 1 / 30) < 1e-9));
});
