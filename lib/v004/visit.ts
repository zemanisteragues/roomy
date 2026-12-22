import type { RideVisual } from '../../components/v002/BuildingInterior';

const progress = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => {
  const u = progress(x);
  return u * u * (3 - 2 * u);
};

// All distances are in the building's local coordinates. The street looks
// down -Z, while the upstairs apartment faces the other way across the hall.
const cabin = -11.28,
  unitDoor = -6.05,
  stepInside = 0.48;
const openTime = 0.8,
  liftDoorTime = 0.85,
  pace = 2.8,
  ramp = 0.27;
const walkTime = (from: number, to: number) => ramp + Math.abs(to - from) / pace;
const hallTime = walkTime(unitDoor + stepInside, cabin);

// Ramp up from rest, maintain the same pace on both sides of a threshold,
// then come to a complete stop. Short sidewalks need a shorter approach.
function walk(from: number, to: number, seconds: number) {
  const duration = walkTime(from, to);
  if (seconds <= 0) return from;
  if (seconds >= duration) return to;
  const v = Math.sign(to - from) * pace;
  if (seconds < ramp) return from + (v * seconds ** 2) / (2 * ramp);
  if (seconds > duration - ramp) return to - (v * (duration - seconds) ** 2) / (2 * ramp);
  return from + v * (seconds - ramp / 2);
}

export class Visit {
  readonly ride: RideVisual = { entry: 0, lift: 0, unit: 0, height: 0, floor: 1 };
  readonly camera = { x: 0, y: 1.61, z: 0, pitch: 0, yaw: 0 };
  readonly height: number;
  readonly duration: number;
  private readonly travel: number;
  private readonly board: number;
  private time = 0;
  stage: 'Entrance' | 'Lobby' | 'Elevator' | 'Hall' = 'Entrance';

  constructor(
    readonly floorNumber: number,
    readonly returning: boolean,
    readonly streetDistance = 2.05,
  ) {
    if (!Number.isInteger(floorNumber) || floorNumber < 1 || floorNumber > 40)
      throw new RangeError('Homes must be on floors 1 through 40.');
    if (!Number.isFinite(streetDistance) || streetDistance < 0.32 || streetDistance > 3.6)
      throw new RangeError('Begin the visit between 0.32 and 3.6 metres outside the door.');
    this.height = ((floorNumber - 1) * 33) / 10;
    this.travel = Math.min(4.55, 3.2 + (floorNumber - 2) * 0.16);
    this.board = openTime + walkTime(streetDistance, cabin);
    this.duration =
      floorNumber === 1
        ? openTime + walkTime(streetDistance, -stepInside)
        : this.board + 2 * liftDoorTime + this.travel + hallTime;
    this.advance(0);
  }

  get elapsed() {
    return this.time;
  }

  get floor() {
    return this.ride.floor;
  }

  get done() {
    return this.time >= this.duration;
  }

  // Positive on the street or inside the home, respectively. A landing on
  // the other floor must never come into view just because Z happens to match.
  get streetDepth() {
    return this.ride.height === 0 ? this.camera.z : -100;
  }

  get roomDepth() {
    if (this.floorNumber === 1) return -this.camera.z;
    return this.ride.height === this.height ? this.camera.z - unitDoor : -100;
  }

  advance(dt: number) {
    this.time = Math.min(this.duration, this.time + Math.max(0, dt));
    // Reverse the entire path and door choreography on the return trip.
    // The camera still turns to face the exit during either direction of travel.
    const t = this.returning ? this.duration - this.time : this.time;
    const c = this.camera,
      r = this.ride;
    r.entry = ease(t / openTime);
    if (this.floorNumber === 1) {
      c.z = walk(this.streetDistance, -stepInside, t - openTime);
      c.yaw = this.returning ? Math.PI : 0;
      return;
    }

    const board = this.board,
      depart = board + liftDoorTime,
      arrive = depart + this.travel,
      leave = arrive + liftDoorTime;
    const rise = ease((t - depart) / this.travel);
    r.height = this.height * rise;
    r.floor = 1 + Math.round((this.floorNumber - 1) * rise);
    r.lift =
      ease((t - board + 1.85) / 0.7) -
      ease((t - board - 0.05) / 0.7) +
      ease((t - arrive - 0.05) / 0.7) -
      ease((t - leave - 1.05) / 0.7);
    r.unit = ease((t - this.duration + 1.54) / 0.78);
    c.z =
      t < board
        ? walk(this.streetDistance, cabin, t - openTime)
        : walk(unitDoor + stepInside, cabin, this.duration - t);
    r.entry *= 1 - ease((-c.z - 0.6) / 2.1);
    c.y = r.height + 1.61;
    const boarding = this.returning ? hallTime : board,
      arrival = this.returning ? this.duration - depart : arrive;
    const turn = ease((this.time - arrival + 2.07) / 1.85);
    c.yaw = turn * Math.PI;
    c.pitch =
      0.115 * ease((this.time - boarding + 1.15) / 1.15) -
      0.14 * turn +
      0.025 * ease((this.time - arrival - liftDoorTime) / 1.3);
    this.stage = c.z >= 0 ? 'Entrance' : c.z <= -10 ? 'Elevator' : r.height === 0 ? 'Lobby' : 'Hall';
  }
}
