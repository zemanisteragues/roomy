import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { parseLook, trackMouse },
} = await runnerImport('./components/v007/useMouseLook.ts');

function setup(t, options) {
  const doc = Object.assign(new EventTarget(), { defaultView: new EventTarget() });
  const view = Object.assign(new EventTarget(), { ownerDocument: doc, clientHeight: 720 });
  const paused = { current: false };
  const j = { mode: 'walk', input: { turn: 0, tilt: 0 }, path: [], nav: { route: [] } };
  const stop = trackMouse(view, j, paused, options);
  t.after(stop);
  const move = (clientX, clientY, options) =>
    view.dispatchEvent(
      Object.assign(new Event('pointermove'), { pointerType: 'mouse', clientX, clientY, ...options }),
    );
  const relative = (movementX, movementY) =>
    doc.dispatchEvent(Object.assign(new Event('mousemove'), { movementX, movementY }));
  return { doc, view, paused, j, move, relative, stop };
}

test('free mouse strokes face right and up in the street, lift and apartment without a button', (t) => {
  const { move, j } = setup(t);
  for (const mode of ['walk', 'visit', 'room']) {
    j.mode = mode;
    j.input = { turn: 0, tilt: 0 };
    move(300, 300);
    assert.deepEqual(j.input, { turn: 0, tilt: 0 });
    move(400, 275);
    assert.equal(j.input.turn, 100 * (1.79 / 720));
    assert.equal(j.input.tilt, 25 * (1.79 / 720));
  }
});

test('UI, Alt, touch, drag and pause do not inject rotation when returning to the scene', (t) => {
  const { move, view, doc, j, paused } = setup(t);
  move(100, 100);
  view.dispatchEvent(new Event('pointerleave'));
  move(720, 650);
  view.dispatchEvent(new Event('pointerdown'));
  move(620, 280, { buttons: 1 });
  move(600, 350);
  for (const options of [{ altKey: true }, { pointerType: 'touch' }, { pointerType: 'pen' }]) {
    move(100, 100, options);
    move(630, 410);
  }
  paused.current = true;
  move(1020, 180);
  paused.current = false;
  move(230, 120);
  doc.defaultView.dispatchEvent(new Event('blur'));
  move(700, 600);
  assert.deepEqual(j.input, { turn: 0, tilt: 0 });
});

test('hover cannot steer a car, pan a 360 photo, or interrupt a tap route', (t) => {
  const { move, j } = setup(t);
  const stroke = () => {
    move(400, 180);
    move(580, 250);
  };
  for (const mode of ['drive', 'photo']) {
    j.mode = mode;
    stroke();
  }
  j.mode = 'walk';
  j.path = [[3, 5]];
  stroke();
  j.mode = 'room';
  j.path = [];
  j.nav.route = [[2, 1]];
  stroke();
  j.nav.route = [];
  j.doorTarget = {};
  stroke();
  assert.deepEqual(j.input, { turn: 0, tilt: 0 });
});

test('locked look applies relative motion once and releases without a cursor jump', (t) => {
  const { move, relative, doc, view, j, stop } = setup(t);
  move(40, 50);
  doc.pointerLockElement = view;
  doc.dispatchEvent(new Event('pointerlockchange'));
  move(0, 0);
  move(450, 250);
  relative(-36, 4);
  doc.pointerLockElement = null;
  doc.dispatchEvent(new Event('pointerlockchange'));
  move(480, 300);
  relative(500, 500);
  stop();
  move(50, 360);
  assert.deepEqual(j.input, { turn: -36 * (1.79 / 720), tilt: -4 * (1.79 / 720) });
});

test('mouse settings reject damaged or out-of-range saved preferences', () => {
  for (const data of [null, 'null', '{', '{"sensitivity":-2,"invert":"false"}', '{"sensitivity":3}']) {
    assert.deepEqual(parseLook(data), { sensitivity: 1, invert: false });
  }
});

test('sensitivity and vertical inversion apply equally before and after capture', (t) => {
  const { move, j, doc, view, relative } = setup(t, parseLook('{"sensitivity":0.5,"invert":true}'));
  move(100, 100);
  move(120, 140);
  const expected = { turn: 10 * (1.79 / 720), tilt: 20 * (1.79 / 720) };
  assert.deepEqual(j.input, expected);
  j.input = { turn: 0, tilt: 0 };
  doc.pointerLockElement = view;
  relative(20, 40);
  assert.deepEqual(j.input, expected);
});
