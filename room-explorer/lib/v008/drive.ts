import { clamp, step as dt } from '../navigation';
import { chassis, Drivetrain } from '../v007/dynamics';
import { transmission, vehicles, type Vehicle } from '../v007/vehicle';
import { RoadSupport } from './support';

// Front drive fraction, throttle time constant, tire relaxation length,
// drag-limited speed and ratio of sliding to peak grip on dry asphalt.
const setup = {
  gt: { front: 0.28, lag: 0.115, relaxation: 0.47, top: 31, slide: 0.78 },
  sedan: { front: 0.82, lag: 0.165, relaxation: 0.58, top: 27, slide: 0.82 },
  suv: { front: 0.48, lag: 0.2, relaxation: 0.68, top: 24, slide: 0.84 },
};
const g = 9.81;

export function steering(angle: number, input: number, speed: number, car: Vehicle) {
  const v = Math.abs(speed);
  const rack = Math.min(0.55, 0.068 + Math.atan((chassis[car].wheelbase * 11.5) / (v * v + 5)));
  const target = -input * rack;
  const unwind = angle * target < 0 || Math.abs(angle) > Math.abs(target);
  const rate = (car === 'gt' ? 2.1 : car === 'sedan' ? 1.86 : 1.66) * (unwind ? 1.42 : 1);
  const next = angle + clamp((target - angle) * (unwind ? 0.195 : 0.11), -rate * dt, rate * dt);
  return Math.abs(next) < 1e-4 ? 0 : next;
}

// Integrate tire forces in the chassis frame, in newtons per kg. Handling
// resolves the resulting world velocity against buildings and other cars.
export class BostonDrive extends Drivetrain {
  readonly loads = [1, 1, 1, 1];
  private readonly angles = [0, 0, 0, 0];
  private pitchLoad = 0;
  private rollLoad = 0;
  private pressure = 0;
  private pedal = 0;
  private lock = 0;
  private gear = 0;
  private shift = 0;
  private model?: Vehicle;

  constructor(readonly road: RoadSupport) {
    super();
  }

  override reset() {
    super.reset();
    this.road.reset();
    this.resetForces();
  }

  private resetForces() {
    this.model = undefined;
    this.angles.fill(0);
    this.loads.fill(1);
    this.lateral = this.longitudinal = this.slip = 0;
    this.pressure = this.pedal = this.lock = this.gear = this.shift = this.pitchLoad = this.rollLoad = 0;
  }

  override step(
    vehicle: Vehicle,
    speed: number,
    slide: number,
    yawRate: number,
    steer: number,
    target: number,
    brake: boolean,
    handbrake: boolean,
    grip: number,
    grade: number,
    _rough: boolean,
    recoil: boolean,
  ) {
    if (vehicle !== this.model) {
      this.resetForces();
      this.model = vehicle;
    }
    const spec = chassis[vehicle],
      tune = setup[vehicle],
      road = this.road;
    this.handbrake = handbrake;
    const u = Math.abs(speed),
      v = Math.hypot(speed, slide);
    const stopping = brake || (target * speed < 0 && u > 0.025);
    this.pressure += ((stopping ? 1 : 0) - this.pressure) * (stopping ? 0.31 : 0.48);
    this.lock = clamp(this.lock + dt * (handbrake ? 9 : -4.8), 0, 1);
    const command = stopping || recoil || handbrake ? 0 : target > 0 ? target / 15 : target / 4;
    this.pedal += (command - this.pedal) * (1 - Math.exp(-dt / (command ? tune.lag : 0.056)));
    const { gear } = transmission(speed, vehicle);
    if (gear > this.gear && this.gear > 0 && this.pedal > 0.5 && this.shift === 0) this.shift = 0.15;
    this.gear = gear;
    this.shift = Math.max(0, this.shift - dt);
    if (road.airborne) {
      this.loads.fill(0);
      this.angles.fill(0);
      this.lateral = this.longitudinal = this.slip = 0;
      return { speed, slide, spin: yawRate };
    }

    const slope = clamp(grade, -0.34, 0.34) * g;
    const bank = clamp(road.bank, -0.28, 0.28) * g;
    const front = clamp(spec.front - (this.pitchLoad * spec.height) / (g * spec.wheelbase), 0.26, 0.81);
    // Outside tires take weight as the body rolls. Diagonally opposed
    // wheels compress together on a twisted contact plane.
    const transfer = clamp((this.rollLoad * spec.height) / (g * 1.62), -0.46, 0.46);
    const twist = clamp(road.twist * 2.35, -0.11, 0.11);
    const weightL = front * (0.5 + transfer);
    const weightR = (1 - front) * (0.5 + transfer);
    const fl = clamp(weightL + twist, 0, front);
    const rl = clamp(weightR - twist, 0, 1 - front);
    const clutch = 1 - 0.46 * Math.sin((Math.PI * this.shift) / 0.15);
    const thrust = vehicles[vehicle].acceleration * clutch * (1 - 0.42 * Math.min(1, u / tune.top) ** 2);
    const goal = command < 0 ? 5.2 : tune.top;
    // A spinning driven tire cannot transmit all the requested torque.
    // Release that demand progressively as rear slip builds, leaving the
    // tread capacity to catch the slide once the handbrake comes off.
    const rearSlip = Math.abs(slide - yawRate * spec.wheelbase * spec.front) / Math.max(4, u);
    const spinning = clamp((rearSlip - 0.085) * 4.2, 0, 1);
    const power =
      command * this.pedal > 0
        ? Math.sign(this.pedal) *
          (1 - 0.8 * spinning) *
          (0.26 + 0.74 * grip) *
          Math.min(Math.abs(this.pedal) * thrust * (command < 0 ? 0.67 : 1), Math.max(0, goal - u) * 3)
        : 0;
    const brakeShare = clamp(front + 0.045, 0.54, 0.82);
    const brakeDemand = this.pressure * (vehicle === 'gt' ? 10.1 : vehicle === 'sedan' ? 9.45 : 8.95);
    const sign = Math.sign(speed);
    const pace = clamp(v / 3, 0, 1);
    let ax = 0,
      ay = 0,
      torque = 0,
      peakSlip = 0;
    for (let i = 0; i < 4; i++) {
      const frontWheel = i < 2,
        left = i % 2 === 0;
      const weight = i === 0 ? fl : i === 1 ? front - fl : i === 2 ? rl : 1 - front - rl;
      const normal = weight * road.normal;
      const load = (normal * 2) / (frontWheel ? spec.front : 1 - spec.front);
      this.loads[i] = load;
      const arm = ((frontWheel ? 1 : 0) - spec.front) * spec.wheelbase;
      const x = left ? -0.81 : 0.81;
      const angle = frontWheel ? Math.atan2(-Math.tan(steer), 1 + (x * Math.tan(steer)) / spec.wheelbase) : 0;
      const s = Math.sin(angle),
        c = Math.cos(angle);
      const vx = speed - yawRate * x,
        vy = slide + yawRate * arm;
      const along = vx * c + vy * s,
        across = vy * c - vx * s;
      const raw = Math.atan2(across, Math.max(3.4, Math.abs(along)));
      // Tire deformation lags the steering rack over a short distance.
      const response = 1 - Math.exp(-dt * Math.max(9, Math.abs(along) / tune.relaxation));
      this.angles[i] += (raw - this.angles[i]) * response;
      const slip = this.angles[i] * pace + raw * (1 - pace);
      const soft = road.rough[i];
      const terrain = soft ? (vehicle === 'suv' ? 0.88 : 0.74) : 1;
      const capacity = spec.grip * grip * terrain * normal * clamp(1 - 0.085 * (load - 1), 0.78, 1.1);
      const axle = frontWheel ? front : 1 - front;
      const share = ((frontWheel ? brakeShare : 1 - brakeShare) * weight) / axle;
      const engine = power * (frontWheel ? tune.front : 1 - tune.front) * 0.5;
      const lock = frontWheel ? 0 : this.lock;
      const drag = (0.64 + 0.00195 * v * v + (soft ? 1.05 : 0)) * weight;
      const demand = engine - sign * (brakeDemand * share + drag + capacity * lock);
      // A rolling tire can turn under braking. The handbrake bypasses
      // that limit and locks the rear wheels independently of steering.
      const max = capacity * (stopping ? 0.94 : 0.975);
      const longitudinal = clamp(demand, -max, max);
      const remaining = Math.sqrt(Math.max(0, capacity ** 2 - longitudinal ** 2));
      const drop = clamp((Math.abs(slip) - 0.115) * 3.6, 0, 1);
      const friction = 1 - drop * (1 - tune.slide + 0.18 * (1 - grip));
      const lateral =
        -remaining * friction * (1 - 0.8 * lock) * Math.tanh(slip * spec.stiffness * (frontWheel ? 1 : 1.16));
      const forward = longitudinal * c - lateral * s,
        right = lateral * c + longitudinal * s;
      ax += forward;
      ay += right;
      torque += arm * right - x * forward;
      const skid = Math.max(0, Math.abs(demand) - capacity) / Math.max(capacity, 0.4);
      peakSlip = Math.max(peakSlip, lock, skid * 0.9, (Math.abs(slip) - 0.079) * 4.3);
    }
    this.pitchLoad += (ax - this.pitchLoad) * 0.16;
    this.rollLoad += (ay - this.rollLoad) * 0.13;
    this.lateral = ay;
    this.longitudinal = ax;
    this.slip = clamp(peakSlip, 0, 1) * clamp((v - 0.55) / 4, 0, 1);
    // Gravity is not a tire force. On a bank allow the car to settle
    // downslope while rolling, without side creep at a standstill.
    let forward = speed + (ax - slope) * dt;
    const side = slide + (ay - bank * pace) * dt;
    // Hold the car while drive torque builds from rest on a gradient.
    // Otherwise rollback triggers the opposite-pedal brake every other tick.
    if (target && u < 0.05 && forward * target < 0) forward = 0;
    if (!command && (forward * speed <= 0 || u < 0.02)) forward = 0;
    const damping =
      0.34 + 0.72 * spinning * (1 - this.lock) + 0.58 * this.lock + this.pressure * 0.96 + 2 * (1 - pace);
    const spin = clamp((yawRate + (torque * dt) / spec.inertia) * Math.exp(-damping * dt), -2.5, 2.5);
    if (!command && v < 0.032 && Math.abs(spin) < 0.04) {
      this.angles.fill(0);
      this.longitudinal = this.lateral = this.slip = 0;
      return { speed: 0, slide: 0, spin: 0 };
    }
    return { speed: forward, slide: side, spin };
  }
}
