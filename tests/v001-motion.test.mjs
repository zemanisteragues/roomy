import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

const {
  module: { Motion, footprint, reachableArea },
} = await runnerImport('./lib/v001/motion.ts');
const {
  module: { newInput },
} = await runnerImport('./lib/navigation.ts');

const boundary = [
  [-3, -3],
  [3, -3],
  [3, 3],
  [-3, 3],
];
const table = { x: 0, z: 0, width: 2, depth: 1, yaw: 0, shape: 'box', solid: true };
const room = (objects = [], spawn = [0, 2]) => new Motion({ boundary, objects, spawn, heading: 0 });
const near = (actual, expected, error = 0.001) =>
  assert.ok(Math.abs(actual - expected) < error, actual + ' expected near ' + expected);
function stepFor(nav, input, frames, mode = 'walk') {
  for (let i = 0; i < frames; i++) {
    nav.advance(input, mode);
    assert.ok(nav.isFree(nav.pose.x, nav.pose.z), 'pose should always have clearance');
  }
}

test('v001 follows an unobstructed path through a rug and walks around a table to the back wall', () => {
  const nav = room([table, { ...table, solid: false, z: 1.2, width: 6 }]);
  assert.ok(nav.goTo(0, 1));
  assert.deepEqual(nav.route, [[0, 1]]);
  stepFor(nav, newInput(), 100);
  near(nav.pose.z, 1);
  assert.ok(nav.goTo(0, -2.5));
  assert.ok(nav.route.some(([x]) => Math.abs(x) > 1.2));
  let crossedBehind = false;
  for (let i = 0; i < 350; i++) {
    nav.advance(newInput(), 'walk');
    const { x, z } = nav.pose;
    const gap = Math.hypot(Math.max(Math.abs(x) - 1, 0), Math.max(Math.abs(z) - 0.5, 0));
    assert.ok(gap >= 0.21999);
    if (z < -0.5) crossedBehind = true;
  }
  assert.ok(crossedBehind);
  assert.equal(nav.route.length, 0);
  near(nav.pose.x, 0);
  near(nav.pose.z, -2.5);
  near(nav.pose.speed, 0);
});

test('v001 cannot cross a partition. Area only counts floor in the spawn component', () => {
  const divider = { ...table, width: 6, z: 0.5 };
  const nav = room([divider]);
  assert.equal(nav.goTo(0, -1), false);
  const keys = newInput();
  keys.keys.add('KeyW');
  stepFor(nav, keys, 500);
  near(nav.pose.z, 1.22);
  const area = reachableArea(boundary, [divider], 0.22, [0, 2]);
  const other = reachableArea(boundary.slice().reverse(), [divider], 0.22, [0, -2]);
  near(area, 5.56 * 1.56, 0.4);
  near(other, 5.56 * 2.56, 0.4);
  assert.ok(other > area);
  near(reachableArea(boundary, [], 0.285), 5.43 ** 2, 0.5);
});

test('v001 resolves rotated boxes in Three coordinates and slides along the surface', () => {
  const rotated = { ...table, yaw: Math.PI / 4, width: 4 };
  const nav = room([rotated]);
  assert.equal(nav.isFree(1, -1), false);
  assert.equal(nav.isFree(1, 1), true);
  const input = newInput();
  input.keys.add('KeyW');
  stepFor(nav, input, 75);
  assert.ok(nav.pose.x > 0.25);
  near((nav.pose.x + nav.pose.z) / Math.SQRT2, 0.72);
});

test('v001 ellipse and curved sofa preserve open floor in the middle', () => {
  const sofa = { ...table, z: -1, width: 2 * Math.PI, depth: 0.8, style: 'arc', arc: Math.PI };
  const nav = room([sofa]);
  assert.ok(nav.isFree(0, 1));
  assert.ok(!nav.isFree(0, -1));
  assert.ok(!nav.isFree(2, 1));
  assert.ok(!nav.isFree(-2, 1));
  assert.ok(footprint(sofa).length > 40);
  assert.ok(nav.goTo(0, -2));
  stepFor(nav, newInput(), 600);
  near(nav.pose.z, -2);
  const ellipse = room([{ ...table, shape: 'ellipse' }]);
  assert.ok(ellipse.isFree(1, 0.63));
  assert.equal(ellipse.isFree(1.1, 0), false);
  assert.ok(ellipse.goTo(0, -1.8));
  stepFor(ellipse, newInput(), 360);
  near(ellipse.pose.z, -1.8);
});

test('v001 manual touch cancels a click route. Reset clears momentum and returns to an open spawn', () => {
  const nav = room([table], [0, 0]);
  const start = [nav.pose.x, nav.pose.z];
  assert.ok(nav.isFree(...start));
  const input = newInput();
  input.target = [-2, 2];
  nav.advance(input, 'walk');
  assert.ok(nav.route.length > 0 && !input.target);
  input.stick = [1, 0];
  stepFor(nav, input, 50);
  assert.equal(nav.route.length, 0);
  assert.ok(nav.pose.x - start[0] > 0.8);
  input.reset = true;
  stepFor(nav, input, 10);
  near(nav.pose.x, start[0]);
  near(nav.pose.z, start[1]);
  assert.equal(nav.goTo(Infinity, 0), false);
});

test('v001 car changes radius, stops at furniture and keeps the camera clear of walls and tables', () => {
  const nav = room([table], [0, 0.74]);
  const input = newInput();
  nav.advance(input, 'drive');
  assert.ok(nav.pose.z > 0.81);
  input.keys.add('KeyW');
  stepFor(nav, input, 100, 'drive');
  near(nav.pose.z, 0.815);
  near(nav.chaseDistance(1.2), 1.2);
  input.keys.clear();
  input.turn = Math.PI;
  nav.advance(input, 'drive');
  near(nav.chaseDistance(1.2), 0.24, 0.01);
  assert.equal(nav.goTo(0, -1), false);
  const drive = room();
  near(drive.chaseDistance(3), 0.925);
  input.keys = new Set(['KeyW', 'KeyD']);
  stepFor(drive, input, 35, 'drive');
  assert.ok(drive.pose.x > 0.1 && drive.pose.yaw > 0.5);
  input.keys = new Set(['Space']);
  stepFor(drive, input, 14, 'drive');
  assert.ok(drive.pose.speed < 0.01);
  input.keys = new Set(['KeyS']);
  stepFor(drive, input, 30, 'drive');
  assert.ok(drive.motion.speed < -0.5);
});

test('v001 click from an edge reaches a rounded object without ever entering it', () => {
  const nav = room([{ ...table, shape: 'ellipse' }]);
  const input = newInput();
  input.keys.add('KeyS');
  stepFor(nav, input, 100);
  near(nav.pose.z, 2.78);
  assert.ok(nav.goTo(0.83, 0.02));
  input.keys.clear();
  stepFor(nav, input, 300);
  assert.ok(Math.hypot(nav.pose.x - 0.83, nav.pose.z - 0.02) < 0.55);
  assert.equal(nav.route.length, 0);
});

test('v001 hiding furniture preserves position, restoring it underfoot returns to open floor', () => {
  const nav = room([table]);
  const input = newInput();
  const original = nav.plan;
  input.keys.add('KeyA');
  stepFor(nav, input, 19);
  const x = nav.pose.x;
  nav.updatePlan({ ...original, objects: [] });
  near(nav.pose.x, x);
  input.keys.clear();
  assert.ok(nav.goTo(0, 0));
  stepFor(nav, input, 210);
  near(nav.pose.z, 0);
  assert.ok(nav.isFree(0, 0));
  nav.updatePlan(original);
  assert.ok(!nav.isFree(0, 0));
  assert.ok(nav.isFree(nav.pose.x, nav.pose.z));
  near(nav.pose.z, 2);
});

test('v001 turning the camera by hand interrupts automatic route following', () => {
  const nav = room();
  const input = newInput();
  assert.ok(nav.goTo(2, 2));
  stepFor(nav, input, 18);
  assert.ok(nav.pose.yaw > 0.22);
  input.turn = -0.3;
  nav.advance(input, 'walk');
  const yaw = nav.pose.yaw;
  stepFor(nav, input, 30);
  near(nav.pose.yaw, yaw);
});
