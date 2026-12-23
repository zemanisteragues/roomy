import * as T from 'three';
import { Parts, paintMaterial, steel, dark, trim } from '../v003/vehicles/panels';
import type { Impact } from '../../lib/v005/handling';

// Split on panel boundaries, retaining shared colour, finish and normal
// buffers. A hinge can now move the entire driver's door, including the
// handle and glazing, without stretching neighbouring panels.
export function hinge(shell: T.BufferGeometry, material: T.Material) {
  const pos = shell.getAttribute('position');
  const fixed: number[] = [],
    moving: number[] = [];
  const sash = new T.BufferGeometry();
  for (const [key, attribute] of Object.entries(shell.attributes)) sash.setAttribute(key, attribute);
  const { paneStart, paneEnd } = shell.userData;
  // Each body strip consists of two triangles per quad. Always move
  // both together to leave a straight silhouette along the opened edge.
  for (let i = 0; i < pos.count;) {
    const n = Math.min(6, pos.count - i);
    let x = 0,
      y = 0,
      z = 0;
    for (let k = 0; k < n; k++) {
      x += pos.getX(i + k);
      y += pos.getY(i + k);
      z += pos.getZ(i + k);
    }
    const door =
      (i >= paneStart && i < paneEnd) ||
      (x < -0.82 * n && y > 0.211 * n && y < 0.94 * n && z > -0.786 * n && z < 0.455 * n);
    const batch = door ? moving : fixed;
    for (let k = 0; k < n; k++) batch.push(i++);
  }
  shell.setIndex(fixed);
  sash.setIndex(moving);
  const pin = new T.Group();
  const panel = new T.Mesh(sash, material);
  pin.position.set(-0.897, 0.516, -0.797);
  panel.position.copy(pin.position).multiplyScalar(-1);
  panel.castShadow = panel.receiveShadow = true;
  pin.add(panel);
  const detail = new Parts();
  detail.box(dark, [0.046, 0.014, 0.611], [0.051, 0.608, 1.206], [0, 0, 0], 0.014);
  detail.box(trim, [0.082, 0.156, 0.617], [0.033, 0.219, 1.06], [0, 0, 0], 0.016);
  detail.box(steel, [0.106, 0.203, 0.411], [0.015, 0.023, 0.234], [0, 0, 0], 0.006);
  detail.box(0x1d1e24, [0.118, 0.047, 0.672], [0.126, 0.07, 0.602], [0, 0, 0], 0.028);
  detail.box(0x13171a, [0.081, -0.178, 0.649], [0.051, 0.116, 0.885], [0, 0, 0], 0.015);
  const lining = new T.Mesh(detail.merge(), paintMaterial());
  pin.add(lining);
  let open = 0,
    wasActive = false;
  return {
    pin,
    update(active: boolean, dt: number, speed: number) {
      if (active !== wasActive) {
        open = 1;
        wasActive = active;
      }
      open = Math.max(0, open - Math.min(0.08, dt) * (1.06 + Math.abs(speed) * 0.74));
      const arc = Math.sin(Math.PI * open);
      pin.rotation.y = -0.89 * arc * arc;
    },
    dispose() {
      sash.dispose();
      lining.geometry.dispose();
      lining.material.dispose();
    },
  };
}

// Displace in the impact's local inward direction, with the strongest
// crease at bumper height. Identical positions receive the same offset
// across panel seams, and repeated impacts have a bounded cumulative depth.
export function damage(shell: T.BufferGeometry) {
  const position = shell.getAttribute('position') as T.BufferAttribute;
  let baseline: Float32Array | undefined;
  const contact = new T.Vector3(),
    axis = new T.Vector3();
  const inverse = new T.Matrix4();
  let last = -1;
  return (hit: Impact | null | undefined, world: T.Matrix4) => {
    if (!hit || hit.id === last || hit.speed < 3.4 || hit.time > 0.22) return;
    last = hit.id;
    baseline ??= Float32Array.from(position.array);
    const strength = Math.min(0.21, (hit.speed - 2.7) * 0.016);
    inverse.copy(world).invert();
    contact.set(hit.x, world.elements[13] + 0.645, hit.z).applyMatrix4(inverse);
    axis.set(hit.nx, 0, hit.nz).transformDirection(inverse);
    for (let i = 0; i < position.count; i++) {
      const x = baseline[3 * i],
        y = baseline[3 * i + 1],
        z = baseline[3 * i + 2];
      const r = (x - contact.x) ** 2 + (y - contact.y) ** 2 + (z - contact.z) ** 2;
      if (r > 0.99) continue;
      const depth = strength * (1 - r) ** 3 * (0.88 + 0.12 * Math.cos(y * 29 + z * 8 + x * 11));
      const dx = position.getX(i) - x + axis.x * depth;
      const dy = position.getY(i) - y + (y - 0.626) * depth * 0.75;
      const dz = position.getZ(i) - z + axis.z * depth;
      const scale = Math.min(1, 0.22 / (Math.hypot(dx, dy, dz) || 1));
      position.setXYZ(i, x + dx * scale, y + dy * scale, z + dz * scale);
    }
    position.needsUpdate = true;
  };
}
