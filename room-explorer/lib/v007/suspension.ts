import type { Impact } from '../v005/handling';
import { chassis } from './dynamics';
import type { Vehicle } from './vehicle';

// Angular compliance in radians per m/s². The short-travel GT settles faster
// than the higher centre of gravity and softer springs of the Summit.
const springs = {
  gt: { pitch: 0.0026, roll: 0.0046, frequency: 13, damping: 0.63, ride: 0.014, pivot: 0.35 },
  sedan: { pitch: 0.0036, roll: 0.0067, frequency: 10.7, damping: 0.55, ride: 0.031, pivot: 0.39 },
  suv: { pitch: 0.0049, roll: 0.0092, frequency: 9.6, damping: 0.49, ride: 0.052, pivot: 0.43 },
};

// Longer travel and lower natural frequencies let the body take a set
// progressively. The GT still settles more quickly than the taller SUV.
const springs8 = {
  gt: { pitch: 0.004, roll: 0.0064, frequency: 11.6, damping: 0.56, ride: 0.019, pivot: 0.35 },
  sedan: { pitch: 0.0055, roll: 0.0091, frequency: 9.4, damping: 0.49, ride: 0.037, pivot: 0.39 },
  suv: { pitch: 0.0071, roll: 0.0117, frequency: 8.2, damping: 0.46, ride: 0.058, pivot: 0.43 },
};

// Solve an underdamped spring relative to its moving base. Retain inertial
// velocity between samples so a curb pushes the wheels up before the shell,
// while a constant incline produces no perpetual squat or extra pitch.
class Spring {
  offset = 0;
  velocity = 0;
  private base = 0;
  reset(base: number) {
    this.base = base;
    this.offset = this.velocity = 0;
  }
  // The parent transform carries the wheels and the body along the same
  // ballistic arc. A falling road surface cannot tug on a free spring.
  detach(base: number, velocity = this.velocity) {
    this.base = base;
    this.velocity = velocity;
  }
  advance(base: number, load: number, frequency: number, damping: number, dt: number) {
    const u = (base - this.base) / dt;
    const x = this.offset - load,
      v = this.velocity - u;
    const a = frequency * damping,
      b = frequency * Math.sqrt(1 - damping * damping);
    const decay = Math.exp(-a * dt),
      c = decay * Math.cos(b * dt),
      s = (decay * Math.sin(b * dt)) / b;
    this.offset = load + x * c + (v + a * x) * s;
    this.velocity = u + v * c - (a * v + frequency * frequency * x) * s;
    this.base = base;
  }
}

type Support = { height: number; grade: number; bank: number; twist: number };
type Motion = {
  longitudinalAcceleration: number;
  lateralAcceleration: number;
  yaw: number;
  impact: Impact | null;
  wheelLoad?: readonly number[];
  airborne?: boolean;
  landingSpeed?: number;
};

export class Suspension {
  pitch = 0;
  roll = 0;
  height = 0;
  pivot = 0;
  private heave = new Spring();
  private fore = new Spring();
  private side = new Spring();
  private vehicle?: Vehicle;
  private heightAtLastTick = 0;
  private lastImpact?: number;
  private airborne = false;
  private landing = 0;

  constructor(private readonly dynamic = false) {}

  reset() {
    this.vehicle = undefined;
  }

  // Wheel coordinates remain in the terrain frame. Only the shell gets
  // these local offsets. A garage change or deck jump starts at rest.
  update(vehicle: Vehicle, road: Support, motion: Motion | null, dt: number) {
    const { pitch, roll, frequency, damping, ride, pivot } = (this.dynamic ? springs8 : springs)[vehicle];
    const { height, grade, bank, twist } = road;
    const airborne = this.dynamic && !!motion?.airborne;
    const landing = this.dynamic ? (motion?.landingSpeed ?? 0) : 0;
    if (!motion || vehicle !== this.vehicle || Math.abs(this.heightAtLastTick - height) > 0.45) {
      this.heave.reset(height);
      this.fore.reset(grade);
      this.side.reset(bank);
      this.vehicle = vehicle;
      this.lastImpact = motion?.impact?.id;
      this.pivot = pivot;
    } else if (dt > 0) {
      const { impact, yaw } = motion;
      let forward = motion.longitudinalAcceleration;
      let right = motion.lateralAcceleration;
      let heave = 0;
      if (airborne) {
        forward = right = 0;
        this.heave.detach(height, this.airborne ? undefined : 0);
        this.fore.detach(grade);
        this.side.detach(bank);
      } else if (this.dynamic) {
        if (motion.wheelLoad) {
          // Convert the load differences back to equivalent acceleration
          // about the centre of mass. On level ground these match the tire
          // forces. Uneven support, a bank or an unloaded wheel changes
          // the result without counting longitudinal transfer twice.
          const [fl, fr, rl, rr] = motion.wheelLoad;
          const spec = chassis[vehicle];
          // Each wheel reports a multiple of its own static load.
          const front = spec.front,
            rear = 1 - front;
          const vertical = (front * (fl + fr) + rear * (rl + rr)) / 2;
          const pitchMoment = front * rear * (rl + rr - (fl + fr)) * spec.wheelbase;
          const rollMoment = (front * (fl - fr) + rear * (rl - rr)) * 0.81;
          const load = 9.81 / (2 * spec.height);
          forward += 0.38 * (pitchMoment * load - forward);
          right += 0.38 * (rollMoment * load - right);
          heave = Math.max(-0.028, Math.min(0.017, (1 - vertical) * 0.044));
        }
        // The contact signal decays across several frames. Only its
        // rising edge transfers the downward velocity into compression.
        if (landing > 0 && (this.airborne || landing > this.landing)) {
          this.heave.detach(height, -Math.min(1.95, landing * 0.66));
        }
      }
      if (impact && impact.id !== this.lastImpact && impact.time < 0.2) {
        this.lastImpact = impact.id;
        const shock = Math.min(1, impact.speed / 12);
        const s = Math.sin(yaw),
          c = Math.cos(yaw);
        this.fore.velocity += (impact.nx * s - impact.nz * c) * shock * 0.68;
        this.side.velocity += (impact.nx * c + impact.nz * s) * shock * 1.04;
      }
      this.heave.advance(height, heave, frequency * 1.23, damping, dt);
      this.fore.advance(grade, Math.max(-15, Math.min(12, forward)) * pitch, frequency * 1.1, damping, dt);
      this.side.advance(bank, Math.max(-12, Math.min(12, right)) * roll, frequency, damping, dt);
    } else return;

    this.heightAtLastTick = height;
    this.airborne = airborne;
    this.landing = landing;
    // The wheel arch clears the tread by 29 mm at the model origin.
    // Reserve 6 mm for tyre flex, account for the diagonal wheel offset,
    // then let the bump stops carry the load at full compression.
    const clearance = 0.023 - Math.min(0.048, Math.abs(twist));
    const travel = 1.38 * Math.abs(this.fore.offset) + 0.81 * Math.abs(this.side.offset);
    let limit = Math.max(0, ride + clearance + (this.dynamic ? 0.024 : 0.012));
    // Compression consumes travel at every corner. A nose-first landing
    // still compresses the rear springs once the front hits its stops.
    if (this.dynamic && this.heave.offset < 0) {
      limit = Math.max(0.24 * limit, limit + 0.88 * this.heave.offset);
    }
    // Ease into the last third of travel. The loaded corner never rises
    // through the wheel arch, even during a braking turn over a curb.
    const end = limit / 3;
    const beyond = travel - (limit - end);
    const scale =
      this.dynamic && beyond > 0
        ? (limit - (end * end) / (end + beyond)) / travel
        : travel > limit
          ? limit / travel
          : 1;
    this.pitch = this.fore.offset * scale;
    this.roll = this.side.offset * scale;
    this.height = Math.max(travel * scale - clearance, ride + Math.min(0.042, this.heave.offset));
  }
}
