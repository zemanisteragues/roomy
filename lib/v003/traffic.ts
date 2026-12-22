import { TrafficSimulation as Crossing, vehicle, type TrafficCar, type Street } from '../v002/traffic';
import { district, type District } from './district';

type Player = {
  x: number;
  z: number;
  radius?: number;
  // Half-extents of the player's car along the map axes, including steering.
  halfX?: number;
  halfZ?: number;
  yieldAt?: { ix: number; iz: number; road: Street | 'both' };
};
type Lane = {
  index: number;
  road: Street;
  direction: number;
  origin: number;
  cars: TrafficCar[];
  sequence: number;
  spacing: number;
};
const STEP = 1 / 60,
  RANGE = 265,
  STOP = 10.1;
const noise = (i: number) => {
  let v = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  v = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
};

// Progress always increases along the lane, even on westbound and northbound
// streets where the car travels toward a smaller world coordinate.
function pose(lane: Lane, progress: number) {
  const vert = lane.road === 'Exeter',
    d = lane.direction;
  return {
    x: vert ? lane.origin : progress * d,
    z: vert ? progress * d : lane.origin,
    yaw: vert ? (d > 0 ? Math.PI : 0) : (-d * Math.PI) / 2,
  };
}

function carAt(lane: Lane, progress: number, variant: number): TrafficCar {
  const { width, length } = vehicle(variant);
  const cruise = 7.1 + noise(variant + lane.sequence + 2) * 2;
  return {
    street: lane.road,
    variant,
    length,
    width,
    speed: cruise,
    cruise,
    braking: false,
    committed: false,
    progress,
    ...pose(lane, progress),
  };
}

function nearestCrossing(lane: Lane, progress: number, { crossX, crossZ, indexX, indexZ }: District) {
  const p = progress * lane.direction;
  return lane.direction * (lane.road === 'Exeter' ? crossZ(indexZ(p)) : crossX(indexX(p)));
}

// New cars enter beyond the fog. Stay out of the intersection itself so
// a newly streamed car always sees the light before joining traffic.
function spawn(lane: Lane, progress: number, side: number, grid: District) {
  const crossing = nearestCrossing(lane, progress, grid);
  return Math.abs(progress - crossing) < 14 ? crossing + 14 * side : progress;
}
function add(lane: Lane, progress: number) {
  const seed = ++lane.sequence;
  lane.cars.push(carAt(lane, progress, Math.floor(noise(seed) * 10)));
  lane.spacing = 39 + noise(seed * 19) * 41;
}

function makeLane(
  road: Street,
  index: number,
  direction: number,
  offset: number,
  center: number,
  initial: TrafficCar[],
  grid: District,
): Lane {
  const vert = road === 'Exeter';
  const lane: Lane = {
    road,
    index,
    direction,
    origin: vert ? grid.crossX(index) - direction * offset : grid.crossZ(index) + direction * offset,
    cars: [],
    sequence: index * 1327 + (vert ? 13 : 71),
    spacing: 46,
  };
  // Keep the original starting queue, continuing out into the next blocks.
  for (const car of initial) {
    const intersection = nearestCrossing(lane, car.progress, grid);
    if (grid.direction && intersection !== 0 && Math.abs(car.progress - intersection) < 15) continue;
    Object.assign(car, pose(lane, car.progress));
    lane.cars.push(car);
  }
  for (let p = center + RANGE - 25; p > center - RANGE; p -= lane.spacing) {
    if (initial.length && Math.abs(p) < 182) continue;
    // Keep new cars out of the crossings until they see a green light.
    const intersection = nearestCrossing(lane, p, grid);
    if (Math.abs(p - intersection) < 15) continue;
    add(lane, p);
  }
  lane.cars.sort((a, b) => b.progress - a.progress);
  return lane;
}

// A moving simulation window keeps vehicles on the same roads as the map
// streams. Retain the lanes in use, add and recycle cars beyond the fog.
export class TrafficSimulation extends Crossing {
  private roads: Lane[] = [];
  private ticks = 0;
  private debt = 0;
  private lastX = NaN;
  private lastZ = NaN;
  private focusX = 0;
  private focusZ = 0;
  constructor(
    readonly grid: District = district,
    private readonly offset = 0,
  ) {
    super();
    this.refresh(0, 0);
  }
  get allCars() {
    return this.cars;
  }
  carsNear(x: number, z: number, radius: number) {
    return this.cars.filter((c) => (c.x - x) ** 2 + (c.z - z) ** 2 <= radius ** 2);
  }
  override get time() {
    return this.ticks * STEP;
  }
  private refresh(x: number, z: number) {
    const { indexX, indexZ } = this.grid;
    const ix = indexX(x),
      iz = indexZ(z);
    const shifted = ix !== this.lastX || iz !== this.lastZ;
    let changed = shifted;
    if (shifted) {
      const next: Lane[] = [];
      for (const road of ['Exeter', 'Newbury'] as const) {
        const vert = road === 'Exeter',
          c = vert ? ix : iz;
        const reach = vert ? 1 : 2;
        for (let i = c - reach; i <= c + reach; i++) {
          const direction = this.grid.direction?.(vert, i) ?? (vert ? 1 : -1);
          const center = (vert ? z : x) * direction;
          // Reset can return from many kilometres away in a single tick.
          const keep = this.roads.find(
            (l) =>
              l.road === road &&
              l.index === i &&
              l.cars.some((c) => Math.abs(c.progress - center) < RANGE / 2),
          );
          const initial = !this.roads.length && i === 0 ? this.cars.filter((v) => v.street === road) : [];
          const lane = keep ?? makeLane(road, i, direction, this.offset, center, initial, this.grid);
          // Only a teleport or reset can create a completely new lane directly
          // under the player. Leave room to start driving on that street.
          if (!keep && this.roads.length && this.offset && Math.abs(lane.origin - (vert ? x : z)) < 3) {
            lane.cars = lane.cars.filter((car) => Math.abs(car.progress - center) > 5);
          }
          next.push(lane);
        }
      }
      this.roads = next;
      this.lastX = ix;
      this.lastZ = iz;
    }
    for (const l of this.roads) {
      const center = (l.road === 'Exeter' ? z : x) * l.direction;
      while (l.cars.length && l.cars[0].progress > center + RANGE + 30) {
        l.cars.shift();
        changed = true;
      }
      while (l.cars.length && l.cars.at(-1)!.progress < center - RANGE - 30) {
        l.cars.pop();
        changed = true;
      }
      const rear = l.cars.at(-1);
      if (!rear || rear.progress > center - RANGE + l.spacing) {
        add(l, spawn(l, center - RANGE, -1, this.grid));
        changed = true;
      }
      // When moving faster than traffic, replenish the far end as well.
      if (l.cars[0].progress < center + RANGE - 81) {
        const lead = carAt(l, spawn(l, center + RANGE, 1, this.grid), Math.floor(noise(++l.sequence) * 10));
        l.cars.unshift(lead);
        changed = true;
      }
    }
    if (changed) {
      this.cars.length = 0;
      for (const l of this.roads) this.cars.push(...l.cars);
    }
  }

  override walk(street: Street) {
    const { crossX, crossZ } = this.grid;
    if (this.phase !== 'Walk' && this.signal(street) !== 'green') return false;
    const vertical = street === 'Newbury';
    const through = this.roads.find(
      (l) => l.road !== street && l.index === (vertical ? this.lastX : this.lastZ),
    );
    if (!through) return true;
    const crossing = through.direction * (vertical ? crossZ(this.lastZ) : crossX(this.lastX));
    return !through.cars.some(
      (c) => c.progress + c.length / 2 > crossing - STOP + 1e-6 && c.progress - c.length / 2 < crossing + 10,
    );
  }

  override advance(dt: number, player: Player | null) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.debt += dt;
    if (player) {
      this.focusX = player.x;
      this.focusZ = player.z;
    }
    while (this.debt + 1e-10 >= STEP) {
      this.refresh(this.focusX, this.focusZ);
      for (const l of this.roads) this.updateLane(l, player);
      this.ticks++;
      this.debt -= STEP;
    }
  }

  private updateLane(l: Lane, player: Player | null) {
    const { crossX, crossZ, indexX, indexZ } = this.grid;
    const vert = l.road === 'Exeter',
      aspect = this.signal(l.road);
    const px = player ? (vert ? player.z : player.x) * l.direction : -Infinity;
    const lateral = player ? Math.abs(l.origin - (vert ? player.x : player.z)) : Infinity;
    const radius = player?.radius ?? 0.32;
    const along = (vert ? player?.halfZ : player?.halfX) ?? radius;
    const across = (vert ? player?.halfX : player?.halfZ) ?? radius;
    const hold = player?.yieldAt;
    const reserve =
      hold && (hold.road === 'both' || hold.road === l.road) && (vert ? hold.ix : hold.iz) === l.index;
    let ahead: TrafficCar | undefined;
    for (const c of l.cars) {
      const nose = c.progress + c.length / 2;
      const i = vert ? indexZ(nose * l.direction) : indexX(nose * l.direction);
      const crossing = l.direction * (vert ? crossZ(i) : crossX(i));
      const line = crossing - STOP - nose;
      let space = Infinity;
      if (line >= -1e-6) {
        const other = this.roads.find((k) => k.road !== l.road && k.index === i);
        // The crossing is measured to the street axis, not the lane offset.
        // Otherwise a car waiting just behind red can block cross traffic.
        const station = (other?.direction ?? 1) * (vert ? crossX(l.index) : crossZ(l.index));
        const busy = other?.cars.some(
          (v) =>
            v.progress + v.length / 2 > station - STOP + 1e-6 && v.progress - v.length / 2 < station + 3.5,
        );
        if (aspect !== 'amber') c.committed = false;
        if (aspect === 'amber' && c.speed > 1 && line < c.speed ** 2 / 6.4) c.committed = true;
        // Leave a gap for a turning driver. Traffic already inside the
        // intersection continues through instead of freezing mid-turn.
        const waiting = reserve && (vert ? hold.iz : hold.ix) === i;
        if (waiting || busy || aspect === 'red' || (aspect === 'amber' && !c.committed)) space = line;
      }
      // Anticipate a merge while the player is ahead of the bumper. Once
      // alongside, a car needs only its actual clearance to finish passing.
      // Otherwise both drivers can wait forever at the start of a right turn.
      const aheadOfNose = px >= nose + along;
      const buffer = player?.halfX ? 0.28 : 0;
      if (
        px >= c.progress &&
        (radius < 0.5
          ? lateral < 3.55 && (aheadOfNose || lateral < c.width / 2 + radius)
          : lateral < c.width / 2 + across + buffer + (aheadOfNose ? 0.28 : 0))
      ) {
        space = Math.min(space, px - along - nose - (player?.halfX ? 2.15 : 0.65));
      }
      let target = Math.min(c.cruise, Math.sqrt(6.4 * Math.max(0, space)));
      if (ahead) {
        const gap = ahead.progress - ahead.length / 2 - nose - 1.85;
        space = Math.min(space, gap);
        target = Math.min(target, Math.max(0, ahead.speed + 0.9 * (gap - c.speed * 0.93)));
      }
      const speed = Math.min(
        Math.max(0, space) / STEP,
        Math.max(c.speed - 4.8 * STEP, Math.min(target, c.speed + 2.65 * STEP)),
      );
      c.braking = speed < c.speed - 0.003 || speed < 0.35;
      c.speed = speed;
      c.progress += speed * STEP;
      if (vert) c.z = c.progress * l.direction;
      else c.x = c.progress * l.direction;
      ahead = c;
    }
  }
}
