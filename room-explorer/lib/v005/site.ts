import type { Point } from '../navigation';
import type { Plan } from '../v001/types';

export type Building = { id: string; path: Point[]; height: number; address?: string };
export type Entry = {
  buildingId: string;
  x: number;
  z: number;
  yaw: number;
  kind: 'house' | 'apartment';
  floor: number;
  number: string;
};
export type Home = Pick<Entry, 'buildingId' | 'kind' | 'floor'> & {
  id: string;
  title: string;
  plan: Plan;
  demo?: boolean;
  layout?: import('../v007/suite').Layout;
  venue?: 'cafe' | 'market' | 'garage';
};

import map from './map.json';
import { makeDistrict } from '../v003/district';
export const origin = map.origin;
export const streets = map.streets as unknown as { name: string; path: Point[]; direction: string }[];
// Fit each street to the straight sections crossing the central neighborhood.
// Ignore outlying ramps, bends and spurs when estimating a street's axis.
// Sampling the same central sections as v004 keeps saved entry points stable.
function axis(name: string, vertical: boolean, north?: boolean) {
  const k = vertical ? 1 : 0;
  const lines = streets.filter(
    (s) => s.name === name && (north === undefined || s.path[0][1] < -115 === north),
  );
  const central = lines.filter(({ path }) => {
    const a = path[0][k],
      b = path.at(-1)![k];
    return Math.min(a, b) <= (vertical ? 210 : 410) && Math.max(a, b) >= (vertical ? -260 : -410);
  });
  const sample = central.length ? central : lines;
  const points = sample
    .flatMap((l) => l.path)
    .map((p) => p[vertical ? 0 : 1])
    .sort((a, b) => a - b);
  if (!points.length) throw new Error('Missing map segment for ' + name);
  const flow = sample.reduce((n, l) => {
    const direction = l.direction === 'FT' ? 1 : l.direction === 'TF' ? -1 : 0;
    return n + (l.path.at(-1)![k] - l.path[0][k]) * direction;
  }, 0);
  return { name, at: Math.round(points[Math.floor(points.length / 2)]), sign: Math.sign(flow) || 1 };
}
export const columns = [
  'Charlesgate West',
  'Charlesgate East',
  'Massachusetts Ave',
  'Hereford St',
  'Gloucester St',
  'Fairfield St',
  'Exeter St',
  'Dartmouth St',
  'Clarendon St',
  'Berkeley St',
  'Arlington St',
].map((name) => axis(name, true));
export const rows = [
  axis('Back St', false),
  axis('Beacon St', false),
  axis('Marlborough St', false),
  axis('Commonwealth Ave', false, true),
  axis('Commonwealth Ave', false, false),
  axis('Newbury St', false),
  axis('Boylston St', false),
  axis('Saint James Ave', false),
  axis('Stuart St', false),
  axis('Winchester St', false),
];
export const columnZero = columns.findIndex((r) => r.name === 'Exeter St');
export const rowZero = rows.findIndex((r) => r.name === 'Newbury St');
type RoadAxis = typeof rows;
function extend(lines: RoadAxis, zero: number, step: number) {
  const at = (i: number) =>
    lines[i + zero]?.at ??
    (i < -zero ? lines[0].at + (i + zero) * step : lines.at(-1)!.at + (i + zero + 1 - lines.length) * step);
  const index = (x: number) => {
    if (x < lines[0].at) return Math.round((x - lines[0].at) / step) - zero;
    if (x > lines.at(-1)!.at) return Math.round((x - lines.at(-1)!.at) / step) + lines.length - 1 - zero;
    return lines.findIndex((l, j) => j === lines.length - 1 || x < (l.at + lines[j + 1].at) / 2) - zero;
  };
  return { at, index };
}
const east = extend(columns, columnZero, 190),
  south = extend(rows, rowZero, 118);
export const direction = (vertical: boolean, index: number) =>
  (vertical ? columns[index + columnZero] : rows[index + rowZero])?.sign ??
  (Math.abs(index) % 2 ? -1 : 1) * (vertical ? 1 : -1);
export const grid = makeDistrict({
  direction,
  crossX: east.at,
  indexX: east.index,
  crossZ: south.at,
  indexZ: south.index,
  streetX: (i) => columns[i + columnZero]?.name ?? (i < 0 ? 'West ' : 'East ') + Math.abs(i) + ' St',
  streetZ: (i) => rows[i + rowZero]?.name ?? (i < 0 ? 'North ' : 'South ') + Math.abs(i) + ' Ave',
});
export const bounds = map.bounds;
export const within = ([x, z]: Point) =>
  x >= bounds.left && x <= bounds.right && z >= bounds.top && z <= bounds.bottom;
export type Road = { vertical: boolean; index: number };
export const nearest = ([x, z]: Point): Road => {
  const ix = east.index(x),
    iz = south.index(z);
  return Math.abs(x - east.at(ix)) < Math.abs(z - south.at(iz))
    ? { vertical: true, index: ix }
    : { vertical: false, index: iz };
};
export const center = (r: Road) => (r.vertical ? grid.crossX(r.index) : grid.crossZ(r.index));
export const position = (r: Road, along: number, offset = 0): Point =>
  r.vertical ? [center(r) + offset, along] : [along, center(r) + offset];
export const station = (r: Road, p: Point) => p[r.vertical ? 1 : 0];
export const length = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const heading = (a: Point, b: Point) => Math.atan2(b[0] - a[0], a[1] - b[1]);
export const roadName = (r: Road) => (r.vertical ? grid.streetX(r.index) : grid.streetZ(r.index));
export function polygonHit(path: Point[], x: number, z: number, r: number) {
  let inRing = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [a, b] = path[j],
      [c, d] = path[i];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) inRing = !inRing;
    if (x < Math.min(a, c) - r || x > Math.max(a, c) + r || z < Math.min(b, d) - r || z > Math.max(b, d) + r)
      continue;
    const u = c - a,
      v = d - b,
      t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1)));
    if ((x - a - t * u) ** 2 + (z - b - t * v) ** 2 <= r * r) return true;
  }
  return inRing;
}
// Moving vertices back from the street can fold adjacent edges over
// one another. Collapse only the runs along those affected boundaries.
function trimFolds(path: Point[]) {
  for (const k of [0, 1]) {
    const folded = new Set<number>();
    const n = path.length;
    for (let i = 0; i < n; i++) {
      const a = path[(i + n - 1) % n],
        b = path[i],
        c = path[(i + 1) % n];
      if (a[k] === b[k] && b[k] === c[k] && (c[1 - k] - b[1 - k]) * (b[1 - k] - a[1 - k]) < 0)
        folded.add(b[k]);
    }
    if (folded.size)
      path = path.filter(
        (b, i, p) => !folded.has(b[k]) || p[(i + n - 1) % n][k] !== b[k] || p[(i + 1) % n][k] !== b[k],
      );
  }
  return path;
}

// Check non-neighbouring edges, including a corner landing on another wall.
function crosses(path: Point[]) {
  const n = path.length;
  for (let i = 0; i < n - 2; i++) {
    const [x, z] = path[i],
      [a, b] = path[i + 1];
    const dx = a - x,
      dz = b - z;
    for (let j = i + 2; j < (i === 0 ? n - 1 : n); j++) {
      const [p, q] = path[j],
        [r, s] = path[(j + 1) % n];
      const u = r - p,
        v = s - q;
      const det = dx * v - dz * u;
      if (Math.abs(det) < 1e-8) continue;
      const t = ((p - x) * v - (q - z) * u) / det;
      const w = ((p - x) * dz - (q - z) * dx) / det;
      if (t >= 0 && t <= 1 && w >= 0 && w <= 1) return true;
    }
  }
  return false;
}

function clean(path: Point[]) {
  return path.filter((p, i) => length(p, path[(i + 1) % path.length]) > 0.015);
}

function fit(source: Point[], projected: Point[]) {
  const simplified = trimFolds(projected);
  if (!crosses(simplified)) return simplified;
  // A concave footprint can still cross itself. Apply one affine transform
  // to the surveyed ring so notches and courtyards keep their winding.
  function axis(k: number) {
    const from = source.map((p) => p[k]),
      to = projected.map((p) => p[k]);
    const a = Math.min(...from),
      b = Math.max(...from);
    const c = Math.min(...to),
      d = Math.max(...to);
    return (n: number) => c + ((d - c) * (n - a)) / (b - a);
  }
  const x = axis(0),
    z = axis(1);
  return clean(source.map(([a, b]) => [x(a), z(b)]));
}

// Buildings across the map edges can straddle the simulated extensions.
// Clip them to the block containing their centre to keep every lane usable.
export const buildings = (map.buildings as Building[]).flatMap((b) => {
  const mean = (k: number) => b.path.reduce((s, p) => s + p[k] / b.path.length, 0);
  const i = east.index(mean(0)),
    j = south.index(mean(1));
  const col = i - (mean(0) < east.at(i) ? 1 : 0),
    row = j - (mean(1) < south.at(j) ? 1 : 0);
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo + 8.45, Math.min(hi - 8.45, n));
  const projected = clean(
    b.path.map(([x, z]) => [
      clamp(x, east.at(col), east.at(col + 1)),
      clamp(z, south.at(row), south.at(row + 1)),
    ]),
  );
  const path = fit(b.path, projected);
  const area = path.reduce(
    (sum, [x, z], i) => sum + x * path[(i + 1) % path.length][1] - z * path[(i + 1) % path.length][0],
    0,
  );
  if (Math.abs(area) < 6 || !path.some(within)) return [];
  return [{ ...b, path }];
});
// Pad the index by more than the diagonal of a vehicle. A single lookup
// covers both walking clearance and the four corners of a turning car.
const bin = 24,
  margin = 4;
const nearby = new Map<string, Building[]>();
const empty: Building[] = [];
for (const b of buildings) {
  const xs = b.path.map((p) => p[0]),
    zs = b.path.map((p) => p[1]);
  for (
    let x = Math.floor((Math.min(...xs) - margin) / bin);
    x <= Math.floor((Math.max(...xs) + margin) / bin);
    x++
  )
    for (
      let z = Math.floor((Math.min(...zs) - margin) / bin);
      z <= Math.floor((Math.max(...zs) + margin) / bin);
      z++
    ) {
      const k = x + ',' + z;
      if (!nearby.has(k)) nearby.set(k, []);
      nearby.get(k)!.push(b);
    }
}
export const nearbyBuildings = (x: number, z: number): Building[] =>
  nearby.get(Math.floor(x / bin) + ',' + Math.floor(z / bin)) ?? empty;
export const blocked = (x: number, z: number, r = 0.32) =>
  nearbyBuildings(x, z).some((b) => polygonHit(b.path, x, z, r));

export type Front = { building: Building; door: Point; road: Road; yaw: number; curb: Point; step: Point };
function entrance(building: Building, corner = 0) {
  let best: Front | undefined,
    score = Infinity;
  const { path } = building;
  for (let i = 0; i < path.length; i++) {
    const a = path[i],
      b = path[(i + 1) % path.length],
      span = length(a, b);
    if (span < 1.75) continue;
    const dx = (b[0] - a[0]) / span,
      dz = (b[1] - a[1]) / span;
    if (corner && span < 6) continue;
    const t = corner === 0 ? 0.5 : corner > 0 ? 1.2 / span : 1 - 1.2 / span;
    const door: Point = [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t];
    if (!within(door)) continue;
    const vertical = Math.abs(dz) > Math.abs(dx);
    const road = { vertical, index: vertical ? east.index(door[0]) : south.index(door[1]) };
    const along = station(road, door),
      offset = door[vertical ? 0 : 1] - center(road);
    const cross = vertical ? south : east;
    if (Math.abs(along - cross.at(cross.index(along))) < 8.3 || Math.abs(offset) > 33) continue;
    const cost =
      Math.abs(offset) -
      Math.min(span, 10) * 0.42 +
      Math.abs(vertical ? dx : dz) * 16 -
      (building.address?.includes(roadName(road)) ? 14 : 0);
    if (cost >= score) continue;
    const curb = position(road, along, Math.sign(offset) * 7.9);
    const yaw = Math.atan2(dz, -dx) + (offset * (vertical ? dz : -dx) > 0 ? Math.PI : 0);
    const depth = Math.min(2.05, Math.abs(offset) - 7.86);
    const step: Point = [door[0] + Math.sin(yaw) * depth, door[1] + Math.cos(yaw) * depth];
    if (blocked(...step) || blocked(...curb)) continue;
    let clear = true;
    for (let d = 0; d < length(step, curb); d += 0.4) {
      const t = d / length(step, curb);
      if (blocked(step[0] * (1 - t) + curb[0] * t, step[1] * (1 - t) + curb[1] * t)) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    best = { building, door, curb, step, yaw, road };
    score = cost;
  }
  return best;
}
export const fronts = new Map<string, Front>();
for (const b of buildings) {
  // A long, angled facade can meet the pavement only at one end.
  // Prefer the midpoint, then try a doorway 1.2 m from each corner.
  const f = entrance(b) ?? entrance(b, 1) ?? entrance(b, -1);
  if (f) fronts.set(b.id, f);
}
export const address = (f: Front) => f.building.address || roadName(f.road) + ' · ' + f.building.id;
export const frontOf = (home: Home) => fronts.get(home.buildingId)!;
export function entriesFor(homes: Home[], resolve = frontOf): Entry[] {
  const used = new Set<string>();
  return homes
    .filter((h) => !used.has(h.buildingId) && used.add(h.buildingId))
    .map((h) => {
      const {
        door: [x, z],
        yaw,
        building,
      } = resolve(h);
      return {
        x,
        z,
        buildingId: h.buildingId,
        yaw,
        kind: h.kind,
        floor: h.floor,
        number: building.address?.split(' ')[0] || '•',
      };
    });
}
export function demos(plans: Plan[]): Home[] {
  const home = (buildingId: string, title: string, kind: Home['kind'], floor: number, id: string): Home => ({
    id: 'demo-' + id,
    buildingId,
    title,
    kind,
    floor,
    plan: plans.find((p) => p.id === id)!,
    demo: true,
  });
  return [
    home('b99154', 'Daylight Suite', 'apartment', 7, 'daylight'),
    home('b12250', 'Newbury Loft', 'apartment', 3, 'loft'),
    home('b98544', 'Garden House', 'house', 1, 'villa'),
    home('b98435', 'East End Studio', 'apartment', 4, 'studio'),
  ].filter((h) => fronts.has(h.buildingId));
}
