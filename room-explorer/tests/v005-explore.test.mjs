import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
const load = async (file) => (await runnerImport('./lib/v005/' + file + '.ts')).module;
const { Journey, start } = await load('journey');
const { demos, frontOf, blocked, grid, length, fronts } = await load('site');
const { WalkCamera } = await load('chase');
const { contact } = await load('handling');
const { halfWidth, halfLength } = await load('traffic');
const homes = demos(JSON.parse(readFileSync(new URL('../public/rebuilt/index.json', import.meta.url))));
const make = () => new Journey(homes[0]);
function tick(j, frames) {
  for (let i = 0; i < frames; i++) j.advance();
}
function walkTo(j, destination) {
  assert.equal(j.go(destination), true);
  for (let t = 0; j.path.length && t < 1500; t++) j.advance();
  assert.ok(length(j.pos, destination) < 0.05);
}

test('third person follows behind, the eye stays outside facades and the camera switch preserves pose', () => {
  const j = make(),
    camera = new WalkCamera();
  assert.ok(j.thirdPerson);
  const follow = () => camera.follow(...j.pos, j.yaw, 0, false, 1 / 60);
  assert.ok(follow().show);
  for (const { step } of [...fronts.values()].filter((_, k) => k % 81 === 0)) {
    j.pos = step;
    for (let i = 0; i < 24; i++) {
      j.yaw = (i * Math.PI) / 12;
      const eye = follow();
      assert.ok(!blocked(eye.x, eye.z, 0.05), 'camera clipped at ' + step);
    }
  }
  j.reset();
  j.camera();
  assert.ok(!j.thirdPerson);
  assert.deepEqual(j.pos, start);
  j.camera();
  assert.ok(j.thirdPerson);
});

test('car crosses a real Newbury curb at speed, then collides with masonry, not the street edge', () => {
  const j = make();
  j.vehicle();
  assert.ok(!j.offRoad);
  j.input.keys.add('KeyW');
  tick(j, 176);
  j.input.keys.add('KeyA');
  tick(j, 45);
  j.input.keys.delete('KeyA');
  tick(j, 62);
  assert.ok(j.offRoad && j.pos[1] > 9.5 && j.speed > 13);
  assert.equal(j.impact, null);
  assert.equal(grid.groundLevel(...j.pos), 0.14);
  let wall = false;
  for (let i = 0; i < 130; i++) {
    j.advance();
    if (j.impact?.kind === 'solid') wall = true;
    const s = Math.sin(j.yaw),
      c = Math.cos(j.yaw);
    for (const side of [-halfWidth, halfWidth]) {
      for (const end of [-halfLength, halfLength]) {
        assert.ok(
          !blocked(j.pos[0] + side * c + end * s, j.pos[1] + side * s - end * c, 0),
          'corner inside wall',
        );
      }
    }
  }
  assert.ok(wall);
});

test('on foot and in a car the same alley stays accessible, including parking and getting back in', () => {
  const j = make();
  j.sprint = true;
  walkTo(j, [-7.87, -45]);
  walkTo(j, [-27, -45]);
  const alley = j.pos;
  j.vehicle();
  assert.deepEqual(j.pos, alley);
  assert.equal(contact(j.pos, j.yaw, j.traffic), null);
  j.input.keys.add('KeyW');
  tick(j, 180);
  j.clear();
  j.input.keys.add('Space');
  tick(j, 90);
  const stopped = j.pos;
  assert.ok(j.speed === 0 && stopped[0] < -59 && j.offRoad);
  assert.equal(j.impact, null);
  j.vehicle();
  assert.ok(!j.driving && j.offRoad && length(j.pos, stopped) < 2);
  j.vehicle();
  assert.deepEqual(j.pos, stopped);
  j.input.keys.add('KeyW');
  tick(j, 240);
  assert.ok(j.pos[0] < -100 && j.offRoad && j.speed > 14);
  j.select(homes[1]);
  j.drive();
  for (let t = 0; t < 60 * 240 && j.auto; t++) j.advance();
  assert.ok(j.arrived);
});

test('fast travel clears manual and guided trips and exits onto the selected doorstep', () => {
  for (const [i, home] of homes.entries()) {
    const j = make();
    if (i === 0) j.drive();
    if (i === 1) j.vehicle();
    if (i === 2) j.walk();
    tick(j, 30);
    j.input.keys.add('KeyW');
    j.fastTravel(home);
    assert.equal(j.home.id, home.id);
    assert.equal(j.mode, 'room');
    assert.ok(j.inside && j.nav && !j.visit && !j.auto && !j.parked);
    assert.equal(j.roadSpeed, 0);
    assert.equal(j.input.keys.size, 0);
    j.leave();
    j.skip();
    assert.deepEqual(j.pos, frontOf(home).step);
    assert.ok(j.arrived && j.thirdPerson);
  }
});

test('walking avoids parked cars and trees and finds the street from behind a block', () => {
  const j = make();
  assert.equal(j.go([-14.5, -4.57]), false);
  assert.equal(j.go([-6.98, -14]), false);
  j.sprint = true;
  j.pos = [-60.75, -43.35];
  j.select(homes.find((h) => h.kind === 'house'));
  j.walk();
  assert.ok(j.auto);
  for (let i = 0; i < 15000 && j.auto; i++) j.advance();
  assert.ok(j.arrived, 'stopped at ' + j.pos);
});

test('a map placement preserves the selected home and lets us drive on the Commonwealth Mall', () => {
  const j = make();
  j.drive();
  tick(j, 60);
  j.explore([-650, -116.5]);
  assert.ok(j.offRoad && !j.auto && !j.driving && j.home === homes[0]);
  const point = j.pos;
  j.vehicle();
  assert.deepEqual(j.pos, point);
  j.input.keys.add('KeyW');
  tick(j, 180);
  assert.ok(j.offRoad && length(point, j.pos) > 20 && !j.impact);
  j.explore([-14.5, -4.57]);
  assert.ok(length(j.pos, [-14.5, -4.57]) > 1.24 && !blocked(...j.pos));
});
