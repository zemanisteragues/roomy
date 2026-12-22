import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
const {
  module: { Navigation, physicsReady, clearance, newInput, deg },
} = await runnerImport('./lib/navigation.ts');
const spaces = JSON.parse(readFileSync('public/scenes/index.json'));
await physicsReady();

for (const { room, title, heading } of spaces) {
  test(title + ' has working wall collisions and reset', () => {
    const nav = new Navigation(room, heading * deg);
    const input = newInput();
    const extent = clearance(room.boundary, 0, 0, heading * deg);
    input.keys.add('KeyW');
    for (let i = 0; i < 16; i++) nav.advance(input, 'walk');
    assert.ok(Math.hypot(nav.pose.x, nav.pose.z) > (room.panorama ? 0.1 : 0.04));
    for (let i = 0; i < 360; i++) nav.advance(input, 'walk');
    const { x, z } = nav.pose;
    assert.ok(Number.isFinite(extent));
    assert.ok(Math.hypot(x, z) < clearance(room.boundary, 0, 0, Math.atan2(x, -z)));
    input.reset = true;
    nav.advance(input, 'walk');
    assert.equal(nav.pose.z, 0);
    nav.dispose();
  });
}
test('car steers, reverses and brakes', () => {
  const nav = new Navigation(spaces.find((s) => s.id === 'passage').room, 0),
    input = newInput();
  input.keys = new Set(['KeyW', 'KeyD']);
  for (let i = 0; i < 30; i++) nav.advance(input, 'drive');
  assert.ok(nav.pose.x > 0.05 && nav.pose.z < -0.23 && nav.pose.yaw > 0.3);
  input.keys = new Set(['Space']);
  for (let i = 0; i < 12; i++) nav.advance(input, 'drive');
  assert.ok(nav.pose.speed < 0.01);
  input.keys = new Set(['KeyS']);
  for (let i = 0; i < 24; i++) nav.advance(input, 'drive');
  assert.ok(nav.motion.speed < -0.4);
  nav.dispose();
});
