import { displacedPose, settle } from '../v007/trafficImpact';
import { recoverLane } from '../v008/collision';
import { signals, aspect, stopBar, demand } from '../v007/traffic';
import {
  placeOnRoad,
  tangent,
  locate,
  side,
  roomToPass,
  blinker,
  type Lane,
  type Driver,
} from '../v007/trafficLanes';
import { skySettings, atmosphere } from './atmosphere';
import { vehicle, type TrafficCar } from '../v002/traffic';
import type { Point } from '../navigation';
import { PedestrianClearance } from './clearance';
import { sidewalks } from './sidewalks';
import { TrafficSimulation, halfLength, halfWidth, isTraffic } from '../v005/traffic';
import { length } from '../v005/site';
import type { City, Street } from './city';

const key = ([x, z]: Point) => Math.round(x * 2) + ',' + Math.round(z * 2);
const start = (l: Lane) => l.points[0],
  end = (l: Lane) => l.points.at(-1)!;
function place(c: Driver) {
  if (c.lane.width) {
    placeOnRoad(c);
    if (c.displacement) displacedPose(c, c.displacement);
    return;
  }
  const [x, z] = locate(c.lane, c.at);
  c.yaw = tangent(c.lane, c.at);
  c.x = x + Math.cos(c.yaw) * 1.72;
  c.z = z - Math.sin(c.yaw) * 1.72;
}

// Test the two oriented rectangles, including diagonal parking on curves.
// Traffic yaw is the inverse of the player's heading.
export function parkedOverlap(c: TrafficCar, parked: NonNullable<TrafficSimulation['parkedPlayer']>) {
  return overlaps(c, ...parked.p, parked.yaw, halfWidth, halfLength);
}

function overlaps(c: TrafficCar, x: number, z: number, yaw: number, hw: number, hl: number, struck = false) {
  const dx = x - c.x,
    dz = z - c.z;
  if (Math.abs(dx) > 11 || Math.abs(dz) > 11) return false;
  const u = Math.cos(c.yaw),
    v = Math.sin(c.yaw),
    a = Math.cos(yaw),
    b = Math.sin(yaw);
  const parallel = Math.abs(u * a - v * b),
    cross = Math.abs(v * a + u * b);
  // Allow a struck car to move out of contact. Use the same skin as the
  // player impulse solver while the car is displaced.
  const w = c.width / 2 + (struck ? 0.09 : 0.12),
    l = c.length / 2 + (struck ? 0.06 : 0.12);
  return (
    Math.abs(u * dx - v * dz) < w + hw * parallel + hl * cross &&
    Math.abs(v * dx + u * dz) < l + hl * parallel + hw * cross &&
    Math.abs(a * dx + b * dz) < hw + w * parallel + l * cross &&
    Math.abs(b * dx - a * dz) < hl + l * parallel + w * cross
  );
}

// Traffic stays on the surveyed polylines. Keep nearby cars across cell
// boundaries and only introduce new ones outside the visible 152 m range.
export class BostonTraffic extends TrafficSimulation {
  override readonly terrain: City['terrain'];
  override readonly pedestrians = new PedestrianClearance();
  readonly walkers: ReturnType<typeof sidewalks>;
  private readonly byStreet = new Map<Street, Lane[]>();
  private readonly exits = new Map<string, Lane[]>();
  private drivers: Driver[] = [];
  readonly v007: boolean;
  readonly v008: boolean;
  override readonly separate: ((c: TrafficCar) => boolean) | undefined = undefined;
  private elapsed = 0;
  private last: Point = [Infinity, Infinity];
  private refill = 0;
  constructor(private city: City) {
    super();
    this.terrain = city.terrain;
    this.v007 = !!city.v007;
    this.v008 = !!city.v008;
    const network = this.v007 ? signals(city) : undefined;
    const decks = city.decks;
    if (decks) this.separate = (c) => Boolean(c.elevated) !== decks.upper && decks.over(c.x, c.z);
    this.walkers = sidewalks(city, this.cars);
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
        const lane: Lane = { street, points, distances, end: distances.at(-1)! };
        if (network) {
          lane.width = city.roadWidth(street.name);
          lane.signal = network.get(street)?.[reverse ? 'start' : 'end'];
          lane.elevated = street.id === decks?.id;
        }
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
      if (this.separate?.(c)) return false;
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
    const volume = this.v007 ? demand(skySettings.hour) : 1;
    const spacing = this.v007 ? Math.round(67 / volume) : 84;
    const limit = this.v007 ? Math.round(45 * volume) : 42;
    for (const street of this.city.nearStreets(...p, 225))
      for (const l of this.byStreet.get(street) ?? []) {
        const seed = Math.abs(Math.round(start(l)[0] * 53 + start(l)[1] * 13));
        for (
          let d = this.v007
            ? 17 + (seed % Math.max(5, Math.min(33, Math.floor(l.end - 34))))
            : 12 + (seed % 56);
          d < l.end - (this.v007 ? 17 : 8);
          d += spacing
        ) {
          const variant = (d + seed) % 10;
          const service =
            this.v007 && l.end > 80 && (seed + d) % 13 === 0 ? ((seed + d) % 2 ? 'bus' : 'truck') : undefined;
          const { width, length } = service
            ? { width: 2.4, length: service === 'bus' ? 8.8 : 6.8 }
            : vehicle(variant);
          const cruise = this.v007
            ? ((/interstate|expressway/i.test(street.name) ? 14 : 6.4) + ((seed + d) % 24) * 0.1875) *
              (service ? 0.82 : 1)
            : 6.2 + (seed % 24) * 0.1;
          const c: Driver = {
            lane: l,
            service,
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
          if (
            this.v007 &&
            !service &&
            l.end > 100 &&
            d < l.end - 55 &&
            /^(FT|TF)$/.test(street.direction) &&
            !l.elevated &&
            !/interstate|tunnel|expressway|highway|ramp|morrissey/i.test(street.name) &&
            !this.city.bridges.includes(street.id)
          ) {
            // On wide one-way streets the left curb can accommodate
            // parallel parking while keeping a full through lane open.
            if ((seed + d) % 4 === 0) {
              c.shift = { from: -2.94, to: -2.94, run: 1, begin: d - 2 };
              c.parkedUntil = this.elapsed + 12 + (seed % 36);
              c.speed = 0;
            } else if ((seed + d) % 9 === 1) {
              c.parkingAt = d + 23;
            }
          }
          place(c);
          const distance = Math.hypot(c.x - p[0], c.z - p[1]);
          if (
            distance < (reset ? 14 : 155) ||
            distance > 225 ||
            (this.parkedPlayer && parkedOverlap(c, this.parkedPlayer)) ||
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
      if (this.drivers.length >= limit) break;
      if (!this.drivers.some((v) => (c.x - v.x) ** 2 + (c.z - v.z) ** 2 < 100)) this.drivers.push(c);
    }
    this.cars.splice(0, this.cars.length, ...this.drivers);
  }
  private next(c: Driver) {
    const choices: Lane[] = [];
    let best: Lane | undefined,
      weight = -0.25;
    for (const option of this.exits.get(key(end(c.lane))) ?? []) {
      if (option.street === c.lane.street) continue;
      const score =
        Math.cos(tangent(option, 0) - c.yaw) + (option.street.name === c.lane.street.name ? 0.5 : 0);
      if (this.v007 && Math.cos(tangent(option, 0) - c.yaw) > -0.32 && option.end > 12) choices.push(option);
      if (score > weight) {
        best = option;
        weight = score;
      }
    }
    if (this.v007 && choices.length > 1 && !c.service) {
      const hash = Math.abs(Math.round(c.cruise * 113 + end(c.lane)[0] + end(c.lane)[1] * 3));
      if (hash % 3 === 0) return choices.find((d) => d !== best) ?? best;
    }
    return best;
  }
  // Keep recoil with its driver. The original grid's skid controller moves
  // along world axes, whereas these cars must track their own curved lane.
  override push(car: Parameters<TrafficSimulation['push']>[0], delta: number) {
    if (!isTraffic(car)) return;
    if (
      this.v007 &&
      'parkedUntil' in car &&
      car.parkedUntil !== undefined &&
      (Math.abs(delta) > 0.05 || !!(car as Driver).displacement)
    ) {
      const driver = car as Driver;
      driver.parkedUntil = undefined;
      driver.shift = { from: side(driver), to: 1.72, run: 16, begin: driver.at };
    }
    if (this.v008 && (car as Driver).displacement?.skid) (car as Driver).parkingAt = undefined;
    car.speed = this.v008
      ? Math.max(-18, Math.min(30, car.speed + delta))
      : Math.max(-9, Math.min(17, car.speed + delta));
    car.braking = true;
  }
  private obstructedAfterHit(c: Driver) {
    const distance = (c.length - c.width) / 2;
    const s = Math.sin(c.yaw),
      co = Math.cos(c.yaw);
    for (const t of [-distance, 0, distance]) {
      const x = c.x + s * t,
        z = c.z + co * t;
      if (!this.city.onLand(x, z) || this.city.obstructed(x, z, c.width / 2)) return true;
    }
    return false;
  }
  override drive(dt: number, p: Point, yaw: number) {
    this.advance(dt, { x: p[0], z: p[1] }, yaw);
  }
  override advance(dt: number, player: Parameters<TrafficSimulation['advance']>[1], yaw?: number) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.elapsed += dt;
    if (!player) return;
    const pos: Point = [player.x, player.z];
    if (this.elapsed >= this.refill || length(pos, this.last) > 35) this.populate(pos);
    this.walkers.update(...pos);
    const vehicle = yaw === undefined ? this.parkedPlayer : { p: pos, yaw };
    const decks = this.city.decks;
    const upper = !!decks?.upper && decks.over(...pos);
    // Resolve the vertical layer once per driver instead of projecting
    // the interchange geometry for every pair in both collision passes.
    if (decks) for (const c of this.drivers) c.upper = !!c.elevated && decks.over(c.x, c.z);
    const pedestrians = [];
    const nearby = this.pedestrians.nearby;
    nearby.length = 0;
    // Walkers on the sidewalk give way to the people waiting at a curb.
    const crossing = this.walkers.crossings;
    for (const path of this.walkers.routes) {
      const p = path.step(
        this.elapsed,
        dt,
        !upper && yaw === undefined ? pos : null,
        upper ? null : vehicle,
        crossing,
      );
      const d2 = (p.x - pos[0]) ** 2 + (p.z - pos[1]) ** 2;
      if (d2 < 121 ** 2) pedestrians.push(p);
      if (d2 < 24 ** 2 && !(decks?.upper && decks.over(p.x, p.z)))
        nearby.push(path.strike ? { x: p.x, z: p.z, strike: path.strike } : p);
    }
    for (const c of this.drivers) {
      const sin = Math.sin(c.yaw),
        cos = Math.cos(c.yaw);
      let gap = 80;
      const elevated = c.upper;
      const sameLevel = !this.separate?.(c);
      let cruise = c.cruise;
      if (this.v007) {
        cruise *=
          1 - 0.18 * atmosphere.rain.value - 0.33 * atmosphere.snow.value - 0.15 * atmosphere.fog.value;
        if (c.parkedUntil !== undefined) {
          if (this.elapsed < c.parkedUntil || !roomToPass(c, this.drivers, 1.72)) {
            c.indicator = this.elapsed + 1.5 > c.parkedUntil ? 1 : 0;
            c.speed = 0;
            continue;
          }
          c.parkedUntil = undefined;
          c.shift = { from: side(c), to: 1.72, begin: c.at, run: 16 };
        }
        if (c.parkingAt !== undefined) {
          const remaining = c.parkingAt - c.at;
          if (remaining <= 17 && !c.shift) {
            if (roomToPass(c, this.drivers, -2.94))
              c.shift = { from: side(c), to: -2.94, begin: c.at, run: 16 };
            else c.parkingAt = undefined;
          }
          if (c.parkingAt !== undefined) {
            cruise = Math.min(4.7, cruise);
            gap = remaining;
            if (remaining < 0.08) {
              c.speed = 0;
              c.parkingAt = undefined;
              c.parkedUntil = this.elapsed + 25;
              c.indicator = 0;
              continue;
            }
          }
        }
        const remaining = c.lane.end - c.at;
        if (remaining <= 32 && !c.planned) c.planned = this.next(c);
        c.indicator = blinker(c);
        if (c.indicator && !c.shift) cruise = Math.min(5.9, cruise);
        const arm = c.lane.signal;
        if (arm && !c.committed) {
          const approach = remaining - stopBar - c.length / 2 - 0.35;
          const light = aspect(arm, this.elapsed);
          if (approach < -1e-5 || (light === 'amber' && c.speed > 1 && approach < (c.speed * c.speed) / 9))
            c.committed = true;
          else if (light !== 'green') gap = Math.min(gap, approach);
        }
      }
      const avoid = (x: number, z: number, r: number, front = r) => {
        const dx = x - c.x,
          dz = z - c.z,
          along = -sin * dx - cos * dz;
        if (along > 0 && along < 26 && Math.abs(cos * dx - sin * dz) < c.width / 2 + 0.24 + r)
          gap = Math.min(gap, along - c.length / 2 - 0.86 - front);
      };
      // Let a following driver see the pavement past the player's rear
      // bumper. The old circular proxy stopped even tall vans under the eye.
      if (sameLevel && yaw === undefined) avoid(...pos, player.radius ?? 0.3);
      if (vehicle && sameLevel) {
        const parallel = Math.abs(Math.cos(c.yaw + vehicle.yaw)),
          cross = Math.abs(Math.sin(c.yaw + vehicle.yaw));
        const following = yaw === undefined ? 0 : 3.35;
        // A clear neighbouring lane permits a pass. Reserve both the
        // outward and return distances, stay put at junctions and in bends.
        if (
          this.v007 &&
          yaw === undefined &&
          !c.service &&
          !c.parkingAt &&
          c.lane.end - c.at > 48 &&
          c.at > 12 &&
          !c.lane.elevated &&
          Math.abs(tangent(c.lane, c.at + 35) - c.yaw) < 0.17
        ) {
          const dx = vehicle.p[0] - c.x,
            dz = vehicle.p[1] - c.z;
          const ahead = -dx * sin - dz * cos;
          const across = dx * cos - dz * sin;
          const changing = c.shift && c.at < c.shift.begin + c.shift.run;
          if (
            !changing &&
            ahead > 12 &&
            ahead < 25 &&
            side(c) > 0 &&
            Math.abs(across) < 1.1 &&
            parallel > 0.94 &&
            roomToPass(c, this.drivers, -1.72)
          ) {
            c.shift = { from: side(c), to: -1.72, begin: c.at, run: 12 };
          }
        }
        avoid(
          ...vehicle.p,
          halfWidth * parallel + halfLength * cross,
          halfLength * parallel + halfWidth * cross + following,
        );
      }
      if (
        this.v007 &&
        c.shift &&
        c.shift.to === -1.72 &&
        // Begin merging before the junction. A close neighbour will
        // still hold the turning car at the swept overlap check below.
        (c.lane.end - c.at < 30 ||
          (c.at > c.shift.begin + c.shift.run + 18 && roomToPass(c, this.drivers, 1.72)))
      ) {
        c.shift = { from: -1.72, to: 1.72, begin: c.at, run: 12 };
      }
      if (!elevated) for (const p of pedestrians) avoid(p.x, p.z, 0.39);
      for (const other of this.drivers) {
        if (c === other || elevated !== other.upper) continue;
        avoid(other.x, other.z, other.width / 2 + 0.22, other.length / 2);
        // Overtake slower vehicles only on a clear, long one-way stretch.
        // A red-light queue stays together.
        if (
          this.v007 &&
          c.lane === other.lane &&
          !c.shift &&
          c.at > 15 &&
          !c.service &&
          !c.parkingAt &&
          c.lane.street.direction &&
          !c.lane.elevated &&
          c.lane.end - c.at > 100 &&
          other.speed > 1.8 &&
          !other.braking &&
          c.cruise > other.cruise + 1.65 &&
          other.at - c.at > 16 &&
          other.at - c.at < 26 &&
          roomToPass(c, this.drivers, -1.72)
        ) {
          c.shift = { from: side(c), to: -1.72, run: 12, begin: c.at };
        }
      }
      const target = Math.min(cruise, Math.sqrt(9 * Math.max(0, gap)));
      const struck = c.displacement;
      const sliding = this.v008 && !!struck?.skid;
      const grip = struck && this.v008 ? 1 - 0.2 * atmosphere.wet.value - 0.36 * atmosphere.snow.value : 1;
      c.braking = sliding || c.speed > target + 0.2 || c.speed < 0 || (this.v007 && target < 0.2);
      if (sliding) c.speed *= Math.exp(-0.62 * grip * dt);
      else if (c.speed < 0) c.speed = Math.min(0, c.speed + 12 * dt);
      else c.speed += Math.max(-10 * dt, Math.min(3 * dt, target - c.speed));
      // Allow a struck car to skid past its normal stopping gap. The
      // overlap checks below still protect people, vehicles and buildings.
      const motion = Math.max(
        -c.at,
        this.v007 && !sliding ? Math.min(dt * c.speed, Math.max(0, gap)) : dt * c.speed,
      );
      if (motion === 0 && !struck) continue;
      const oldLane = c.lane,
        oldAt = c.at,
        oldIncoming = c.incoming,
        oldPlanned = c.planned,
        oldShift = c.shift,
        wasCommitted = c.committed;
      c.at += motion;
      c.progress += motion;
      if (c.at >= c.lane.end) {
        const lane = c.planned ?? this.next(c);
        if (!lane) {
          c.speed = 0;
          c.progress -= motion;
          c.at = oldAt;
          continue;
        }
        if (this.v007) {
          c.incoming = c.lane;
          c.planned = undefined;
          c.committed = false;
          c.shift = undefined;
        }
        c.at -= c.lane.end;
        c.lane = lane;
      }
      if (struck && this.v008) {
        // Steer clear after a head-on strike instead of repeatedly driving
        // into the same bumper. Hold a sideswipe's offset while passing.
        let evade = 0;
        if (sameLevel && yaw !== undefined && !elevated && Math.hypot(player.x - c.x, player.z - c.z) < 7) {
          const axis = c.yaw + struck.turn;
          const across = (player.x - c.x) * Math.cos(axis) - (player.z - c.z) * Math.sin(axis);
          if (Math.cos(axis + yaw) < -0.75) evade = struck.offset - across + (across > 0 ? -1 : 1) * 3.1;
          else if (across * struck.offset < 0) evade = struck.offset;
        }
        c.displacement = recoverLane(struck, dt, !!elevated, grip, evade);
      } else if (struck) c.displacement = settle(struck, dt, !!elevated);
      place(c);
      // Rotation may bring a corner back into the player even when the
      // centres are separating. Try the translation without that rotation
      // before rejecting it and zeroing the struck vehicle's momentum.
      if (
        this.v008 &&
        struck &&
        c.displacement &&
        vehicle &&
        sameLevel &&
        overlaps(c, ...vehicle.p, vehicle.yaw, halfWidth, halfLength, true)
      ) {
        c.yaw += c.displacement.turn - struck.turn;
        c.displacement.turn = struck.turn;
        c.displacement.spin = 0;
      }
      // Lane changes at polyline joins can rotate a corner sideways into
      // an obstacle outside the previous forward cone. Reject that step.
      if (
        (vehicle && sameLevel && overlaps(c, ...vehicle.p, vehicle.yaw, halfWidth, halfLength, !!struck)) ||
        (struck && !elevated && this.obstructedAfterHit(c)) ||
        this.drivers.some(
          (o) => o !== c && elevated === o.upper && overlaps(c, o.x, o.z, -o.yaw, o.width / 2, o.length / 2),
        ) ||
        (!elevated &&
          pedestrians.some((p) => {
            const dx = p.x - c.x,
              dz = p.z - c.z;
            if (Math.abs(dx) > 6 || Math.abs(dz) > 6) return false;
            const u = Math.cos(c.yaw),
              v = Math.sin(c.yaw);
            return (
              Math.abs(u * dx - v * dz) < c.width / 2 + 0.35 &&
              Math.abs(v * dx + u * dz) < c.length / 2 + 0.35
            );
          }))
      ) {
        c.lane = oldLane;
        c.planned = oldPlanned;
        c.incoming = oldIncoming;
        c.shift = oldShift;
        c.committed = wasCommitted;
        c.at = oldAt;
        c.progress -= motion;
        if (struck) c.displacement = { ...struck, speed: 0, spin: 0 };
        c.speed = 0;
        c.braking = true;
        place(c);
      }
    }
  }
}
