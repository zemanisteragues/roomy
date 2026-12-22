import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runnerImport } from 'vite';

const {
  module: { detour },
} = await runnerImport('./lib/v005/detour.ts');
const {
  module: { blocked, length },
} = await runnerImport('./lib/v005/site.ts');
const {
  module: { outsideBlocked },
} = await runnerImport('./lib/v005/outskirts.ts');

// Verify the path at a finer interval than either a walking or sprinting step.
function checkRoute(from, to, free) {
  const route = detour(from, to, free);
  assert.deepEqual(route[0], from);
  assert.deepEqual(route.at(-1), to);
  let distance = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i];
    const d = length(a, b),
      n = Math.ceil(d / 0.02);
    assert.ok(d > 0);
    for (let k = 0; k <= n; k++) {
      const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      assert.ok(free(p), 'path crosses an obstacle at ' + p);
    }
    distance += d;
  }
  return distance;
}

test('open paths keep both exact endpoints, including a short unsnapped step', () => {
  const a = [-3.654, 4.123],
    b = [-3.53, 4.2];
  assert.deepEqual(
    detour(a, b, () => true),
    [a, b],
  );
  assert.deepEqual(
    detour(a, a, () => true),
    [a],
  );
  assert.deepEqual(
    detour(a, b, (p) => p[0] < -3.6),
    [],
  );
  assert.deepEqual(
    detour(a, b, (p) => p[0] > -3.6),
    [],
  );
});

test('a click beyond the parked car walks around the bumper without cutting a corner', () => {
  for (const angle of [0, 0.52, 0.8, 1.72, 2.36, 3.24]) {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const clear = ([x, z]) => Math.abs(x * s - z * c) >= 2.48 || Math.abs(x * c + z * s) >= 1.32;
    const d = checkRoute([-1.65 * c, -1.65 * s], [3 * c, 3 * s], clear);
    assert.ok(d > 6 && d < 12);
  }
});

test('the alley west of Exeter connects to the Newbury sidewalk around actual building footprints', () => {
  const clear = ([x, z]) => !blocked(x, z) && !outsideBlocked(x, z);
  const from = [-60.75, -43.35],
    to = [-60.75, -7.9];
  assert.ok(!clear([-60.75, -25]));
  const d = checkRoute(from, to, clear);
  assert.ok(d > length(from, to) && d < 150);
});

test('a sealed courtyard cannot be exited by stepping diagonally between walls', () => {
  const clear = ([x, z]) => {
    const r = Math.max(Math.abs(x), Math.abs(z));
    return r < 1.8 || r > 2.4;
  };
  assert.deepEqual(detour([0, 0], [4, 4], clear), []);
});

test('search work stays bounded even on an infinite wall', () => {
  for (const [distance, budget] of [
    [1, 12002],
    [24, 48002],
  ]) {
    let calls = 0;
    const route = detour([-distance, 0], [distance, 0], ([x]) => {
      calls++;
      return Math.abs(x) > 0.35;
    });
    assert.deepEqual(route, []);
    assert.ok(calls <= budget, String(calls));
  }
});
