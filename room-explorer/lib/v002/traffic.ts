import { curb } from './site';

// Street coordinates are in metres. Increasing progress points west on Newbury
// and south on Exeter, with zero at the centre of the intersection.
export type Street = 'Newbury' | 'Exeter';
export type Aspect = 'red' | 'amber' | 'green';
export type Phase = Street | 'Walk' | 'Clearance';
type Player = { x: number; z: number; radius?: number };
type VehicleSpec = { body: 'sedan' | 'suv' | 'taxi' | 'van'; color: number; length: number; width: number };
export const vehicles: VehicleSpec[] = [
  { body: 'sedan', color: 0x384353, length: 4.69, width: 1.83 },
  { body: 'suv', color: 0xe8e7e2, length: 4.77, width: 1.94 },
  { body: 'taxi', color: 0xffb41b, length: 4.65, width: 1.85 },
  { body: 'sedan', color: 0x285382, length: 4.61, width: 1.85 },
  { body: 'van', color: 0xedece6, length: 5.15, width: 1.97 },
  { body: 'sedan', color: 0x9e2933, length: 4.64, width: 1.85 },
  { body: 'suv', color: 0x232b34, length: 4.83, width: 1.95 },
  { body: 'sedan', color: 0xbbc0c5, length: 4.65, width: 1.85 },
  { body: 'suv', color: 0x345c58, length: 4.75, width: 1.94 },
  { body: 'sedan', color: 0xefece3, length: 4.62, width: 1.83 },
];
export function vehicle(variant: number) {
  return vehicles[((variant % vehicles.length) + vehicles.length) % vehicles.length];
}

export type TrafficCar = {
  elevated?: boolean;
  indicator?: number;
  service?: 'bus' | 'truck';
  street: Street;
  variant: number;
  length: number;
  width: number;
  progress: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  cruise: number;
  braking: boolean;
  committed: boolean;
};

const STEP = 1 / 60;
const STOP = -10.1;
const EPSILON = 1e-6;
const BRAKE = 3.2;
const HEADWAY = 1.85;
const END = 151;
const GREEN = 10;
const AMBER = 2;
const CLEAR = 2;
const SLOT = GREEN + AMBER + CLEAR;
const CYCLE = 2 * SLOT + 5;

function position(car: TrafficCar) {
  car.x = car.street === 'Exeter' ? 0 : -car.progress;
  car.z = car.street === 'Exeter' ? car.progress : 0;
}

function lane(street: Street, starts: [number, number][]): TrafficCar[] {
  return starts.map(([progress, variant], i) => {
    const { length, width } = vehicle(variant);
    const cruise = 7.3 + ((i * 7) % 11) * 0.13;
    const braking = street === 'Exeter' && progress < 0 && progress > -36;
    const car = {
      street,
      progress,
      variant,
      length,
      width,
      cruise,
      braking,
      committed: progress > STOP + EPSILON,
      speed: braking ? 0 : cruise,
      x: 0,
      z: 0,
      yaw: street === 'Exeter' ? Math.PI : Math.PI / 2,
    };
    position(car);
    return car;
  });
}

export class TrafficSimulation {
  private lanes = {
    Newbury: lane('Newbury', [
      [131, 6],
      [78, 5],
      [39, 0],
      [15, 1],
      [-4, 2],
      [-24, 3],
      [-58, 9],
      [-91, 6],
      [-122, 8],
    ]),
    Exeter: lane('Exeter', [
      [114, 7],
      [82, 4],
      [43, 5],
      [-12.6, 3],
      [-20, 1],
      [-27, 0],
      [-63, 8],
      [-104, 9],
      [-142, 6],
    ]),
  };
  // Stable order for the renderer even when a vehicle loops off screen.
  readonly cars = [...this.lanes.Newbury, ...this.lanes.Exeter];
  private tick = 0;
  private remaining = 0;
  get time() {
    return this.tick * STEP;
  }
  get phase(): Phase {
    const t = this.time % CYCLE;
    if (t >= 2 * SLOT) return 'Walk';
    if (t % SLOT >= GREEN + AMBER) return 'Clearance';
    return t < SLOT ? 'Newbury' : 'Exeter';
  }
  signal(street: Street): Aspect {
    if (street !== this.phase) return 'red';
    return (this.time % CYCLE) % SLOT < GREEN ? 'green' : 'amber';
  }
  // Pedestrians walk parallel to moving traffic. Even during the dedicated
  // scramble, keep the hand up if a vehicle is stranded on the crossing.
  walk(direction: Street) {
    if (this.phase !== 'Walk' && this.signal(direction) !== 'green') return false;
    const through = direction === 'Exeter' ? 'Newbury' : 'Exeter';
    return !this.lanes[through].some(
      (c) => c.progress + c.length / 2 > STOP + EPSILON && c.progress - c.length / 2 < 10,
    );
  }
  blocked(x: number, z: number, radius: number) {
    return this.cars.some((car) => {
      const dx = Math.abs(x - car.x),
        dz = Math.abs(z - car.z);
      const along = (car.street === 'Exeter' ? dz : dx) - car.length / 2;
      const across = (car.street === 'Exeter' ? dx : dz) - car.width / 2;
      return Math.max(0, along) ** 2 + Math.max(0, across) ** 2 <= radius * radius;
    });
  }

  advance(dt: number, player: Player | null) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.remaining += dt;
    while (this.remaining + 1e-10 >= STEP) {
      this.move('Exeter', this.lanes.Newbury, player);
      this.move('Newbury', this.lanes.Exeter, player);
      this.tick++;
      this.remaining -= STEP;
    }
  }

  private move(street: Street, cross: TrafficCar[], player: Player | null) {
    const cars = this.lanes[street],
      aspect = this.signal(street);
    // A late or obstructed car must finish crossing before other traffic
    // enters, even if the timer has already granted the next green.
    const occupied = cross.some(
      (c) => c.progress + c.length / 2 > STOP + EPSILON && c.progress - c.length / 2 < 3,
    );
    const px = street === 'Exeter' ? player?.z : -(player?.x ?? 0);
    const lateral = Math.abs((street === 'Exeter' ? player?.x : player?.z) ?? Infinity);
    const radius = player?.radius ?? 0.32;
    let ahead: TrafficCar | undefined;
    for (const c of cars) {
      const nose = c.progress + c.length / 2;
      const before = STOP - nose;
      // Reserve the crossing once a walker leaves the curb. If the signal
      // changes mid-crossing, keep yielding until they reach the far sidewalk.
      // Cars already alongside the walker must clear the crossing.
      const aheadOfBumper = px !== undefined && px >= nose + radius;
      const playerAhead =
        player &&
        px !== undefined &&
        px >= c.progress &&
        (radius < 0.5
          ? lateral < curb && (aheadOfBumper || lateral < c.width / 2 + radius)
          : lateral < c.width / 2 + radius + 0.28);
      let room = playerAhead ? px - radius - nose - 0.65 : Infinity;
      const stopping = c.speed ** 2 / (2 * BRAKE);
      if (
        aspect === 'amber' &&
        (this.tick % (CYCLE * 60)) % (SLOT * 60) === GREEN * 60 &&
        before < stopping &&
        c.speed > 1
      )
        c.committed = true;
      if (before >= -EPSILON && (aspect === 'red' || (aspect === 'amber' && !c.committed) || occupied))
        room = Math.min(room, before);
      // Match the preceding vehicle's speed with a time gap. The hard room
      // bound is a last resort if the player steps out immediately in front.
      let target = Math.min(c.cruise, Math.sqrt(2 * BRAKE * Math.max(0, room)));
      if (ahead) {
        const gap = ahead.progress - ahead.length / 2 - nose - HEADWAY;
        room = Math.min(room, gap);
        target = Math.min(target, Math.max(0, ahead.speed + 0.9 * (gap - c.speed * 0.93)));
      }
      const next = Math.max(c.speed - 4.8 * STEP, Math.min(target, c.speed + 2.65 * STEP));
      const speed = Math.min(next, Math.max(0, room) / STEP);
      c.braking = speed < c.speed - 0.003 || speed < 0.35;
      c.speed = speed;
      c.progress += speed * STEP;
      if (c.progress + c.length / 2 > STOP + EPSILON) c.committed = true;
      position(c);
      ahead = c;
    }
    // Recycle only when out of sight and when the lane has room.
    const first = cars[0],
      last = cars[cars.length - 1];
    if (first.progress > END && last.progress > -END + 12) {
      cars.push(cars.shift()!);
      first.progress = -END;
      first.committed = false;
      first.speed = Math.min(last.speed, first.cruise);
      position(first);
    }
  }
}
