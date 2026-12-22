import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, Raycaster, Vector3 } from 'three';
import { runnerImport } from 'vite';

const {
  module: { cabin, door, halfDoor, hall, lobby, sides },
} = await runnerImport('./components/v002/interior/geometry.ts');

// Probe the actual batched triangles. Two different faces at the nearest
// depth can alternate as the camera moves, even within a single material.
function checkSurface(parts, from, direction) {
  const meshes = parts.map(({ geometry }) => new Mesh(geometry));
  const ray = new Raycaster(new Vector3(...from), new Vector3(...direction));
  const [first, next] = ray.intersectObjects(meshes);
  assert.ok(first, 'Missing trim seen from ' + from);
  assert.ok(!next || next.distance - first.distance > 0.0001, 'Overlapping trim at ' + first.point.toArray());
}

test('v003 lift and apartment frame corners have a single visible finish', () => {
  const ground = lobby();
  const upper = hall();
  const car = cabin();
  for (const landing of [ground, upper]) {
    for (const s of sides) {
      checkSurface(landing, [s * 1.163, 2.59, -8], [0, 0, -1]);
      checkSurface([...landing, ...car], [0, 1.42, -10.037], [s, 0, 0]);
    }
    checkSurface([...landing, ...car], [0.13, 1.6, -10.037], [0, 1, 0]);
  }
  for (const s of sides) checkSurface(upper, [s * 0.844, 2.49, -8], [0, 0, 1]);
});

test('v003 closed lift door inlays meet the kick plate without sharing its surface', () => {
  for (const s of sides) {
    const leaf = door('lift', s);
    for (const direction of sides)
      for (const inset of [0.095, 0.076])
        checkSurface(leaf, [s * (halfDoor.lift - inset), 0.08, -10 - direction], [0, 0, direction]);
  }
});
