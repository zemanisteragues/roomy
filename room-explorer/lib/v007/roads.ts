import type { Point } from '../navigation';
import type { Street } from '../v006/city';
import type { Height } from '../v006/terrain';
import type { createSpace } from '../v005/space';
import { spatial } from '../v005/spatial';

// Original Boston Segments centreline, in local metres before the v006
// separate_frontage correction. Keep its surveyed ends for graph connectivity.
const alignment: Point[] = [
  [-2011.64, -2984.52],
  [-2006.12, -2998.42],
  [-1998.55, -3017.53],
  [-1997.15, -3021.09],
  [-1988.76, -3042.42],
  [-1973.28, -3081.76],
  [-1955.5, -3123.77],
  [-1947.51, -3142.67],
  [-1939.69, -3160.89],
  [-1930.56, -3181.89],
  [-1926.69, -3190.79],
  [-1921.05, -3202.87],
  [-1914.67, -3215.68],
  [-1905.94, -3233.79],
  [-1896.15, -3253.02],
  [-1890.8, -3264.35],
  [-1866.6, -3314.48],
  [-1855.73, -3333.92],
  [-1849.89, -3345.04],
  [-1838.53, -3368.49],
  [-1822.14, -3398.94],
  [-1819.26, -3403.16],
  [-1816.38, -3409.49],
  [-1811.11, -3419.38],
  [-1799.59, -3440.94],
  [-1791.44, -3455.28],
  [-1779.67, -3476.06],
];
const roadId = 's18529';
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => t * t * (3 - 2 * t);
type Space = ReturnType<typeof createSpace>;
type Wall = [Point, Point];
type Prop = { x: number; z: number; r: number };

export function stationing(path: Point[]) {
  const spans: { x: number; z: number; tx: number; tz: number; d: number; size: number }[] = [];
  let length = 0;
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      dx = path[i][0] - x,
      dz = path[i][1] - z;
    const size = Math.hypot(dx, dz);
    if (size < 0.0001) continue;
    spans.push({ x, z, tx: dx / size, tz: dz / size, d: length, size });
    length += size;
  }
  function at(d: number, offset = 0): Point {
    const s = spans.find((s) => s.d + s.size >= d) ?? spans.at(-1)!;
    return [s.x + (d - s.d) * s.tx - offset * s.tz, s.z + (d - s.d) * s.tz + offset * s.tx];
  }
  // Average neighbouring tangents to avoid gaps at vertices on a curve.
  function frame(d: number) {
    const [x, z] = at(d),
      [ax, az] = at(d - 2),
      [bx, bz] = at(d + 2);
    const l = Math.hypot(bx - ax, bz - az);
    return { x, z, nx: -(bz - az) / l, nz: (bx - ax) / l };
  }
  return { spans, length, at, frame };
}

export function interchange(streets: Street[], ground: Height) {
  const old = streets.find((s) => s.id === roadId);
  if (
    !old ||
    old.name !== 'Interstate 93 North' ||
    String(old.path[0]) !== String(alignment[0]) ||
    String(old.path.at(-1)) !== String(alignment.at(-1))
  )
    return;
  const street = { ...old, path: alignment };
  const { spans, length, frame, at } = stationing(alignment);
  const halfWidth = 4.65;
  const abutments = [115, 470];
  const paved: Street[] = [
    [0, 115],
    [470, length],
  ].map(([a, b]) => ({
    ...street,
    path: [at(a), ...spans.filter((s) => s.d > a && s.d < b).map(({ x, z }): Point => [x, z]), at(b)],
  }));
  const level = 12.48;
  // Ease the running surface into both existing approaches. The crown is
  // flat through the three street crossings. Heights here are simulated.
  function profile(d: number, base: number) {
    const t = clamp(Math.min(d / 205, (length - d) / 143));
    return base + (level - base) * ease(t);
  }
  function sample(d: number, offset = 0) {
    const f = frame(d);
    const x = f.x + f.nx * offset,
      z = f.z + f.nz * offset;
    return { ...f, x, z, y: profile(d, ground(x, z)) };
  }
  function project(x: number, z: number) {
    if (x < -2024 || x > -1768 || z < -3488 || z > -2972) return;
    let best = 100,
      d = 0;
    for (const s of spans) {
      const dx = x - s.x,
        dz = z - s.z;
      const k = Math.min(s.size, Math.max(0, dx * s.tx + dz * s.tz));
      const dist2 = (dx - s.tx * k) ** 2 + (dz - s.tz * k) ** 2;
      if (dist2 < best) {
        best = dist2;
        d = s.d + k;
      }
    }
    if (best === 100) return;
    return { d, dist: Math.sqrt(best), ramp: d <= abutments[0] || d >= abutments[1] };
  }
  function height(x: number, z: number) {
    const p = project(x, z);
    const base = ground(x, z);
    return p ? profile(p.d, base) : base;
  }
  function over(x: number, z: number) {
    const p = project(x, z);
    return !!p && p.dist <= halfWidth && height(x, z) - ground(x, z) > 3;
  }

  const upperWalls = spatial<Wall>(),
    lowerWalls = spatial<Wall>();
  const wall = (index: typeof upperWalls, a: Point, b: Point) => index.add([a, b], [a, b]);
  const edge = (d: number, k: number): Point => {
    const { x, z } = sample(d, k);
    return [x, z];
  };
  for (const side of [-1, 1]) {
    const k = side * (halfWidth - 0.28);
    for (let d = 5; d < length - 5; d += 2) {
      const a = edge(d, k),
        b = edge(d + 2, k);
      wall(upperWalls, a, b);
      if (d < abutments[0] || d + 2 > abutments[1]) wall(lowerWalls, a, b);
    }
  }
  for (const d of abutments) wall(lowerWalls, edge(d, -halfWidth), edge(d, halfWidth));

  let upper = false;
  let pavement = ground;
  // A point on a crossing has two valid heights. Enter the top from either
  // ramp, or explicitly through the I-93 stop, never by walking underneath.
  function track([x, z]: Point, fromMap = false) {
    const p = project(x, z);
    if (!p || p.dist > halfWidth || p.d < 0.001 || p.d > length - 0.001) upper = false;
    else if (p.ramp) upper = true;
    else if (fromMap) upper = p.dist < 2.2;
  }
  const piers: { d: number; offset: number; x: number; z: number; r: number }[] = [];
  const none: Prop[] = [];
  function bind(space: Space) {
    // Shift the column and cantilever the cap above Frontage where the
    // paths overlap. Never drop piers on a street or its pedestrian zone.
    for (let d = 128; d < 469; d += 24) {
      for (const offset of [0, -3, 3, -5, 5, -7, 7, -8, 8]) {
        const { x, z } = sample(d, offset);
        if (!space.clearOfRoad(x, z, 2.6) || !space.walkable([x, z])) continue;
        piers.push({ d, offset, x, z, r: 0.84 });
        break;
      }
    }
    space.register(piers);
    return {
      edges(x: number, z: number) {
        const p = project(x, z);
        if (upper && p) return upperWalls.near(x, z);
        const edges = space.terrain.edges(x, z);
        const walls = lowerWalls.near(x, z);
        return walls.length ? edges.concat(walls) : edges;
      },
      props(x: number, z: number) {
        return upper && project(x, z) ? none : space.terrain.props(x, z);
      },
    };
  }
  function footpath([x, z]: Point) {
    const p = project(x, z);
    if (!p || p.d < 4 || p.d > length - 4) return true;
    if (upper) return p.dist < halfWidth - 0.6;
    if (p.ramp || Math.abs(p.d - abutments[0]) < 0.4 || Math.abs(p.d - abutments[1]) < 0.4)
      return p.dist > halfWidth + 0.18;
    return true;
  }
  return {
    id: roadId,
    street,
    length,
    paddedWidth: halfWidth,
    at,
    sample,
    abutments,
    paved,
    height,
    over,
    bind,
    piers,
    track,
    footpath,
    project,
    setPavement(floor: Height) {
      pavement = floor;
    },
    get upper() {
      return upper;
    },
    playerGround(x: number, z: number) {
      return upper ? height(x, z) : pavement(x, z);
    },
  };
}
export type Decks = NonNullable<ReturnType<typeof interchange>>;

// Lower the curb at intersections. The taper gives a continuous route for
// pedestrians and wheels at both ends of the 9.1 m marked crossing.
export function curbRamp(metres: number) {
  return ease(clamp((metres - 10.8) / 1.65));
}
export function hasCurb(name: string, width: number) {
  return width >= 6 && !/ramp|tunnel|interstate|expressway|highway|morrissey/i.test(name);
}
export const curbHeight = 0.112;

export function sidewalks(city: import('../v006/city').City) {
  const endpoints = new WeakMap<Point, { from: number; to: number }>();
  const bridges = new Set(city.bridges);
  for (const s of city.streets) {
    if (bridges.has(s.id) || !hasCurb(s.name, city.roadWidth(s.name))) continue;
    const { spans, length } = stationing(s.path);
    for (const [i, { d }] of spans.entries()) endpoints.set(s.path[i], { from: d, to: length - d });
  }
  return (x: number, z: number) => {
    const base = city.ground(x, z);
    const { road, point, distance } = city.nearestStreet([x, z]);
    if (!road) return base;
    const edge = distance - road.width * 0.5;
    if (edge < -0.07 || edge > 2.18) return base;
    const station = endpoints.get(road.a);
    if (!station || !city.clearOfRoad(x, z, 0.95, road.name)) return base;
    const d = Math.hypot(point[0] - road.a[0], point[1] - road.a[1]);
    const scale = curbRamp(Math.min(station.from + d, station.to - d));
    const rise = Math.min(1, (edge + 0.07) / 0.25, (2.18 - edge) / 0.77);
    return base + curbHeight * scale * Math.max(rise, 0);
  };
}

// A cut-and-cover pilot along an isolated length of I‑93 South. Its
// centreline is surveyed, the excavation and tunnel are illustrative.
// Work on the decoded 2 m vertices so tires, traffic and the mesh continue
// to use identical triangle interpolation throughout the approaches.
export function cutAndCover(
  streets: Street[],
  bounds: { left: number; right: number; top: number; bottom: number },
  decoded: ArrayBuffer | Int16Array,
) {
  const road = streets.find((s) => s.id === 's18898' && s.name === 'Interstate 93 South');
  if (!road || String(road.path[0]) !== '-1847.91,-3567.19') return;
  const axis = stationing(road.path);
  const portal = 92,
    exit = 158,
    half = 4.87;
  const width = (bounds.right - bounds.left) / 2 + 1;
  const grid = decoded instanceof Int16Array ? decoded : new Int16Array(decoded);
  const minX = Math.floor(Math.min(...road.path.map((p) => p[0])) / 2) - 8;
  const maxX = Math.ceil(Math.max(...road.path.map((p) => p[0])) / 2) + 8;
  const minZ = Math.floor(Math.min(...road.path.map((p) => p[1])) / 2) - 8;
  const maxZ = Math.ceil(Math.max(...road.path.map((p) => p[1])) / 2) + 8;
  for (let i = minX; i <= maxX; i++)
    for (let k = minZ; k <= maxZ; k++) {
      const x = i * 2,
        z = k * 2;
      if (x < bounds.left || z < bounds.top || x > bounds.right || z > bounds.bottom) continue;
      let best = 14,
        station = 0;
      for (const s of axis.spans) {
        const dx = x - s.x,
          dz = z - s.z;
        const t = Math.max(0, Math.min(s.size, dx * s.tx + dz * s.tz));
        const distance = Math.hypot(dx - s.tx * t, dz - s.tz * t);
        if (distance < best) {
          best = distance;
          station = s.d + t;
        }
      }
      const influence =
        ease(clamp((14 - best) / 6)) * ease(clamp(Math.min((station - 16) / 83, (228 - station) / 77)));
      if (!influence) continue;
      const cell = ((z - bounds.top) / 2) * width + (x - bounds.left) / 2;
      grid[cell] = Math.round(grid[cell] + (58 - grid[cell]) * influence);
    }
  const walls: Prop[] = [];
  for (let d = 18; d <= 226; d += 0.68)
    for (const k of [-half, half]) {
      const [x, z] = axis.at(d, k);
      walls.push({ x, z, r: 0.27 });
    }
  return { ...axis, portal, exit, half, walls };
}
export type Tunnel = NonNullable<ReturnType<typeof cutAndCover>>;

// Both the ground material and particle system use world x,z in metres.
// The portals are the 92 m and 158 m stations on s18898.
export const tunnelMask = `
  float tunnelShade(vec2 p){
    vec2 q=p-vec2(-1883.62,-3447.45);
    vec2 along=vec2(-.31043,.95060);
    float station=abs(dot(q,along));
    float across=abs(dot(q,vec2(along.y,-along.x)));
    return (1.-smoothstep(32.,33.2,station))*(1.-smoothstep(4.8,5.35,across));
  }
`;
