import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { atlasLayout },
} = await runnerImport('./lib/v007/atlas.ts');

test('nearby homes share a pin until zoomed in and the player stays visible', () => {
  const homes = [
    { id: 'a', door: [0, 0] },
    { id: 'b', door: [55, 0] },
    { id: 'c', door: [0, 0] },
  ];
  const draw = (unit) => atlasLayout([0, 0], unit, 390, 354, [0, 0], homes, [], [], []);
  const all = draw(25);
  assert.deepEqual(
    all.pins.map((p) => p.ids),
    [['a', 'b', 'c']],
  );
  assert.ok(all.pins[0].y <= 177 - 33);
  const closer = draw(1);
  assert.deepEqual(
    closer.pins.map((p) => p.ids),
    [['a', 'c'], ['b']],
  );
  assert.deepEqual(closer.pins[1].door, [55, 0]);
});

test('map labels avoid home pins, controls, the viewport edge and duplicate district names', () => {
  const places = [
    { name: 'Top', pos: [-100, -160] },
    { name: 'Harbor', pos: [0, -161] },
    { name: 'Under zoom buttons', pos: [170, 90] },
    { name: 'Selected house', pos: [0, -20] },
  ];
  const view = atlasLayout([0, 0], 1, 390, 354, [110, -100], [{ id: 'house', door: [0, 0] }], [], places, [
    ['HARBOR', -60, -50],
    ['BLOCKED', 0, -19],
    ['SOUTH END', -85, 110],
  ]);
  assert.deepEqual(
    view.places.map((p) => p.name),
    ['Harbor'],
  );
  assert.ok(view.places[0].dy > 0);
  assert.deepEqual(
    view.names.map((n) => n[0]),
    ['SOUTH END'],
  );
});
