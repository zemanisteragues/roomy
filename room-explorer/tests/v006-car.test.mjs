import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { runnerImport } from 'vite';

const {
  module: { grandTourer, alloy },
} = await runnerImport('./components/v006/vehicle/body.ts');
const {
  module: { updateFinish },
} = await runnerImport('./components/v006/vehicle/finish.ts');
const {
  module: { halfLength, halfWidth },
} = await runnerImport('./lib/v005/traffic.ts');

test('Boston GT and wheel contacts fit the driving collision envelope', () => {
  const { shell, track, axle, radius } = grandTourer();
  const wheel = alloy();
  shell.computeBoundingBox();
  wheel.computeBoundingBox();
  const { min, max } = shell.boundingBox;
  assert.ok(min.x >= -halfWidth && max.x <= halfWidth);
  assert.ok(min.z >= -halfLength && max.z <= halfLength);
  assert.ok(min.y > 0);
  assert.equal(radius + radius * wheel.boundingBox.min.y, 0);
  assert.ok(track + radius * wheel.boundingBox.max.x < halfWidth);
  assert.ok(axle + radius < halfLength);
  for (const geo of [shell, wheel]) {
    for (const attr of Object.values(geo.attributes)) assert.ok(attr.array.every(Number.isFinite));
    geo.dispose();
  }
});

test('the rear window receives exterior light and brake circuits are separate', () => {
  const { shell } = grandTourer();
  const { finish, position, normal } = shell.attributes;
  const lamps = new Set();
  let glass = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const channel = finish.getZ(i);
    if (channel === -2 && Math.abs(x) < 0.56 && z > 0.7) {
      assert.ok(normal.getY(i) > 0 && normal.getZ(i) > 0, 'Rear glass shadow bias points into the car');
      glass++;
    }
    if (channel >= 2) {
      assert.ok(z > 0);
      lamps.add(y > 1 ? 'high stop' : (x < 0 ? 'left ' : 'right ') + channel);
    }
  }
  assert.ok(glass > 0);
  assert.deepEqual(
    lamps,
    new Set(['left 2', 'right 2', 'left 3', 'right 3', 'left 4', 'right 4', 'high stop']),
  );
  shell.dispose();
});

test('cruising cannot flash the brake lamps, and reflections follow signed travel', () => {
  const state = new Vector3();
  for (let i = 0; i < 150; i++) {
    updateFinish(state, false, i % 2 ? 15 : 14.94, 0.22, 1 / 60);
    assert.equal(state.x, 0);
    assert.equal(state.y, 0);
  }
  const phase = state.z;
  updateFinish(state, true, 0, 0, 0.12);
  assert.ok(state.x > 0.9 && state.z === phase);
  updateFinish(state, false, -1, -0.2, 0.2);
  assert.ok(state.x < 0.01 && state.y > 0.9 && state.z < phase);
});
