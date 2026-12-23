import assert from 'node:assert/strict';
import test from 'node:test';
import { runnerImport } from 'vite';
const {
  module: { kitchenWall, joinery },
} = await runnerImport('./components/v007/Kitchen.tsx', { oxc: { jsx: { runtime: 'automatic' } } });

const unit = {
  label: 'cabinet',
  x: -1.4,
  z: -1.76,
  width: 0.9,
  depth: 0.42,
  height: 1,
  yaw: 0,
  shape: 'box',
};
const plan = {
  height: 3.06,
  boundary: [
    [-2, -2],
    [2, -2],
    [2, 2],
    [-2, 2],
  ],
  objects: [unit, { ...unit, label: 'table', x: 0, z: -0.5 }],
  windows: [],
};

test('kitchen detail needs a named kitchen with supporting furniture and a clear wall', () => {
  assert.equal(kitchenWall(plan, 'Dining room', []), undefined);
  assert.equal(kitchenWall({ ...plan, height: 2.1 }, 'Kitchen', []), undefined);
  assert.equal(kitchenWall({ ...plan, objects: [unit] }, 'Kitchen', []), undefined);
  assert.equal(
    kitchenWall({ ...plan, objects: [...plan.objects, { ...unit, label: 'counter' }] }, 'Kitchen', []),
    undefined,
  );
  assert.equal(kitchenWall({ ...plan, windows: [{ side: 0 }] }, 'Kitchen', []), undefined);
  assert.equal(kitchenWall(plan, 'Kitchen', [{ x: 0.35, z: -1.95 }]), undefined);
});

test('kitchen units fit beside the cabinet and leave the original floor geometry untouched', () => {
  const original = structuredClone(plan);
  const recess = kitchenWall(plan, 'Kitchen', []);
  assert.equal(recess.side, 0);
  assert.ok(recess.center - recess.width / 2 > unit.x + unit.width / 2);
  assert.ok(recess.center + recess.width / 2 < 2 && recess.top < plan.height);
  const pendant = { ...unit, x: 0.45, style: 'pendant', label: 'lamp', height: 0.55 };
  assert.deepEqual(kitchenWall({ ...plan, objects: [...plan.objects, pendant] }, 'Kitchen', []), recess);
  assert.deepEqual(original, plan);
});

test('a compact kitchen can infer a counter from a run of cabinets without a dining table', () => {
  const second = { ...unit, x: -0.75, z: -1.41 };
  const wall = (other) => kitchenWall({ ...plan, objects: [other, unit] }, 'Kitchen', []);
  assert.equal(wall(second).side, 0);
  assert.equal(wall({ ...second, yaw: Math.PI }), undefined);
  assert.equal(wall({ ...second, z: 0 }), undefined);
  assert.equal(wall({ ...unit }), undefined);
});

test('observed cabinet colour, storage side and dining space shape the kitchen independently', () => {
  const dark = { ...unit, color: '#6a4d32' };
  const light = { ...unit, color: '#d5caba', x: 1.4 };
  const neighbour = { ...light, x: 0.75, z: -1.41 };
  const fit = (...objects) => kitchenWall({ ...plan, objects }, 'Kitchen', []);
  const timber = fit(dark, plan.objects[1]);
  const painted = fit(light, neighbour);
  assert.equal(timber.finish, 'timber');
  assert.equal(painted.finish, 'paint');
  assert.notEqual(timber.color, painted.color);
  assert.ok(timber.sink < 0 && painted.sink > 0);
  assert.equal(timber.compact, false);
  assert.equal(painted.compact, true);
  const eatIn = fit(light, plan.objects[1]);
  assert.equal(eatIn.finish, painted.finish);
  assert.equal(eatIn.sink, painted.sink);
  assert.equal(eatIn.compact, false);
  assert.deepEqual(painted, fit(neighbour, light));

  for (const recess of [timber, painted]) {
    const layers = joinery(recess);
    try {
      for (const { geometry } of layers) {
        geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        assert.ok(min.x >= -recess.width / 2 - 0.021 && max.x <= recess.width / 2 + 0.021);
        assert.ok(min.z >= -0.646 && max.z < 0.05, 'keep the worktop and handles inside wall clearance');
        assert.ok(max.y <= recess.top + 0.015);
      }
      const appliances = layers.find((l) => l.finish === 'screen').geometry.boundingBox;
      assert.equal(appliances.max.y > 1.55, recess.compact, 'only the compact layout has a microwave');
      assert.ok(recess.sink > 0 ? appliances.max.x < 0 : appliances.min.x > 0, 'range opposite sink');
    } finally {
      for (const { geometry } of layers) geometry.dispose();
    }
  }
});

test('a monitor and chair suggest a workstation only when the space is clear', async () => {
  const {
    module: { workstation },
  } = await runnerImport('./components/v001/furniture/decor.ts');
  const screen = { ...unit, label: 'tv', width: 0.72, height: 1.32, depth: 0.33 };
  const chair = { ...unit, label: 'chair', x: -1.55, z: -0.42 };
  assert.ok(workstation(screen, [screen, chair]));
  assert.ok(!workstation({ ...screen, style: 'mounted' }, [chair]));
  assert.ok(!workstation(screen, [{ ...chair, x: 1 }]));
  assert.ok(!workstation(screen, [chair, { ...chair, label: 'desk', z: -1.2 }]));
  assert.ok(workstation({ ...screen, yaw: Math.PI / 2 }, [{ ...chair, x: 0, z: -1.76 }]));
});
