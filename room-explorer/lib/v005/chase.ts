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

export class ChaseCamera {
  constructor(private readonly obstruction?: Obstruction) {}
  private yaw: number | null = null;
  private distance = 0;

  reset() {
    this.yaw = null;
  }

  follow(x: number, z: number, heading: number, portrait: boolean, dt: number) {
    const first = this.yaw === null;
    const previous = this.yaw ?? heading;
    const delta = Math.atan2(Math.sin(heading - previous), Math.cos(heading - previous));
    const turn = delta * (1 - Math.exp(-16 * dt));
    this.yaw = previous + Math.max(-4.5 * dt, Math.min(4.5 * dt, turn));
    const dx = -Math.sin(this.yaw),
      dz = Math.cos(this.yaw);
    const clear = clearance(x, z, dx, dz, portrait ? 7.7 : 6.8, false, this.obstruction);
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
  constructor(private readonly obstruction?: Obstruction) {}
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
    const safe = clearance(x, z, dx, dz, reach, true, this.obstruction);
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
