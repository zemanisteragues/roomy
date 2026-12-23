import type { Point } from '../navigation';
import type { City, Street } from '../v006/city';
import type { TrafficCar } from '../v002/traffic';
import type { Walker } from '../v006/sidewalks';
import { besideCar, passingDistance } from '../v006/clearance';

export const crosswalk = 9.1;
export const stopBar = 12;
export type Approach = {
  street: Street;
  start: boolean;
  // Unit vector facing outwards along the road, away from the junction.
  center: Point;
  dx: number;
  dz: number;
  half: number;
  seed: number;
  axis: number;
  incoming: boolean;
};
type Ends = { start?: Approach; end?: Approach };
const cache = new WeakMap<City, Map<Street, Ends>>();

// The street painter, pedestrian routes, signal masts and car controller all
// use the very same survey endpoint. Don't put a signal on a curve, bridge,
// motorway or a short segment where two stopping zones could overlap.
export function signals(city: City) {
  const cached = cache.get(city);
  if (cached) return cached;
  const result = new Map<Street, Ends>();
  const groups = new Map<string, Approach[]>();
  const spans = new Set(city.bridges);
  for (const street of city.streets) {
    const half = city.roadWidth(street.name) / 2;
    if (
      half < 3 ||
      spans.has(street.id) ||
      /interstate|tunnel|expressway|highway|ramp|morrissey|private|alley/i.test(street.name)
    )
      continue;
    const path = street.path;
    if (path.length < 2) continue;
    for (const start of [true, false]) {
      const origin = path[start ? 0 : path.length - 1];
      const other = path[start ? path.length - 1 : 0];
      if (Math.hypot(other[0] - origin[0], other[1] - origin[1]) < 30) continue;
      let d = crosswalk;
      for (let k = 1; k < path.length; k++) {
        const a = path[start ? k - 1 : path.length - k];
        const b = path[start ? k : path.length - 1 - k];
        const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (span < d) {
          d -= span;
          continue;
        }
        const dx = (b[0] - a[0]) / span,
          dz = (b[1] - a[1]) / span;
        const key = origin.join(',');
        let group = groups.get(key);
        if (!group) groups.set(key, (group = []));
        group.push({
          street,
          start,
          center: [a[0] + d * dx, a[1] + d * dz],
          dx,
          dz,
          half,
          seed: Math.abs(Math.floor(origin[0] * 7 + origin[1] * 19)),
          axis: 0,
          incoming: street.direction !== (start ? 'FT' : 'TF'),
        });
        break;
      }
    }
  }
  for (const group of groups.values()) {
    if (group.length < 3) continue;
    const ref = group[0];
    let transverse = false;
    for (const arm of group) {
      const cosine = Math.abs(arm.dx * ref.dx + arm.dz * ref.dz);
      if (cosine < 0.7) arm.axis = 1;
      if (cosine < 0.5) transverse = true;
    }
    if (!transverse) continue;
    for (const arm of group) {
      let ends = result.get(arm.street);
      if (!ends) result.set(arm.street, (ends = {}));
      ends[arm.start ? 'start' : 'end'] = arm;
    }
  }
  cache.set(city, result);
  return result;
}

// All arms stop before the short WALK invitation. Walkers already in the
// crossing keep the rest of the pedestrian interval to clear both lanes.
const slot = 15,
  cycle = slot * 2 + 14;
export function phase(arm: Approach, time: number) {
  // Begin near the end of the afternoon green on the Back Bay stop.
  return (time + ((arm.seed + 26) % cycle)) % cycle;
}
export function aspect(arm: Approach, time: number) {
  const t = phase(arm, time) - arm.axis * slot;
  return t < 0 || t >= 12.5 ? 'red' : t < 10 ? 'green' : 'amber';
}
export function walkLight(arm: Approach, time: number) {
  const t = phase(arm, time);
  return t >= 2 * slot && t < 2 * slot + 3;
}

export function demand(hour: number) {
  if (hour < 5 || hour >= 23) return 0.43;
  if ((hour >= 7 && hour < 10) || (hour >= 16 && hour < 19)) return 1.45;
  return 1;
}

// Dynamic crossing route including the curbs and a short stretch of actual
// sidewalk beyond each side of the crossing. Every fixed step tests against
// the current pose of both vehicles and people, even for off-road driving.
export function crossingWalker(city: City, arm: Approach, fleet: TrafficCar[]): Walker | undefined {
  const {
    center: [x, z],
    half,
    dx,
    dz,
    seed,
  } = arm;
  const width = half + 1.07;
  const point = (across: number, along: number): Point => [
    x + dz * across + dx * along,
    z - dx * across + dz * along,
  ];
  const tail = (side: number) => {
    let d = 0;
    for (; d < 15; d += 0.55) {
      const p = point(side * width, d);
      if (!city.walkable(p) || !city.clearOfRoad(...p, 0.55)) break;
    }
    return Math.max(0, d - 0.55);
  };
  const left = tail(-1),
    right = tail(1);
  if (left < 1 || right < 1) return;
  for (let u = -width; u <= width; u += 0.5) if (!city.walkable(point(u, 0))) return;
  const at = (s: number) => point(Math.max(-width, Math.min(width, s)), Math.max(0, Math.abs(s) - width));
  const limit = width + right,
    min = -width - left;
  let dir = arm.start ? 1 : -1;
  let station = dir === 1 ? min : limit;
  let rest = 0,
    distance = 0;
  let [px, pz] = at(station);
  let now = { x: px, z: pz, yaw: Math.atan2(-dx, -dz), moving: false, distance: 0 };
  const speed = 1.43 + (seed % 9) * 0.028;
  return {
    id: 'cross-' + arm.street.id + '-' + arm.start,
    speed,
    at: () => now,
    step(time, dt, player, car) {
      if (rest > 0) rest -= dt;
      let next = Math.max(min, Math.min(limit, station + speed * dt * dir));
      const enter = station * dir <= -width && next * dir > -width;
      if (enter && !walkLight(arm, time)) next = -width * dir;
      let [u, v] = at(next);
      const blocked = (a: number, b: number) => {
        if (player && (player[0] - a) ** 2 + (player[1] - b) ** 2 < passingDistance ** 2) return true;
        if (car && besideCar(car, { x: a, z: b })) return true;
        return fleet.some((c) => {
          const ax = a - c.x,
            az = b - c.z;
          if (Math.abs(ax) > 6 || Math.abs(az) > 6 || (c.elevated && city.decks?.over(c.x, c.z)))
            return false;
          const co = Math.cos(c.yaw),
            si = Math.sin(c.yaw);
          return (
            Math.abs(co * ax - si * az) < c.width / 2 + 0.47 &&
            Math.abs(si * ax + co * az) < c.length / 2 + 0.47
          );
        });
      };
      if (blocked(px, pz)) {
        // Re-entry after fast travel may find a car in the previous footprint.
        for (const s of [min, limit, -width, width]) {
          const p = at(s);
          if (!blocked(...p)) {
            [px, pz] = p;
            next = station = s;
            u = px;
            v = pz;
            dir = s < 0 ? 1 : -1;
            break;
          }
        }
      }
      if (rest > 0 || blocked(u, v)) {
        next = station;
        u = px;
        v = pz;
      }
      const moving = next !== station;
      if (moving && (next === limit || next === min)) {
        dir *= -1;
        rest = 1.2 + (seed % 3);
      }
      const turn = moving ? Math.atan2(u - px, v - pz) - now.yaw : 0;
      const yaw = now.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-15 * dt));
      distance += Math.abs(next - station);
      station = next;
      px = u;
      pz = v;
      return (now = { x: px, z: pz, yaw, moving, distance });
    },
  };
}

export type SignalPost = { x: number; z: number; r: number; arm: Approach; side: number };
const hardware = new WeakMap<City, SignalPost[]>();
export function signalPosts(city: City) {
  const existing = hardware.get(city);
  if (existing) return existing;
  const posts: SignalPost[] = [];
  for (const ends of signals(city).values()) {
    for (const arm of [ends.start, ends.end]) {
      if (!arm) continue;
      const {
        center: [u, v],
        half,
        dx,
        dz,
      } = arm;
      for (const side of [1, -1]) {
        // Keep poles behind the curb, clear of the accessible crossing.
        const x = u + side * dz * (half + 0.67) - dx * 1.8;
        const z = v - side * dx * (half + 0.67) - dz * 1.8;
        if (!city.clearOfRoad(x, z, 0.2) || city.obstructed(x, z, 0.34) || !city.onLand(x, z)) continue;
        posts.push({ x, z, side, r: 0.114, arm });
      }
    }
  }
  hardware.set(city, posts);
  return posts;
}
