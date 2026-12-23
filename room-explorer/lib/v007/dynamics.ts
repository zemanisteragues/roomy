import { clamp, step as dt } from '../navigation';
import { vehicles, type Vehicle } from './vehicle';

// Distances are in metres, masses in kg. Positions are relative to the
// centre of mass. Inertia is the squared radius of gyration (I / mass).
export const chassis = {
  gt: { mass: 1490, wheelbase: 2.55, front: 0.51, height: 0.49, inertia: 1.62, grip: 10.9, stiffness: 11.2 },
  sedan: {
    mass: 1680,
    wheelbase: 2.68,
    front: 0.55,
    height: 0.55,
    inertia: 1.94,
    grip: 10.1,
    stiffness: 9.8,
  },
  suv: { mass: 2080, wheelbase: 2.72, front: 0.56, height: 0.71, inertia: 2.32, grip: 9.4, stiffness: 8.9 },
} as const;

export function steerWheel(angle: number, input: number, speed: number, vehicle: Vehicle) {
  const v = Math.abs(speed);
  const lock = Math.min(0.56, 0.104 + Math.atan((chassis[vehicle].wheelbase * 10) / (v * v + 4)));
  const goal = -input * lock;
  const returning = Math.abs(goal) < Math.abs(angle) || goal * angle < 0;
  const next = angle + clamp((goal - angle) * (returning ? 0.21 : 0.125), -0.042, 0.042);
  return Math.abs(next) < 1e-4 ? 0 : next;
}

// Per-axle tire forces in the car's current frame. The caller integrates the
// resulting world velocity independently of yaw, including collision impulses.
export class Drivetrain {
  longitudinal = 0;
  lateral = 0;
  slip = 0;
  handbrake = false;
  private load = 0;
  private rearLock = 0;

  reset() {
    this.longitudinal = this.lateral = this.slip = this.load = this.rearLock = 0;
    this.handbrake = false;
  }

  step(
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
    rough: boolean,
    recoil: boolean,
  ) {
    const spec = chassis[vehicle];
    const engine = vehicles[vehicle];
    const u = Math.abs(speed);
    const delta = -steer;
    const s = Math.sin(delta),
      c = Math.cos(delta);
    const rearArm = spec.wheelbase * spec.front,
      frontArm = spec.wheelbase - rearArm;
    const friction = spec.grip * grip * (rough ? (vehicle === 'suv' ? 0.88 : 0.76) : 1);
    const slope = clamp(grade, -0.24, 0.24) * 9.81;
    this.handbrake = handbrake;
    this.rearLock = clamp(this.rearLock + dt * (handbrake ? 11 : -6), 0, 1);
    const lock = this.rearLock;
    const rolling = 0.91 + u * u * 0.0029 + (rough ? 1.22 : 0);
    // Opposite pedal first brakes through zero. A released throttle coasts
    // and loses speed gradually. Holding the brake cannot reverse the car.
    const stopping = brake || (target * speed < 0 && u > 0.01);
    const pedal = target > 0 ? (target * engine.top) / 15 : target;
    let drive = 0;
    if (stopping) {
      // Keep a brake application stable in a turn. As the car moves
      // sideways, more of the tire force must act across the tread.
      const rollingSpeed = Math.hypot(speed, slide, yawRate * rearArm);
      const bite = (friction * 0.955 * u) / Math.max(0.01, rollingSpeed);
      // On a descent the last braking step also has to resist gravity.
      const hold = Math.max(0, u / dt - Math.sign(speed) * slope);
      drive = -Math.sign(speed) * Math.min(hold, engine.braking, bite);
    } else if (!recoil && pedal !== 0 && !handbrake) {
      const thrust =
        engine.acceleration *
        Math.sqrt(grip) *
        (pedal < 0 ? 0.64 : 1) *
        (1 - 0.24 * Math.min(1, u / engine.top) ** 2);
      const demand = Math.sign(pedal) * (pedal - speed);
      drive = Math.sign(pedal) * clamp(Math.abs(demand) < 0.001 ? demand / dt : demand * 4, -rolling, thrust);
    } else if (!recoil) drive = -Math.sign(speed) * (rolling + lock * friction * 0.44);
    drive = clamp(drive, -friction, friction);
    let ax = drive - slope;
    if (stopping || !pedal || handbrake) {
      if (u < 0.01 || (ax * speed < 0 && Math.abs(ax * dt) > u)) ax = -speed / dt;
    }
    // Dynamic normal loads and a friction ellipse make hard braking or
    // accelerating consume part of the available cornering force.
    this.load += (ax - this.load) * 0.14;
    const frontLoad = clamp(spec.front - (this.load * spec.height) / (9.81 * spec.wheelbase), 0.29, 0.78);
    const usage = clamp(Math.abs(drive) / friction, 0, 1);
    // Mild front brake bias leaves the rear axle enough lateral force
    // for a straight stop after countersteering out of a slide.
    const bias = stopping ? 0.036 : 0;
    const fxFront = Math.min(0.99, usage * (1 + bias / frontLoad));
    const fxRear = usage * (1 - bias / (1 - frontLoad));
    const limitFront = friction * frontLoad * Math.sqrt(1 - 0.91 * fxFront * fxFront);
    const limitRear = friction * (1 - frontLoad) * (1 - 0.91 * lock) * Math.sqrt(1 - 0.91 * fxRear * fxRear);
    const frontSide = slide + frontArm * yawRate;
    // Tire forces oppose each contact patch's sideways velocity, even in
    // reverse. Regularizing the denominator avoids a singularity at rest.
    const alphaF = Math.atan2(frontSide * c - speed * s, Math.max(3, Math.abs(speed * c + frontSide * s)));
    const alphaR = Math.atan2(slide - rearArm * yawRate, Math.max(3, u));
    const corner = spec.stiffness;
    const front = -limitFront * Math.tanh(corner * alphaF);
    const rear = -limitRear * Math.tanh(1.18 * corner * alphaR);
    const fy = front * c;
    ax -= front * s;
    const ay = fy + rear;
    const angular = (frontArm * fy - rearArm * rear) / spec.inertia;
    const spin = clamp(
      (yawRate + angular * dt) * Math.exp(-dt * (0.34 + 0.62 * lock + (stopping ? 1.1 * usage : 0))),
      -2.5,
      2.5,
    );
    this.lateral = ay;
    this.longitudinal = ax;
    const velocity = Math.hypot(slide, speed);
    const saturation = (Math.max(Math.abs(alphaF), Math.abs(alphaR)) - 0.073) * 3.7;
    const scrub = Math.max(lock, saturation, stopping ? Math.max(0, (usage - 0.86) * 3.5) : 0);
    this.slip = clamp(scrub, 0, 1) * clamp((velocity - 0.7) / 5, 0, 1);
    return { speed: speed + ax * dt, slide: slide + ay * dt, spin };
  }
}
