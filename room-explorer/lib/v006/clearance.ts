import type { Point } from '../navigation';
import { halfLength, halfWidth } from '../v005/traffic';

export type Person = { x: number; z: number; strike?: (car: Vehicle, vx: number, vz: number) => boolean };
export type Vehicle = { p: Point; yaw: number };

// Allow room for shoulders, backpacks and swinging arms on both characters.
const radius = 0.42;
export const passingDistance = radius + 0.34;

// Work in the car's coordinates so that passing the end of a rotated
// bumper does not collide with an empty corner of its world-space bounds.
export function besideCar({ p, yaw }: Vehicle, { x, z }: Person) {
  const dx = x - p[0],
    dz = z - p[1];
  if (Math.abs(dx) > 4 || Math.abs(dz) > 4) return false;
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  const side = Math.max(0, Math.abs(dx * c + dz * s) - halfWidth);
  const end = Math.max(0, Math.abs(dx * s - dz * c) - halfLength);
  return side * side + end * end < radius * radius;
}

// The same nearby positions drive the player's walking, vehicle placement,
// approach braking and the last clearance check during a turn or skid.
export class PedestrianClearance {
  readonly nearby: Person[] = [];
  hits = 0;
  // A moving corner receives the translational and angular velocity of
  // the car. A route accepts just one impulse until its walker recovers.
  contact(p: Point, yaw: number, vx: number, vz: number, omega: number) {
    const car = { p, yaw };
    let drag = 0;
    for (const person of this.nearby) {
      if (!person.strike || !besideCar(car, person)) continue;
      const u = vx - omega * (person.z - p[1]),
        v = vz + omega * (person.x - p[0]);
      if (person.strike(car, u, v)) {
        this.hits++;
        drag += 0.025 + 0.035 * Math.min(1, Math.hypot(u, v) / 12);
      }
    }
    return Math.min(0.18, drag);
  }
  blocksFoot([x, z]: Point) {
    return this.nearby.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < passingDistance ** 2);
  }
  blocksCar(p: Point, yaw: number, manual = false) {
    const car = { p, yaw };
    return this.nearby.some((person) => (!manual || !person.strike) && besideCar(car, person));
  }
  speedLimit([x, z]: Point, yaw: number, reverse: boolean, manual = false) {
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    let gap = Infinity;
    for (const person of this.nearby) {
      if (manual && person.strike) continue;
      const dx = person.x - x,
        dz = person.z - z;
      const along = (dx * s - dz * c) * (reverse ? -1 : 1);
      if (along <= 0 || Math.abs(dx * c + dz * s) > halfWidth + radius) continue;
      gap = Math.min(gap, along - halfLength - radius - 0.36);
    }
    // Give the walker time to clear the lane and leave space at rest.
    return Math.sqrt(2 * 9 * Math.max(0, gap));
  }
}
