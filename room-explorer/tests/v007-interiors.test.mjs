import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runnerImport } from 'vite';
const {
  module: { roomFinish },
} = await runnerImport('./lib/v007/interiors.ts');
const plans = JSON.parse(readFileSync('public/rebuilt/index.json', 'utf8'));
const plan = plans.find((p) => p.id === 'daylight');
const studio = {
  ...plan,
  wall: '#acd4e7',
  floor: '#9e9185',
  rug: '#97c7e3',
  objects: [{ label: 'bed', x: -2, z: -2, color: '#6e97c1' }],
  windows: [{ side: 0 }],
};
const dining = {
  ...plan,
  wall: '#ddd6bc',
  floor: '#706b60',
  objects: [{ label: 'table', x: 0, z: -1, color: '#bea074' }],
};

test('saved rooms use the capture palette and furniture, independent of apartment IDs and ordering', () => {
  const before = structuredClone(studio);
  const bed = roomFinish(studio, 'Living area', 'suite-original');
  const second = roomFinish({ ...studio, id: 'another', photo: '/second.jpg' }, 'Living area', 'suite-copy');
  assert.deepEqual(studio, before);
  assert.deepEqual(bed, second);
  assert.equal(bed.floor.material, 'oak');
  assert.equal(bed.shade, 'roller');
  assert.notEqual(bed.side, 0);
  const lounge = roomFinish({ ...dining, objects: [{ ...dining.objects[0], label: 'sofa' }] }, 'Living room');
  assert.equal(lounge.floor.material, 'walnut');
  assert.notEqual(bed.paint, lounge.paint);
  assert.notEqual(bed.light, lounge.light);
  assert.notEqual(bed.door, lounge.door);
  assert.notEqual(bed.treatment, lounge.treatment);
});
test('kitchens leave the wall available to joinery and distinguish dining from compact cabinetry', () => {
  const a = roomFinish(dining, 'Kitchen');
  const b = roomFinish({ ...studio, objects: [{ label: 'cabinet', color: '#d5caba' }] }, 'Kitchenette');
  assert.equal(a.side, -1);
  assert.equal(b.side, -1);
  assert.equal(a.floor.material, 'walnut');
  assert.equal(b.floor.material, 'tile');
});
test('built-in homes have distinct finishes without changing the underlying reconstruction', () => {
  const originals = structuredClone(plans);
  const homes = ['daylight', 'studio', 'loft', 'villa'].map((id) =>
    roomFinish(
      plans.find((p) => p.id === id),
      '',
      'demo-' + id,
    ),
  );
  assert.equal(new Set(homes.map((h) => h.floor.material)).size, 4);
  assert.equal(new Set(homes.map((h) => h.treatment)).size, 4);
  assert.deepEqual(plans, originals);
  const empty = roomFinish({ ...studio, objects: [], windows: [0, 1, 2, 3].map((side) => ({ side })) });
  assert.equal(empty.side, -1);
});
