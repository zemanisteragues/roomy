import { harborHome, sunroom } from './modeledRooms';
import { Motion } from '../v001/motion';
import type { Point } from '../navigation';
import type { Plan } from '../v001/types';
import type { Home } from '../v005/site';
import type { City } from '../v006/city';

export type RoomPin = {
  bounds?: [number, number, number, number] | null;
  name: string;
  x: number;
  y: number;
  parent: number | null;
  north: number;
  plan: Plan;
};
export type Area = {
  x: number;
  y: number;
  bounds: [number, number, number, number];
  outline: [number, number][];
};
export type Layout = { areas?: Area[]; drawing: string | null; width?: number | null; rooms: RoomPin[] };
export type Portal = { x: number; z: number; yaw: number; to: number; name: string };
export const EXIT = -1;
export const sill = 0.14;

export type Passage = Portal & { next?: { plan: Plan; doors: Portal[]; entry: Portal } };

export function doorDepth(p: Portal, pose: Motion['pose']) {
  return (p.x - pose.x) * Math.sin(p.yaw) - (p.z - pose.z) * Math.cos(p.yaw);
}

// The two rooms have independent origins and compass headings. The same
// rigid transform aligns the room mesh, the walking direction and velocity.
export function throughDoor(p: Portal, entry: Portal, pose: Motion['pose']) {
  const rotation = entry.yaw + Math.PI - p.yaw;
  const c = Math.cos(rotation),
    s = Math.sin(rotation);
  const [x, z] = approachPoint(entry, -sill);
  const dx = pose.x - p.x,
    dz = pose.z - p.z;
  return { rotation, x: x + c * dx - s * dz, z: z + s * dx + c * dz };
}

// Give the player's collision disk room to straddle the sill. Past its
// midpoint the adjoining room takes over, including the other two jambs.
export function walkBoundary(plan: Plan, doors: Portal[]) {
  return plan.boundary.flatMap(([x, z], side) => {
    const yaw = (side * Math.PI) / 2,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    const distance = (p: Portal) => (p.x - x) * c + (p.z - z) * s;
    const points: Point[] = [[x, z]];
    for (const door of doors
      .filter((p) => Math.cos(yaw - p.yaw) > 0.99)
      .sort((a, b) => distance(a) - distance(b))) {
      for (const [lateral, out] of [
        [-0.5, 0],
        [-0.5, 0.4],
        [0.5, 0.4],
        [0.5, 0],
      ]) {
        points.push([door.x + lateral * c + out * s, door.z + lateral * s - out * c]);
      }
    }
    return points;
  });
}

export function approachPoint(p: Portal, inset = 0.4): [number, number] {
  return [p.x - inset * Math.sin(p.yaw), p.z + inset * Math.cos(p.yaw)];
}

// Keep the usable width constant even for a diagonal approach. A radius
// alone also picks a door when looking past the jamb or standing beside it.
export function facesDoor(p: Portal, pose: Motion['pose'], reach: number) {
  const dx = p.x - pose.x,
    dz = p.z - pose.z;
  const s = Math.sin(p.yaw),
    c = Math.cos(p.yaw);
  const depth = dx * s - dz * c;
  const offset = dx * c + dz * s;
  const angle = pose.yaw - p.yaw;
  if (depth < 0 || depth > reach || Math.cos(angle) < 0.26) return false;
  if (reach <= 0.6)
    return Math.abs(offset) < 0.46 && (Math.cos(angle) > 0.5 || offset * Math.sin(angle) >= 0);
  return Math.abs(offset - depth * Math.tan(angle)) <= 0.59;
}

export function destinations(layout: Layout, index: number) {
  return layout.rooms.flatMap((r, i) => (r.parent === index || layout.rooms[index].parent === i ? [i] : []));
}

// Orient a doorway toward its pin on the plan. Search other clear wall sections
// when a window, a sofa, or another door blocks the preferred wall.
export function doorways(layout: Layout | undefined, index: number, nav: Motion, exit?: string) {
  const linked = layout ? destinations(layout, index) : [];
  if (!linked.length && !exit) return [];
  const [[l, t], , [r, b]] = nav.plan.boundary;
  const candidates: Portal[] = [];
  const walls = [
    [0, l, t, r - l],
    [Math.PI / 2, r, t, b - t],
    [Math.PI, r, b, r - l],
    [-Math.PI / 2, l, b, b - t],
  ];
  for (const [side, [yaw, x, z, w]] of walls.entries()) {
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    for (let d = 0.63; d < w - 0.58; d += 0.28) {
      const px = x + cos * d,
        pz = z + sin * d;
      if (
        nav.plan.windows.some((o) => o.side === side && Math.hypot(px - o.x, pz - o.z) < o.width / 2 + 0.65)
      )
        continue;
      if (
        [0.34, 0.65, 0.95].every((a) =>
          [-0.19, 0.19].every((u) => nav.isFree(px - a * sin + u * cos, pz + a * cos + u * sin)),
        )
      )
        candidates.push({ x: px, z: pz, yaw, to: -1, name: '' });
    }
  }
  const result: Portal[] = [];
  const place = (to: number, name: string, bearing: number) => {
    const score = (a: Portal) => {
      const distance = Math.hypot(a.x - nav.plan.spawn[0], a.z - nav.plan.spawn[1]);
      const close = Math.max(0, 1.55 - distance);
      return Math.cos(a.yaw - bearing) * 6 - Math.hypot(a.x, a.z) * 0.18 - close * 3;
    };
    const available = candidates
      .filter((p) => result.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 1.27))
      .sort((a, b) => score(b) - score(a));
    // A clear patch may be isolated behind a bed or a row of cabinets.
    const selected = available.find((p) => nav.canReach(...approachPoint(p)));
    if (selected) result.push({ ...selected, to, name });
  };
  if (layout) {
    const source = layout.rooms[index];
    for (const to of linked) {
      const dest = layout.rooms[to];
      place(to, dest.name, Math.atan2(dest.x - source.x, source.y - dest.y) - (source.north * Math.PI) / 180);
    }
  }
  if (exit) place(EXIT, exit, Math.PI);
  return result;
}
export function suites(city: City, plans: Plan[], originals: Home[]): Home[] {
  const byId = (id: string) => plans.find((p) => p.id === id)!;
  const homes = originals.map((h): Home =>
    h.id === 'demo-harbor'
      ? harborHome(h)
      : h.id !== 'demo-daylight'
        ? h
        : {
            ...h,
            layout: {
              drawing: '/v007/plan.svg',
              width: 13.6,
              rooms: [
                { name: 'Living room', x: 0.3, y: 0.45, north: 0, parent: null, plan: h.plan },
                { name: 'Sunroom', x: 0.78, y: 0.31, north: 0, parent: 0, plan: sunroom() },
                { name: 'Gallery', x: 0.78, y: 0.77, north: 0, parent: 0, plan: byId('lounge') },
              ],
            },
          },
  );
  const used = new Set(homes.map((h) => h.buildingId));
  for (const [venue, title, stop, id] of [
    ['cafe', 'Common Coffee', 'Back Bay', 'lounge'],
    ['market', 'Harbor Market', 'Harbor Point', 'studio'],
    ['garage', 'Beacon Garage', 'Beacon Hill', 'passage'],
  ] as const) {
    const p = city.stops.find((s) => s.name === stop)!.pos;
    const f = city
      .nearBuildings(...p, 120)
      .map((b) => city.fronts.get(b.id))
      .filter((f) => f && !used.has(f.building.id) && city.walkable(f.step))
      .sort(
        (a, b) =>
          Math.hypot(a!.step[0] - p[0], a!.step[1] - p[1]) - Math.hypot(b!.step[0] - p[0], b!.step[1] - p[1]),
      )[0];
    if (!f) continue;
    used.add(f.building.id);
    const base = byId(id);
    const plan: Plan = {
      ...base,
      id: 'venue-' + venue,
      objects: [],
      windows: [],
      rug: null,
      panorama: false,
      spawn: [0, 2.9],
      heading: 0,
      boundary: [
        [-5, -4],
        [5, -4],
        [5, 4],
        [-5, 4],
      ],
    };
    const add = (label: string, x: number, z: number, width: number, depth: number, height: number) => {
      plan.objects.push({
        id: String(plan.objects.length),
        label,
        x,
        z,
        width,
        depth,
        height,
        style: venue,
        shape: 'box',
        color: '#77543a',
        yaw: 0,
        score: 1,
        solid: true,
        evidence: [],
        source: 'semantic',
      });
    };
    if (venue === 'garage') {
      add('car', -2.7, 0, 2.1, 4.4, 1.51);
      add('car', 2.7, 0, 2.1, 4.4, 1.51);
    } else {
      add('counter', 0, -2, 6, 0.9, 1.12);
      for (const x of [-3, 3])
        for (const z of [0, 2.3])
          add(venue === 'cafe' ? 'table' : 'shelf', x, z, 1.5, 1.15, venue === 'cafe' ? 0.79 : 1.48);
    }
    homes.push({
      id: plan.id,
      title,
      plan,
      venue,
      kind: 'house',
      floor: 1,
      buildingId: f.building.id,
      demo: true,
    });
  }
  return homes;
}
