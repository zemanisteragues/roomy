import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { Motion, reachableArea },
} = await runnerImport('./lib/v001/motion.ts');
const {
  module: { newInput, step },
} = await runnerImport('./lib/navigation.ts');
const plans = JSON.parse(readFileSync(new URL('../public/rebuilt/index.json', import.meta.url), 'utf8'));

// Each furnished room has an obstacle between its spawn and this destination.
// In the villa, for example, the walk ends behind the long curved sofa.
const destinations = {
  villa: [0, -4.8],
  daylight: [0, -2], // Between the coffee table and sofa. The old path to the pendant is now clear.
  loft: [0, -3.55],
  lounge: [3, -3],
  studio: [-1.9, -2.05],
  passage: [0.8, -5],
};

// Sample the same 7 cm grid as reachableArea, including disconnected pockets.
function openArea(nav) {
  const xs = nav.plan.boundary.map(([x]) => x);
  const zs = nav.plan.boundary.map(([, z]) => z);
  const left = Math.min(...xs),
    top = Math.min(...zs);
  const width = Math.max(...xs) - left,
    depth = Math.max(...zs) - top;
  const cols = Math.ceil(width / 0.07),
    rows = Math.ceil(depth / 0.07);
  const dx = width / cols,
    dz = depth / rows;
  let count = 0;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (nav.isFree(left + (i + 0.5) * dx, top + (j + 0.5) * dz)) count++;
    }
  }
  return count * dx * dz;
}

test('v001 walks every bundled reconstruction', () => {
  assert.deepEqual(plans.map((plan) => plan.id).sort(), Object.keys(destinations).sort());
});

for (const plan of plans) {
  test(`v001 ${plan.id} reaches new floor from the real spawn`, (t) => {
    const nav = new Motion(plan);
    const original = new Motion({ ...plan, boundary: plan.previous, objects: [], spawn: [0, 0] });
    const radius = 0.22;
    const before = reachableArea(plan.previous, [], radius);
    const after = reachableArea(plan.boundary, plan.objects, radius, plan.spawn);
    const open = openArea(nav);
    t.diagnostic(
      `Reachable floor ${before.toFixed(2)} → ${after.toFixed(2)} m², open floor ~${open.toFixed(2)} m²`,
    );
    assert.ok(after > before, 'the same walker should reach more floor than in the source capture');
    assert.ok(after >= open * 0.95, 'a substantial part of the open floor is disconnected');

    const [x, z] = destinations[plan.id];
    assert.deepEqual([nav.pose.x, nav.pose.z], plan.spawn);
    assert.ok(!original.isFree(x, z), 'destination should be beyond the old walking limits');
    assert.ok(nav.isFree(x, z));
    assert.ok(nav.goTo(x, z));
    if (plan.id !== 'passage') assert.ok(nav.route.length > 1, 'expected a detour around furniture');

    const input = newInput();
    for (let i = 0; nav.route.length && i < 15 / step; i++) {
      const { x: px, z: pz } = nav.pose;
      nav.advance(input, 'walk');
      assert.ok(nav.isFree(nav.pose.x, nav.pose.z), 'walker collided with furniture or a wall');
      assert.ok(Math.hypot(nav.pose.x - px, nav.pose.z - pz) <= 2 * step, 'walker jumped');
    }
    assert.equal(nav.route.length, 0, 'walk did not complete in 15 simulated seconds');
    assert.ok(Math.hypot(nav.pose.x - x, nav.pose.z - z) < 0.01, 'walker missed the destination');
    original.dispose();
    nav.dispose();
  });
}

test('v001 hanging lights leave the floor clear in the Daylight Suite', () => {
  const plan = plans.find((p) => p.id === 'daylight');
  const nav = new Motion(plan);
  const light = plan.objects.find((o) => o.style === 'pendant');
  assert.equal(light.solid, false);
  assert.ok(nav.goTo(-3, -3));
  assert.equal(nav.route.length, 1);
  nav.dispose();
});

test('v004 hiding a table clears its floor and removes the objects resting on it', async () => {
  const {
    module: { toggleObject },
  } = await runnerImport('./lib/v001/objects.ts');
  const plan = plans.find((p) => p.id === 'loft');
  const decor = plan.objects.find(
    (o) => o.support && plan.objects.some((t) => t.id === o.support && t.label === 'table'),
  );
  const table = plan.objects.find((o) => o.id === decor.support);
  const nav = new Motion(plan);
  assert.ok(!nav.isFree(table.x, table.z));
  const hidden = toggleObject(plan, [], table.id);
  assert.ok(hidden.includes(decor.id));
  nav.updatePlan({ ...plan, objects: plan.objects.filter((o) => !hidden.includes(o.id)) });
  assert.ok(nav.isFree(table.x, table.z));
  assert.deepEqual(toggleObject(plan, hidden, decor.id), []);
  assert.deepEqual(toggleObject(plan, hidden, table.id), []);
  nav.pose.x = table.x;
  nav.pose.z = table.z;
  nav.updatePlan(plan);
  assert.ok(!nav.isFree(table.x, table.z));
  assert.ok(nav.isFree(nav.pose.x, nav.pose.z), 'restoring the table trapped the visitor');
  nav.dispose();
});
