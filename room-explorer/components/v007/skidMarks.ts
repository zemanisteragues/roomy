import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';

// Two rear-wheel ribbons share a single bounded buffer. Store joined edges
// in world space so a later deck change can't pull an old track down.
export function skidMarks() {
  const count = 256,
    lifetime = 6;
  const road = new T.BufferGeometry();
  const xyz = new T.BufferAttribute(new Float32Array(count * 12), 3).setUsage(T.DynamicDrawUsage);
  const color = new T.BufferAttribute(new Float32Array(count * 16), 4).setUsage(T.DynamicDrawUsage);
  const index: number[] = [];
  const age = new Float32Array(count).fill(lifetime);
  const strength = new Float32Array(count * 2);
  for (let i = 0; i < count * 4; i += 4) {
    index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    for (let v = i; v < i + 4; v++) color.setXYZW(v, 0.012, 0.014, 0.016, 0);
  }
  road.setIndex(index);
  road.setAttribute('position', xyz);
  road.setAttribute('color', color);
  const mesh = new T.Mesh(
    road,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  mesh.material.forceSinglePass = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  let head = 0,
    used = 0,
    life = 0;
  const wheels = [-1, 1].map((side) => ({
    side,
    left: new T.Vector3(),
    right: new T.Vector3(),
    alpha: 0,
  }));
  function print(j: Journey, dt: number, amount: number) {
    const c = Math.cos(j.yaw),
      s = Math.sin(j.yaw);
    let moved = false;
    for (const wheel of wheels) {
      if (amount < 0.025) {
        wheel.alpha = 0;
        continue;
      }
      const x = j.pos[0] + wheel.side * c * 0.81 - s * 1.38;
      const z = j.pos[1] + wheel.side * s * 0.81 + c * 1.38;
      const { left, right } = wheel;
      const dx = x - (left.x + right.x) / 2,
        dz = z - (left.z + right.z) / 2;
      const d = Math.hypot(dx, dz);
      if (wheel.alpha && d < 0.36) continue;
      if (j.campus?.offRoad([x, z])) {
        wheel.alpha = 0;
        continue;
      }
      // Use the actual track tangent. In a sideways skid the wheel's
      // heading would collapse the ribbon to a line.
      const linked = wheel.alpha > 0 && d < 2.5;
      const direction = -dz * (right.x - left.x) + dx * (right.z - left.z) < 0 ? -1 : 1;
      const u = 0.102 * (linked ? (-dz * direction) / d : c);
      const v = 0.102 * (linked ? (dx * direction) / d : s);
      const ly = j.ground(x - u, z - v) + 0.01,
        ry = j.ground(x + u, z + v) + 0.01;
      // End the stroke across a teleport or a discontinuity in road level.
      if (linked && Math.max(Math.abs(left.y - ly), Math.abs(right.y - ry)) < 0.06 + d * 0.32) {
        const i = head * 4;
        xyz.setXYZ(i, left.x, left.y, left.z);
        xyz.setXYZ(i + 1, right.x, right.y, right.z);
        xyz.setXYZ(i + 2, x - u, ly, z - v);
        xyz.setXYZ(i + 3, x + u, ry, z + v);
        strength[head * 2] = wheel.alpha;
        strength[head * 2 + 1] = amount;
        age[head] = 0;
        head = (head + 1) % count;
        used = Math.min(used + 1, count);
        life = lifetime;
        moved = true;
      }
      left.set(x - u, ly, z - v);
      right.set(x + u, ry, z + v);
      wheel.alpha = amount;
    }
    if (moved) {
      xyz.needsUpdate = true;
      road.setDrawRange(0, used * 6);
    }
    mesh.visible = life > 0;
    if (!mesh.visible) return;
    life -= dt;
    for (let i = 0; i < used; i++) {
      if (age[i] >= lifetime) continue;
      age[i] += dt;
      // A long slide also tapers the oldest segments before ring reuse.
      const tail = (i - head + count) % count;
      const alpha = 0.52 * Math.min(1, tail / 20) * Math.max(0, 1 - age[i] / lifetime);
      for (let k = 0; k < 4; k++) color.setW(i * 4 + k, alpha * strength[i * 2 + (k >> 1)]);
    }
    color.needsUpdate = true;
  }
  return { mesh, print };
}
