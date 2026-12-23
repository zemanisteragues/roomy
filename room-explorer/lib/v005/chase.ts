import type { TrafficCar } from '../v002/traffic';
import { outsideBlocked } from './outskirts';
import { blocked, grid } from './site';

// Sweep from the car toward the eye. A clear endpoint alone does not rule out
// a column, a narrow facade or a traffic signal between the two.
type Obstruction = (x: number, z: number, r: number) => boolean;
function clearance(
  x: number,
  z: number,
  dx: number,
  dz: number,
  reach: number,
  walking = false,
  obstructed?: Obstruction,
) {
  if (obstructed) {
    for (let d = 0.13; d <= reach + 0.13; d += 0.13) {
      if (obstructed(x + dx * d, z + dz * d, walking ? 0.24 : 0.45)) return Math.min(reach, d - 0.13);
    }
    return reach;
  }
  const ix = grid.indexX(x),
    iz = grid.indexZ(z);
  const fixtures = grid.fixturesNear(ix, iz);
  const cx = grid.crossX(ix),
    cz = grid.crossZ(iz);
  let limit = reach;
  function pole(px: number, pz: number, radius: number) {
    const u = px - x,
      v = pz - z;
    const along = u * dx + v * dz;
    if (along <= 0 || along - radius >= limit) return;
    if (walking) radius *= 0.67;
    const gap = Math.abs(u * dz - v * dx) - radius;
    // Pull in gradually as a turn sweeps the view across a post.
    const margin = walking ? 0.28 : 0.75;
    if (gap >= margin) return;
    const t = Math.max(0, gap / margin);
    const safe = Math.max(walking ? 0.1 : 1.25, along - radius);
    limit = Math.min(limit, safe + (reach - safe) * (t * t * (3 - 2 * t)));
  }
  for (const side of [-1, 1]) {
    pole(cx + side * 6.55, cz + 6.55, 0.61);
    pole(cx + side * 6.55, cz - 6.55, 0.61);
    pole(cx + side * 7.05, cz - side * 10.3, 0.31);
  }
  for (const [tx, tz] of fixtures.trees) pole(tx, tz, 0.54);
  for (const [lx, lz] of fixtures.lamps) pole(lx, lz, 0.35);

  for (let d = 0.15; d < limit + 0.15; d += 0.15) {
    const a = x + dx * d,
      b = z + dz * d;
    if (blocked(a, b, walking ? 0.24 : 0.45) || outsideBlocked(a, b))
      return Math.max(0, Math.min(limit, d - 0.15));
  }
  return limit;
}

// Sweep the line of sight against traffic as well as static structures.
// The camera pulls in before a vehicle's roof reaches the eye, and eases
// back out when the other lane clears. Traffic yaw is opposite player yaw.
export function trafficClearance(
  cars: TrafficCar[],
  x: number,
  z: number,
  dx: number,
  dz: number,
  reach: number,
  separate?: (c: TrafficCar) => boolean,
) {
  let safe = reach;
  for (const c of cars) {
    const u = c.x - x,
      v = c.z - z;
    const along = u * dx + v * dz;
    if (along <= 0 || along > reach + 4) continue;
    const across = Math.abs(u * dz - v * dx);
    if (across > 4 || separate?.(c)) continue;
    const s = Math.sin(c.yaw),
      h = Math.cos(c.yaw);
    const front = Math.abs(s * dx + h * dz),
      side = Math.abs(h * dx - s * dz);
    const gap = across - (c.width * front + c.length * side) / 2;
    if (gap >= 1.2) continue;
    const bumper = along - (c.length * front + c.width * side) / 2;
    const clear = Math.max(0, bumper - 0.28);
    const t = Math.max(0, (gap - 0.32) / 0.88);
    safe = Math.min(safe, clear + (reach - clear) * t * t * (3 - 2 * t));
  }
  return safe;
}

export class ChaseCamera {
  constructor(
    private readonly obstruction?: Obstruction,
    private readonly traffic?: TrafficCar[],
    private readonly separate?: (c: TrafficCar) => boolean,
  ) {}
  private yaw: number | null = null;
  private distance = 0;

  reset() {
    this.yaw = null;
  }

  private free(x: number, z: number, angle: number, reach: number) {
    const dx = -Math.sin(angle),
      dz = Math.cos(angle);
    const distance = this.traffic
      ? Math.max(3.2, trafficClearance(this.traffic, x, z, dx, dz, reach, this.separate))
      : reach;
    return clearance(x, z, dx, dz, distance, false, this.obstruction);
  }

  follow(
    x: number,
    z: number,
    heading: number,
    portrait: boolean,
    dt: number,
    orbit?: number,
    cinematic = false,
  ) {
    const first = this.yaw === null;
    const previous = this.yaw ?? heading;
    const delta = Math.atan2(Math.sin(heading - previous), Math.cos(heading - previous));
    const turn = delta * (1 - Math.exp(-16 * dt));
    this.yaw = previous + Math.max(-4.5 * dt, Math.min(4.5 * dt, turn));
    const reach = orbit ?? (portrait ? 7.7 : 6.8);
    let clear = this.free(x, z, this.yaw, reach);
    // Don't let an automatic orbit sweep through a lamp or tree and cut
    // abruptly to a roof close-up after a collision. Check the last angle
    // from the new position as well, since the car may still be sliding.
    if (cinematic && !first && clear < 5.5 && Math.abs(delta) < 0.65) {
      const held = this.free(x, z, previous, reach);
      if (held > clear + 0.6) {
        this.yaw = previous;
        clear = held;
      }
    }
    // While sliding, even the last sightline can intersect the post.
    // Prefer a nearby clear angle to shooting down at the car's roof.
    if (cinematic && clear < 5.5 && (first || dt > 0)) {
      const side = delta < 0 ? 1 : -1;
      for (const offset of [0.065, -0.065, 0.14, -0.14, 0.28, -0.28, 0.46, -0.46]) {
        const candidate = this.yaw + side * offset;
        const available = this.free(x, z, candidate, reach);
        if (available >= 5.5) {
          this.yaw = candidate;
          clear = available;
          break;
        }
      }
    }
    const dx = -Math.sin(this.yaw),
      dz = Math.cos(this.yaw);
    // Move inside the safe distance immediately, then ease back out after
    // clearing a corner. The camera keeps looking at the car as it moves.
    if (first || clear < this.distance) this.distance = clear;
    else this.distance += (clear - this.distance) * (1 - Math.exp(-5 * dt));
    const back = this.distance;
    return { x: x + dx * back, z: z + dz * back, yaw: this.yaw, back };
  }
}

// Orbit behind the walker. Keep the eye in front of any wall between the
// character and the desired camera, with a smooth return to full distance.
export class WalkCamera {
  constructor(
    private readonly obstruction?: Obstruction,
    private readonly traffic?: TrafficCar[],
    private readonly separate?: (c: TrafficCar) => boolean,
  ) {}
  private distance = -1;
  reset() {
    this.distance = -1;
  }
  follow(x: number, z: number, yaw: number, pitch: number, portrait: boolean, dt: number) {
    const orbit = (portrait ? 3.55 : 4.3) * Math.cos(pitch);
    const shoulder = portrait ? 0 : 0.45;
    const reach = Math.hypot(orbit, shoulder);
    const dx = (-Math.sin(yaw) * orbit + Math.cos(yaw) * shoulder) / reach;
    const dz = (Math.cos(yaw) * orbit + Math.sin(yaw) * shoulder) / reach;
    const distance = this.traffic
      ? trafficClearance(this.traffic, x, z, dx, dz, reach, this.separate)
      : reach;
    const safe = clearance(x, z, dx, dz, distance, true, this.obstruction);
    if (this.distance < 0 || this.distance > safe) this.distance = safe;
    else this.distance += (safe - this.distance) * (1 - Math.exp(-dt * 6));
    const back = this.distance;
    const show = back >= 0.88;
    const mix = Math.min(1, Math.max(0, (back - 0.88) / 1.9));
    const lift = Math.max(1.64, 1.97 - pitch * orbit);
    const height = 1.61 + (lift - 1.61) * mix;
    const tilt = Math.atan2((portrait ? 0.85 : 1.32) - lift, orbit);
    return { x: x + dx * back, z: z + dz * back, height, pitch: pitch * (1 - mix) + tilt * mix, show };
  }
}
