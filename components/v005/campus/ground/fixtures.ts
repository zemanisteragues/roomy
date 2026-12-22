import { buildings, streets, roadWidth } from '../../../../lib/v005/campus';
import { spatial } from '../../../../lib/v005/spatial';
import type { Point } from '../../../../lib/navigation';
import { walks, alongCoast, sample, inRing, inside } from './layout';

type Fixture = { x: number; z: number; r: number; kind: 'tree' | 'lamp' | 'bench' | 'planter'; yaw: number };
const protectedSites: Point[] = [
  [207, 174],
  [196, 158],
  [130, 68],
  [-11, -15],
  [331, -180],
  [343, -212],
  [453, -64],
  [258, 126.75],
  [-536, -528],
];
type Strip = { a: number; b: number; dx: number; dz: number; dist: number; half: number };
function place() {
  // Limit collision checks at startup to the neighborhood of each
  // candidate. The same spatial index is used by the live scene.
  const geometry = spatial<Point[]>();
  const streetscape = spatial<Strip>();
  const occupied = spatial<Fixture>();
  for (const { path } of buildings) geometry.add(path, path, 2.5);
  for (const { path, width } of [
    ...streets.map(({ path, name }) => ({ path, width: roadWidth(name) })),
    ...walks,
  ]) {
    for (let i = 1; i < path.length; i++) {
      const [a, b] = path[i - 1],
        [u, v] = path[i],
        dx = u - a,
        dz = v - b;
      streetscape.add(
        { a, b, dx, dz, dist: dx * dx + dz * dz, half: width * 0.5 },
        [path[i - 1], path[i]],
        width * 0.5 + 1.4,
      );
    }
  }
  // Frame the plazas without interrupting the walk to the entrance.
  const result: Fixture[] = [
    { x: 194.7, z: 149.6, r: 0.98, kind: 'planter', yaw: 0 },
    { x: 183, z: 177, r: 0.98, kind: 'planter', yaw: 0 },
    { x: 197, z: 150, r: 0.79, kind: 'bench', yaw: -0.63 },
    { x: 185, z: 178.5, r: 0.79, kind: 'bench', yaw: 2.51 },
    { x: 162.5, z: 162, r: 0.98, kind: 'planter', yaw: 0 },
    { x: 183, z: 131, r: 0.98, kind: 'planter', yaw: 0 },
    { x: 163, z: 159, r: 0.79, kind: 'bench', yaw: 1.92 },
    { x: 185.5, z: 129.1, r: 0.79, kind: 'bench', yaw: 0.43 },
    { x: 322, z: -218, r: 0.98, kind: 'planter', yaw: 0 },
    { x: 362, z: -215, r: 0.98, kind: 'planter', yaw: 0 },
  ];
  for (const item of result) occupied.add(item, [[item.x, item.z]], 6);
  function add(x: number, z: number, kind: Fixture['kind'], yaw: number) {
    const tree = kind === 'tree';
    if (protectedSites.some(([a, b]) => Math.hypot(x - a, z - b) < 10)) return;
    if (x > 145 && x < 216 && z > 110 && z < 179 && x + z < 363 && x + z > 254) return;
    if (!inside(x, z)) return;
    if (
      geometry
        .near(x, z)
        .some((path) => inRing(x, z, path) || path.some(([u, v]) => (x - u) ** 2 + (z - v) ** 2 < 6.25))
    )
      return;
    if (
      streetscape.near(x, z).some(({ a, b, dx, dz, dist, half }) => {
        const t = dist ? Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / dist)) : 0;
        return (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < (half + (tree ? 1.4 : 0.57)) ** 2;
      })
    )
      return;
    if (
      occupied.near(x, z).some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < (tree && o.kind === 'tree' ? 36 : 9))
    )
      return;
    const item = { x, z, yaw, kind, r: tree ? 0.22 : kind === 'lamp' ? 0.14 : 0.73 };
    result.push(item);
    occupied.add(item, [[x, z]], 6);
  }
  for (const { path, name } of streets) {
    const half = roadWidth(name) * 0.5;
    for (const side of [-1, 1]) {
      for (const { x, z, nx, nz } of sample(path, 16.5, 10)) {
        const d = side * (half + 3.95);
        add(x + d * nx, z + d * nz, 'tree', Math.atan2(nx, nz));
      }
      for (const { x, z, nx, nz } of sample(path, 35, 16.5)) {
        const d = side * (half + 0.96);
        add(x + d * nx, z + d * nz, 'lamp', Math.atan2(-nx * side, -nz * side));
      }
    }
  }
  for (const [i, { x, z, nx, nz }] of alongCoast(14).entries()) {
    if (x < -420) continue;
    const yaw = Math.atan2(-nx, -nz);
    if (i % 2 === 0) add(x + nx * 8, z + nz * 8, 'lamp', yaw);
    else if (i % 3 === 0) add(x + nx * 8.4, z + nz * 8.4, 'bench', yaw);
    if (i % 3 !== 0) add(x + nx * 12, z + nz * 12, 'tree', yaw);
  }
  for (const { path, width } of walks) {
    for (const [i, { x, z, nx, nz }] of sample(path, 18, 8).entries()) {
      const d = (width * 0.5 + 1.8) * (i % 2 ? 1 : -1);
      add(x + d * nx, z + d * nz, i % 3 ? 'tree' : 'bench', Math.atan2(-nx * d, -nz * d));
    }
  }
  return result;
}

export const fixtures = place();
