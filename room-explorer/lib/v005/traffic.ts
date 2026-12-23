import type { PedestrianClearance } from '../v006/clearance';
import type { Point } from '../navigation';
import { vehicle, type Street, type TrafficCar } from '../v002/traffic';
import { curb, type Parked } from '../v003/district';
import { TrafficSimulation as StreamingTraffic } from '../v003/traffic';
import { grid } from './site';

// Reserve the left lane for the player. The shared simulation follows
// each street's direction from the Boston centerline data.
export const laneOffset = 1.48;

// Include mirrors, bumpers and a small margin around the rendered sport car.
// The other cars always align with a street axis.
export const halfLength = 2.25,
  halfWidth = 1.17,
  roadEdge = curb - 0.05;
type Bounds = { x: number; z: number; halfX: number; halfZ: number; fx: number; fz: number };
export const bounds = ([x, z]: Point, yaw: number): Bounds => {
  const fx = Math.sin(yaw),
    fz = -Math.cos(yaw);
  return {
    x,
    z,
    fx,
    fz,
    halfX: Math.abs(fx) * halfLength + Math.abs(fz) * halfWidth,
    halfZ: Math.abs(fz) * halfLength + Math.abs(fx) * halfWidth,
  };
};

export function isTraffic(car: Parked): car is TrafficCar {
  return 'progress' in car;
}

export function verticalCar(car: Parked) {
  return car.yaw === 0 || car.yaw === Math.PI;
}

export function carBounds(car: Parked) {
  const { body } = vehicle(car.variant);
  const halfW = body === 'van' ? 1.17 : body === 'suv' ? 1.15 : 1.1,
    halfL = body === 'van' ? 2.67 : body === 'suv' ? 2.49 : 2.43;
  const vert = verticalCar(car);
  return { w: vert ? halfW : halfL, h: vert ? halfL : halfW };
}

// Sweep the car along its heading. Its projection and the obstacle's
// projection must overlap on all four separating axes at the same time.
function clearance(p: Bounds, car: Parked, reverse: boolean) {
  const x = car.x - p.x,
    z = car.z - p.z;
  const { w, h } = carBounds(car);
  const fx = reverse ? -p.fx : p.fx,
    fz = reverse ? -p.fz : p.fz,
    ax = Math.abs(fx),
    az = Math.abs(fz);
  if (Math.abs(x * fz - z * fx) > halfWidth + az * w + ax * h + 1e-7) return Infinity;
  const along = x * fx + z * fz,
    extent = halfLength + ax * w + az * h;
  let entry = along - extent,
    exit = along + extent;
  if (ax > 1e-7) {
    entry = Math.max(entry, (Math.sign(fx) * x - p.halfX - w) / ax);
    exit = Math.min(exit, (Math.sign(fx) * x + p.halfX + w) / ax);
  } else if (Math.abs(x) > p.halfX + w) return Infinity;
  if (az > 1e-7) {
    entry = Math.max(entry, (Math.sign(fz) * z - p.halfZ - h) / az);
    exit = Math.min(exit, (Math.sign(fz) * z + p.halfZ + h) / az);
  } else if (Math.abs(z) > p.halfZ + h) return Infinity;
  return exit < 0 || exit < entry ? Infinity : Math.max(0, entry);
}

// Look far enough ahead for a full stop from 15 m/s. Each corner must
// remain on either strip of asphalt, including during a right turn.
function toCurb(p: Bounds, reverse: boolean) {
  const x = p.x - grid.crossX(grid.indexX(p.x)),
    z = p.z - grid.crossZ(grid.indexZ(p.z));
  const fx = reverse ? -p.fx : p.fx,
    fz = reverse ? -p.fz : p.fz;
  let distance = Infinity;
  const edge = roadEdge;
  for (const a of [-halfLength, halfLength])
    for (const b of [-halfWidth, halfWidth]) {
      const px = x + a * fx - b * fz,
        pz = z + a * fz + b * fx;
      const tx = Math.abs(fx) > 1e-7 ? (edge - px * Math.sign(fx)) / Math.abs(fx) : Infinity;
      const tz = Math.abs(fz) > 1e-7 ? (edge - pz * Math.sign(fz)) / Math.abs(fz) : Infinity;
      const onX = Math.abs(px) <= edge,
        onZ = Math.abs(pz) <= edge;
      if (!onX && !onZ) return 0;
      if (!onX && Math.abs(px + tz * fx) > edge) distance = Math.min(distance, tz);
      else if (!onZ && Math.abs(pz + tx * fz) > edge) distance = Math.min(distance, tx);
      else distance = Math.min(distance, Math.max(tx, tz));
    }
  return distance;
}

// Parking layouts belong to the map and are shared by all viewers. Keep
// the cars in the active tile local to this drive. Overlapping tiles reuse
// each car by its original stall even when an impact has moved it.
class Parking {
  private source: Parked[] = [];
  private cars: Parked[] = [];
  private stalls = new Map<string, Parked>();
  private originals: Parked[] = [];
  near = (ix: number, iz: number) => {
    const source = grid.parkingNear(ix, iz);
    if (this.source !== source) {
      const stalls = new Map<string, Parked>();
      // Leave occasional empty bays along each curb for cars to pass through.
      this.originals = source.filter((p) => {
        const along = verticalCar(p) ? p.z : p.x;
        return Math.abs(Math.floor(along / 17)) % 4 !== 3;
      });
      this.cars = this.originals.map((p) => {
        const key = p.x + ':' + p.z;
        const car = this.stalls.get(key) ?? { ...p };
        stalls.set(key, car);
        return car;
      });
      this.stalls = stalls;
      this.source = source;
    }
    return this.cars;
  };
  reset() {
    this.cars.forEach((car, i) => Object.assign(car, this.originals[i]));
  }
}

type Hold = { ix: number; iz: number; road: Street | 'both' };
// Leave the crossing reserved even during a brief standstill for a car
// already in it. Otherwise queued traffic can restart in front of us.
const waitDistance = 12.5;
export class TrafficSimulation extends StreamingTraffic {
  readonly terrain?: {
    edges(x: number, z: number): [Point, Point][];
    props(x: number, z: number): { x: number; z: number; r: number }[];
  };
  readonly pedestrians?: PedestrianClearance;
  readonly separate?: (c: TrafficCar) => boolean;
  blocksStep(p: Point) {
    return this.blocked(...p, 0.25) || !!this.pedestrians?.blocksFoot(p);
  }
  parkedPlayer: { p: Point; yaw: number } | null = null;
  crossingGap = Infinity;

  // Extra velocity along the vehicle's own axis after a bumper strike.
  // Keep it separate from the traffic controller, which only drives forward.
  private skids = new Map<Parked, number>();
  private readonly parking: Parking;
  constructor() {
    const parking = new Parking();
    super({ ...grid, parkingNear: parking.near }, laneOffset);
    this.parking = parking;
  }

  resetCollisions() {
    this.skids.clear();
    this.parking.reset();
  }

  longitudinalSpeed(car: Parked) {
    return (isTraffic(car) ? car.speed : 0) + (this.skids.get(car) ?? 0);
  }

  push(car: Parked, delta: number) {
    const speed = this.longitudinalSpeed(car) + delta;
    if (isTraffic(car)) {
      car.speed = Math.min(17, Math.max(0, speed));
      car.braking = true;
      if (speed >= 0) {
        this.skids.delete(car);
        return;
      }
    }
    this.skids.set(car, Math.max(-12, Math.min(12, speed)));
  }

  override advance(dt: number, player: Parameters<StreamingTraffic['advance']>[1]) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    super.advance(dt, player);
    for (const [car, speed] of this.skids) {
      const axis = verticalCar(car) ? 'z' : 'x';
      const cross = axis === 'x' ? 'z' : 'x';
      const sign = Math.sign(axis === 'x' ? -Math.sin(car.yaw) : -Math.cos(car.yaw));
      const dir = Math.sign(speed) * sign;
      const moving = isTraffic(car);
      const row = moving ? this.cars : this.grid.parkingNear(grid.indexX(car.x), grid.indexZ(car.z));
      const radius = (p: Parked) => (axis === 'x' ? carBounds(p).w : carBounds(p).h);
      const size = radius(car);
      let gap = Infinity;
      // Keep the struck vehicle out of the next bumper and the crosswalk.
      for (const next of row) {
        const ahead = (next[axis] - car[axis]) * dir;
        if (ahead > 0 && ahead < 8 && Math.abs(car[cross] - next[cross]) < 2.4)
          gap = Math.min(gap, ahead - size - radius(next) - 0.05);
      }
      if (!moving) {
        const station = car[axis];
        const junction = axis === 'x' ? grid.crossX(grid.indexX(station)) : grid.crossZ(grid.indexZ(station));
        if ((junction - station) * dir > 0) gap = Math.min(gap, Math.abs(junction - station) - 11.6);
      }
      const travel = Math.min(Math.max(gap, 0), Math.abs(speed) * dt);
      car[axis] += dir * travel;
      if (moving) car.progress += sign * dir * travel;
      const remaining = Math.abs(speed) - dt * 10;
      if (travel >= gap || remaining <= 0) this.skids.delete(car);
      else this.skids.set(car, Math.sign(speed) * remaining);
    }
  }

  drive(dt: number, pos: Point, yaw: number, turning: boolean, speed = 0) {
    const p = bounds(pos, yaw);
    let ix = grid.indexX(p.x),
      iz = grid.indexZ(p.z);
    const vertical = Math.abs(p.fz) > Math.abs(p.fx);
    const sign = Math.sign(vertical ? p.fz : p.fx) * (speed < 0 ? -1 : 1);
    let along = sign * (vertical ? grid.crossZ(iz) - p.z : grid.crossX(ix) - p.x);
    // The two carriageways of Commonwealth Ave are only 41 m apart.
    // Once clear of one, look ahead even if it is still the nearest.
    if (along < (turning ? -9.5 : -5.8)) {
      if (vertical) iz += sign;
      else ix += sign;
      along = sign * (vertical ? grid.crossZ(iz) - p.z : grid.crossX(ix) - p.x);
    }
    // Reserve the crossing early enough for occupied lanes to clear. On a
    // straight approach, cars in the adjacent lane can continue alongside.
    // A driver parked outside the junction shouldn't hold up traffic.
    const approaching = speed !== 0 || this.crossingGap < Infinity;
    let yieldAt: Hold | undefined;
    if (along < 9.5 || (approaching && along < waitDistance + 1.5 + Math.abs(speed) * 3.2))
      yieldAt = { ix, iz, road: turning || along < 9.5 ? 'both' : vertical ? 'Newbury' : 'Exeter' };
    this.advance(dt, { ...p, radius: 1.65, yieldAt });
    this.crossingGap =
      along > 9.5 && along < 38 && this.crossingBusy(ix, iz, vertical, turning)
        ? Math.max(0, along - waitDistance)
        : Infinity;
  }

  // Vehicles that have already entered must be allowed to finish crossing.
  private crossingBusy(ix: number, iz: number, vertical: boolean, turning: boolean) {
    const x = grid.crossX(ix),
      z = grid.crossZ(iz);
    return this.cars.some((c) => {
      const vert = c.street === 'Exeter';
      if (!turning && vertical === vert) return false;
      if (Math.abs(vert ? c.x - x : c.z - z) > 3) return false;
      const progress = (vert ? c.z - z : c.x - x) * (vert ? -Math.cos(c.yaw) : -Math.sin(c.yaw));
      return progress + c.length / 2 > -10.1 + 1e-6 && progress - c.length / 2 < 4;
    });
  }

  room(pos: Point, yaw: number, reverse = false, range = 24) {
    const p = bounds(pos, yaw);
    let distance = toCurb(p, reverse),
      moving = false;
    for (const cars of [this.grid.parkingNear(grid.indexX(p.x), grid.indexZ(p.z)), this.cars]) {
      for (const car of cars) {
        if (Math.abs(car.x - p.x) > range + 6 || Math.abs(car.z - p.z) > range + 6) continue;
        const d = clearance(p, car, reverse);
        if (d < distance) {
          distance = d;
          moving = cars === this.cars;
        }
      }
    }
    return { distance, moving };
  }
}
