import * as T from 'three';
import type { Tile, Lot } from '../../v005/buildings/footprints';
import { polygonHit } from '../../../lib/v005/site';

// The survey contains irregular roof outlines, including U-shaped buildings.
// Align equipment with the longest edge and keep its entire bounding circle
// inside the roof. Skip parcels whose centre lies outside the footprint.
function roofSpace({ path }: Lot) {
  let x = 0,
    z = 0;
  for (const [u, v] of path) {
    x += u;
    z += v;
  }
  x /= path.length;
  z /= path.length;
  if (!polygonHit(path, x, z, 0)) return;
  let longest = 0,
    radius = 16,
    yaw = 0;
  for (let i = 0; i < path.length; i++) {
    const [a, b] = path[i],
      [u, v] = path[(i + 1) % path.length];
    const dx = u - a,
      dz = v - b;
    const len = dx * dx + dz * dz;
    if (!len) continue;
    if (len > longest) {
      longest = len;
      yaw = Math.atan2(-dz, dx);
    }
    const f = T.MathUtils.clamp(((x - a) * dx + (z - b) * dz) / len, 0, 1);
    radius = Math.min(radius, Math.hypot(x - a - f * dx, z - b - f * dz));
    if (radius < 3.8) return;
  }
  return { x, z, radius, yaw };
}

// Vary the silhouettes with mechanical floors, louvers and service masts.
// All visible boxes share a single draw. Reuse the transforms while driving.
export function rooftops(tiles: Tile[]) {
  const parts: { matrix: T.Matrix4; color: T.Color }[] = [];
  for (const tile of tiles)
    for (const lot of tile.lots) {
      if (!lot.tower || lot.top < 35 || lot.seed % 5 === 0 || !lot.grade) continue;
      const roof = roofSpace(lot);
      if (!roof) continue;
      const { x, z, radius, yaw } = roof;
      const base = lot.grade.floor + lot.top;
      const box = (color: number, y: number, w: number, h: number, d: number) => {
        const matrix = new T.Matrix4().makeRotationY(yaw);
        matrix.scale(new T.Vector3(w, h, d)).setPosition(x, base + y + h / 2, z);
        parts.push({ matrix, color: new T.Color(color) });
      };
      const metal = lot.seed % 2 ? 0x9fa7aa : 0x777770;
      const w = radius * 1.48,
        d = radius * 0.92;
      const h = Math.min(radius * 0.7, 1.65 + lot.top * 0.025 + (lot.seed % 3) * 0.46);
      box(metal, -0.08, w, h + 0.08, d);
      box(0x40505a, h * 0.55, w + 0.09, h * 0.34, d + 0.09);
      box(0xa9acaa, h, w + 0.31, 0.23, d + 0.31);
      if (lot.top > 50 && lot.seed % 3 === 1) {
        box(0x53616b, h + 0.23, w * 0.45, 1.8, d * 0.56);
        box(0x929594, h + 2.03, 0.42, 3 + (lot.seed % 8), 0.42);
      }
    }
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), parts.length);
  mesh.name = 'Rooftop equipment';
  mesh.frustumCulled = false;
  const center = new T.Vector2(Infinity, Infinity);
  function update(here: T.Vector2) {
    if (center.distanceToSquared(here) < 48 ** 2) return;
    center.copy(here);
    mesh.count = 0;
    for (const { matrix, color } of parts) {
      const e = matrix.elements;
      if ((here.x - e[12]) ** 2 + (here.y - e[14]) ** 2 > 1218 ** 2) continue;
      mesh.setMatrixAt(mesh.count, matrix);
      mesh.setColorAt(mesh.count++, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  return { mesh, update };
}
