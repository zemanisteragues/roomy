import { vehicle, type TrafficCar } from '../v002/traffic';
import type { Point } from '../navigation';
import { TrafficSimulation } from '../v005/traffic';
import { length } from '../v005/site';
import type { City, Street } from './city';

type Lane = { street: Street; points: Point[]; distances: number[]; end: number };
type Driver = TrafficCar & { lane: Lane; at: number };
const key = ([x, z]: Point) => Math.round(x * 2) + ',' + Math.round(z * 2);
const start = (l: Lane) => l.points[0],
  end = (l: Lane) => l.points.at(-1)!;
function locate(l: Lane, d: number): Point {
  let k = 1;
  while (k < l.points.length - 1 && d > l.distances[k]) k++;
  const a = l.points[k - 1],
    b = l.points[k],
    t = (d - l.distances[k - 1]) / (l.distances[k] - l.distances[k - 1] || 1);
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
function tangent(l: Lane, d: number) {
  const a = locate(l, d - 1.6),
    b = locate(l, d + 1.6);
  return Math.atan2(a[0] - b[0], a[1] - b[1]);
}
function place(c: Driver) {
  const [x, z] = locate(c.lane, c.at);
  c.yaw = tangent(c.lane, c.at);
  c.x = x + Math.cos(c.yaw) * 1.72;
  c.z = z - Math.sin(c.yaw) * 1.72;
}

// Traffic stays on the surveyed polylines. Keep nearby cars across cell
// boundaries and only introduce new ones outside the visible 152 m range.
export class BostonTraffic extends TrafficSimulation {
  override readonly terrain: City['terrain'];
  private readonly byStreet = new Map<Street, Lane[]>();
  private readonly exits = new Map<string, Lane[]>();
  private drivers: Driver[] = [];
  private elapsed = 0;
  private last: Point = [Infinity, Infinity];
  private refill = 0;
  constructor(private city: City) {
    super();
    this.terrain = city.terrain;
    this.cars.length = 0;
    for (const street of city.streets) {
      if (city.roadWidth(street.name) < 6 || street.path.length < 2 || /tunnel|ramp/i.test(street.name))
        continue;
      const lanes: Lane[] = [];
      for (const reverse of [false, true]) {
        if (street.direction === (reverse ? 'FT' : 'TF')) continue;
        const points = reverse ? [...street.path].reverse() : street.path;
        const distances = [0];
        for (let i = 1; i < points.length; i++)
          distances.push(distances[i - 1] + length(points[i - 1], points[i]));
        const lane = { street, points, distances, end: distances.at(-1)! };
        if (lane.end < 1) continue;
        lanes.push(lane);
        const id = key(start(lane));
        if (!this.exits.has(id)) this.exits.set(id, []);
        this.exits.get(id)!.push(lane);
      }
      this.byStreet.set(street, lanes);
    }
  }
  override get time() {
    return this.elapsed;
  }
  override blocked(x: number, z: number, r: number) {
    return this.drivers.some((c) => {
      const dx = x - c.x,
        dz = z - c.z,
        u = Math.cos(c.yaw),
        v = Math.sin(c.yaw);
      return Math.abs(dx * u - dz * v) < c.width / 2 + r && Math.abs(dx * v + dz * u) < c.length / 2 + r;
    });
  }
  private populate(p: Point) {
    const reset = length(p, this.last) > 125;
    this.last = p;
    this.refill = this.elapsed + 4;
    this.drivers = reset ? [] : this.drivers.filter((c) => Math.hypot(c.x - p[0], c.z - p[1]) < 255);
    const candidates: Driver[] = [];
    for (const street of this.city.nearStreets(...p, 225))
      for (const l of this.byStreet.get(street) ?? []) {
        const seed = Math.abs(Math.round(start(l)[0] * 53 + start(l)[1] * 13));
        for (let d = 12 + (seed % 56); d < l.end - 8; d += 84) {
          const variant = (d + seed) % 10;
          const { width, length } = vehicle(variant);
          const cruise = 6.2 + (seed % 24) * 0.1;
          const c: Driver = {
            lane: l,
            at: d,
            progress: d,
            street: 'Newbury',
            variant,
            width,
            length,
            cruise,
            speed: cruise,
            committed: false,
            braking: false,
            x: 0,
            z: 0,
            yaw: 0,
          };
          place(c);
          const distance = Math.hypot(c.x - p[0], c.z - p[1]);
          if (
            distance < (reset ? 14 : 155) ||
            distance > 225 ||
            !this.city.onLand(c.x, c.z) ||
            this.city.obstructed(c.x, c.z, 1.3)
          )
            continue;
          candidates.push(c);
        }
      }
    const distance = (c: Driver) => (c.x - p[0]) ** 2 + (c.z - p[1]) ** 2;
    candidates.sort((a, b) => distance(a) - distance(b));
    for (const c of candidates) {
      if (this.drivers.length >= 42) break;
      if (!this.drivers.some((v) => (c.x - v.x) ** 2 + (c.z - v.z) ** 2 < 100)) this.drivers.push(c);
    }
    this.cars.splice(0, this.cars.length, ...this.drivers);
  }
  private next(c: Driver) {
    let best: Lane | undefined,
      weight = -0.25;
    for (const option of this.exits.get(key(end(c.lane))) ?? []) {
      if (option.street === c.lane.street) continue;
      const score =
        Math.cos(tangent(option, 0) - c.yaw) + (option.street.name === c.lane.street.name ? 0.5 : 0);
      if (score > weight) {
        best = option;
        weight = score;
      }
    }
    return best;
  }
  override drive(dt: number, p: Point) {
    this.advance(dt, { x: p[0], z: p[1], radius: 1.65 });
  }
  override advance(dt: number, player: Parameters<TrafficSimulation['advance']>[1]) {
    this.elapsed += dt;
    if (!player) return;
    const pos: Point = [player.x, player.z];
    if (this.elapsed >= this.refill || length(pos, this.last) > 35) this.populate(pos);
    for (const c of this.drivers) {
      const sin = Math.sin(c.yaw),
        cos = Math.cos(c.yaw);
      let gap = 80;
      const avoid = (x: number, z: number, r: number) => {
        const dx = x - c.x,
          dz = z - c.z,
          along = -sin * dx - cos * dz;
        if (along > 0 && along < 26 && Math.abs(cos * dx - sin * dz) < 1.2 + r)
          gap = Math.min(gap, along - 3.35 - r);
      };
      avoid(...pos, player.radius ?? 0.3);
      for (const other of this.drivers) if (c !== other) avoid(other.x, other.z, 2);
      const target = Math.min(c.cruise, Math.sqrt(9 * Math.max(0, gap)));
      c.braking = c.speed > target + 0.2;
      c.speed += Math.max(-10 * dt, Math.min(3 * dt, target - c.speed));
      const motion = dt * c.speed;
      c.at += motion;
      c.progress += motion;
      if (c.at >= c.lane.end) {
        const lane = this.next(c);
        if (!lane) {
          c.speed = 0;
          c.at = c.lane.end;
          continue;
        }
        c.at -= c.lane.end;
        c.lane = lane;
      }
      place(c);
    }
  }
}
