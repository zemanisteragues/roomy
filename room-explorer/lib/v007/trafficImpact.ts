import { clamp } from '../navigation';
import type { Driver } from './trafficLanes';
import type { TrafficCar } from '../v002/traffic';

export type Displacement = {
  offset: number;
  turn: number;
  speed: number;
  spin: number;
  skid?: number;
};

export function trafficMass(c: TrafficCar) {
  return c.service === 'bus'
    ? 11000
    : c.service === 'truck'
      ? 5900
      : c.length > 5
        ? 2310
        : c.width > 1.9
          ? 2020
          : 1570;
}

// The controller owns forward progress along the street. Impulses move the
// other car across that path and turn its body independently of the wheels.
export function trafficContact(c: Driver, playerMass: number, x: number, z: number, nx: number, nz: number) {
  const ratio = playerMass / trafficMass(c);
  const radius2 = (c.width ** 2 + c.length ** 2) / 12;
  const d = c.displacement;
  const axis = c.yaw + (d?.turn ?? 0);
  const s = Math.sin(axis),
    co = Math.cos(axis);
  const ahead = -s * nx - co * nz;
  const right = co * nx - s * nz;
  const lever = (x - c.x) * nz - (z - c.z) * nx;
  return {
    speed: c.speed * ahead + (d ? d.speed * right + d.spin * lever : 0),
    mobility: ratio * (1 + (lever * lever) / radius2),
    apply(impulse: number) {
      const change = -impulse * ratio;
      if (Math.abs(change * right) > 0.015 || Math.abs(change * lever) > 0.015) {
        const state = (c.displacement ??= { offset: 0, turn: 0, speed: 0, spin: 0 });
        state.speed = clamp(state.speed + change * right, -10, 10);
        state.spin = clamp(state.spin + (change * lever) / radius2, -2.35, 2.35);
      }
      return ahead * change;
    },
  };
}

export function displacedPose(c: TrafficCar, d: Displacement) {
  c.x += Math.cos(c.yaw) * d.offset;
  c.z -= Math.sin(c.yaw) * d.offset;
  c.yaw -= d.turn;
}

// Bounded spring return to the lane. A blocked recovery is retried from
// the last verified pose, without storing an ever increasing impulse.
export function settle(d: Displacement, dt: number, elevated: boolean) {
  const limit = elevated ? 0.72 : 2.48;
  const speed = d.speed - (4.6 * d.speed + 6 * d.offset) * dt;
  const spin = d.spin - (5.4 * d.spin + 9 * d.turn) * dt;
  const offset = clamp(d.offset + speed * dt, -limit, limit);
  const turn = clamp(d.turn + spin * dt, -0.49, 0.49);
  if (Math.abs(turn) + Math.abs(offset) + Math.abs(speed) + Math.abs(spin) < 0.002) return;
  return { offset, turn, speed, spin };
}
