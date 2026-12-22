import type { City } from '../../../lib/v006/city';
import type { Point } from '../../../lib/navigation';
import { spatial } from '../../../lib/v005/spatial';

export type Fixture = {
  x: number;
  z: number;
  r: number;
  yaw: number;
  kind: 'lamp' | 'tree' | 'bench' | 'rail';
  level?: number;
  next?: [number, number, number];
  street?: string;
  crossing?: boolean;
};

export function hasCrossing(name: string, length: number) {
  return length > 48 && !/interstate|expressway|tunnel|morrissey|highway/i.test(name);
}

// Illustrative park walkways between Beacon Street, Park Street and the
// edge of Frog Pond. Use these for both ground markings and tree clearance.
export const common: { path: Point[]; width: number }[] = [
  {
    path: [
      [-2074, -4841],
      [-2075, -4808],
      [-2076, -4782],
      [-2077, -4757],
      [-2088, -4725],
      [-2101, -4700],
      [-2128, -4656],
      [-2136, -4632],
      [-2137, -4607],
      [-2126, -4594],
      [-2045, -4576],
    ],
    width: 5.2,
  },
  {
    path: [
      [-2190, -4796],
      [-2172, -4755],
      [-2143, -4721],
      [-2101, -4700],
      [-2062, -4697],
      [-2014, -4707],
      [-1935, -4725],
    ],
    width: 4.2,
  },
  {
    path: [
      [-2248, -4779],
      [-2247, -4740],
      [-2236, -4724],
      [-2195, -4713],
      [-2170, -4687],
      [-2147, -4669],
      [-2128, -4656],
    ],
    width: 3.4,
  },
];

// Space props by arc length, not by vertex count. Curves often have dozens
// of survey points inside a single span between adjacent lamp posts.
function along(
  path: Point[],
  gap: number,
  first: number,
  place: (x: number, z: number, nx: number, nz: number, i: number) => void,
) {
  let i = 0;
  for (let k = 1; k < path.length; k++) {
    const [x, z] = path[k - 1];
    const u = path[k][0] - x,
      v = path[k][1] - z;
    const d = Math.hypot(u, v);
    if (d < 0.01) continue;
    for (; first < d; first += gap) place(x + (u * first) / d, z + (v * first) / d, -v / d, u / d, i++);
    first -= d;
  }
}

// Build one deterministic list for drawing and collisions. The indexes below
// are transient. Nothing is generated at render time when a block comes into view.
export function generateFixtures(city: City) {
  const fixtures: Fixture[] = [];
  const keepClear = spatial<Point>();
  const spacing = spatial<Fixture>();
  for (const { step, door } of city.fronts.values()) {
    keepClear.add(step, [step], 2.3);
    keepClear.add(door, [door], 2.3);
  }
  // Only nearby segments matter, including those at the other side of a bend.
  type Strip = { x: number; z: number; u: number; v: number; len2: number; edge: number };
  const routes = spatial<Strip>();
  function index(path: Point[], width: number) {
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        u = path[i][0] - x,
        v = path[i][1] - z;
      const edge = width * 0.5;
      routes.add({ x, z, u, v, len2: u * u + v * v || 1, edge }, [path[i - 1], path[i]], edge + 3);
    }
  }
  for (const s of city.streets) index(s.path, city.roadWidth(s.name));
  const walks = [...city.walks, ...common];
  for (const w of walks) index(w.path, w.width);
  function add(
    x: number,
    z: number,
    yaw: number,
    kind: Fixture['kind'],
    grove = false,
    street?: string,
    crossing?: boolean,
  ) {
    for (const p of spacing.near(x, z)) {
      const gap = p.kind === 'tree' && kind === 'tree' ? 7.5 : 3.8;
      if ((p.x - x) ** 2 + (p.z - z) ** 2 < gap * gap) return;
    }
    for (const p of keepClear.near(x, z)) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < 4.84) return;
    if (city.stops.some(({ pos }) => (pos[0] - x) ** 2 + (pos[1] - z) ** 2 < 64)) return;
    if (x > 142 && x < 216 && z > 110 && z < 181) return;
    const margin = grove ? 3 : kind === 'lamp' ? 0.48 : kind === 'tree' ? 0.87 : 1.12;
    for (const s of routes.near(x, z)) {
      const dx = x - s.x,
        dz = z - s.z;
      const u = Math.max(0, Math.min(1, (dx * s.u + dz * s.v) / s.len2));
      if ((dx - u * s.u) ** 2 + (dz - u * s.v) ** 2 < (s.edge + margin) ** 2) return;
    }
    if (city.blocked(x, z, kind === 'tree' ? 1.55 : kind === 'lamp' ? 0.62 : 1.4) || !city.onLand(x, z))
      return;
    const item = {
      x,
      z,
      r: kind === 'lamp' ? 0.14 : kind === 'bench' ? 0.78 : 0.21,
      yaw,
      kind,
      street,
      crossing,
    };
    spacing.add(item, [[x, z]], 7.5);
    fixtures.push(item);
  }
  // A continuous bridge can be split across several survey records.
  // Join only touching ends on the same side, leaving junctions open.
  const starts = new Map<string, Fixture>(),
    ends = new Map<string, Fixture>();
  function joinRail(a: Fixture, b: Fixture) {
    if (Math.hypot(a.x - b.x, a.z - b.z) < 1.65) a.next = [b.x, b.z, b.level!];
  }
  for (const street of city.streets) {
    const width = city.roadWidth(street.name);
    if (city.bridges.includes(street.id)) {
      // A surveyed road can extend well inland past either abutment.
      // Add guardrails only on sides that face water, stopping short of
      // junctions, and keep both the deck and handrail on the same grade.
      for (const side of [-1, 1]) {
        let prev: Fixture | undefined;
        const key = (point: Point) => `${street.name}:${side}:${point}`;
        along(street.path, 0.64, 0.3, (cx, cz, nx, nz, i) => {
          const offset = side * (width * 0.5 + 0.85),
            x = cx + offset * nx,
            z = cz + offset * nz;
          const valid =
            city.onLand(x, z) &&
            (!city.onLand(x + nx * side * 3, z + nz * side * 3) ||
              (!city.onLand(cx + nx * 21, cz + nz * 21) && !city.onLand(cx - nx * 21, cz - nz * 21))) &&
            !city.blocked(x, z, 0.32) &&
            routes.near(x, z).every((s) => {
              const dx = x - s.x,
                dz = z - s.z;
              const t = Math.max(0, Math.min(1, (dx * s.u + dz * s.v) / s.len2));
              return (dx - t * s.u) ** 2 + (dz - t * s.v) ** 2 > (s.edge + 0.2) ** 2;
            });
          if (!valid) {
            prev = undefined;
            return;
          }
          const level = city.ground(x, z);
          const post: Fixture = { x, z, r: 0.18, level, kind: 'rail', yaw: Math.atan2(nx, nz) };
          if (prev) joinRail(prev, post);
          if (!i) starts.set(key(street.path[0]), post);
          prev = post;
          fixtures.push(prev);
          if (i % 39 === 12) fixtures.push({ x, z, r: 0.14, level, kind: 'lamp', yaw: prev.yaw });
        });
        if (prev) ends.set(key(street.path.at(-1)!), prev);
      }
      continue;
    }
    if (width < 4 || /ramp|alley|tunnel|interstate|expressway/i.test(street.name)) continue;
    let length = 0;
    for (let i = 1; i < street.path.length && length <= 48; i++) {
      const [x, z] = street.path[i - 1],
        [u, v] = street.path[i];
      length += Math.hypot(x - u, z - v);
    }
    const crossing = hasCrossing(street.name, length);
    for (const side of [-1, 1]) {
      along(street.path, 11.5, side > 0 ? 8 : 13, (x, z, nx, nz, i) => {
        const kind = i % 3 === 0 ? 'lamp' : 'tree';
        const d = side * (width * 0.5 + (kind === 'lamp' ? 0.9 : 1.47));
        add(
          x + d * nx,
          z + d * nz,
          Math.atan2(-side * nx, -side * nz),
          kind,
          false,
          i === 0 || i % 6 === (side === 1 ? 0 : 3) || kind === 'tree' ? street.name : undefined,
          i === 0 && side > 0 && crossing,
        );
      });
    }
  }
  for (const [key, end] of ends) {
    const start = starts.get(key);
    if (start) joinRail(end, start);
  }
  for (const { path, width } of walks) {
    along(path, 11, 5, (x, z, nx, nz, i) => {
      const d = (i % 2 ? 1 : -1) * (width * 0.5 + 1.8);
      add(
        x + d * nx,
        z + d * nz,
        Math.atan2(-d * nx, -d * nz),
        i % 5 === 0 ? 'bench' : i % 3 ? 'tree' : 'lamp',
      );
    });
  }
  // Looser groups inside parks. Preserve open sightlines across the Common
  // and the quad instead of filling every bit of lawn between street trees.
  let seed = 5017;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [cx, cz, rx, rz] of [
    [-2181, -4556, 265, 225],
    [-2593, -4445, 152, 179],
    [-675, -2000, 88, 57],
    [27, 56, 204, 165],
    [-208, 91, 136, 171],
  ]) {
    for (let x = cx - rx; x < cx + rx; x += 12)
      for (let z = cz - rz; z < cz + rz; z += 12) {
        const u = x + random() * 10,
          v = z + random() * 10;
        const rr = ((u - cx) / rx) ** 2 + ((v - cz) / rz) ** 2;
        if (rr < 1 && random() < 0.09 + 0.51 * rr) add(u, v, 0, 'tree', true);
      }
  }
  return fixtures;
}
