import { outsideBlocked } from './outskirts';
import { blocked, grid } from './site';

// Sweep from the car toward the eye. A clear endpoint alone does not rule out
// a column, a narrow facade or a traffic signal between the two.
function clearance(x: number, z: number, dx: number, dz: number, reach: number) {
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
    const gap = Math.abs(u * dz - v * dx) - radius;
    // Pull in gradually as a turn sweeps the view across a post.
    if (gap >= 1.55) return;
    const t = Math.max(0, gap / 1.55);
    const safe = Math.max(1.25, along - radius);
    limit = Math.min(limit, safe + (reach - safe) * (t * t * (3 - 2 * t)));
  }
  for (const side of [-1, 1]) {
    pole(cx + side * 6.55, cz + 6.55, 0.61);
    pole(cx + side * 6.55, cz - 6.55, 0.61);
    pole(cx + side * 7.05, cz - side * 10.3, 0.31);
  }
  for (const [tx, tz] of fixtures.trees) pole(tx, tz, 0.54);
  for (const [lx, lz] of fixtures.lamps) pole(lx, lz, 0.35);

  // The nearest facade is at least four metres from a drivable lane.
  for (let d = 3; d < limit + 0.25; d += 0.25) {
    const a = x + dx * d,
      b = z + dz * d;
    if (blocked(a, b, 0.65) || outsideBlocked(a, b)) return Math.min(limit, d - 0.25);
  }
  return limit;
}

export class ChaseCamera {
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
    const clear = clearance(x, z, dx, dz, portrait ? 7.7 : 6.8);
    // Move inside the safe distance immediately, then ease back out after
    // clearing a corner. The camera keeps looking at the car as it moves.
    if (first || clear < this.distance) this.distance = clear;
    else this.distance += (clear - this.distance) * (1 - Math.exp(-5 * dt));
    const back = this.distance;
    return { x: x + dx * back, z: z + dz * back, yaw: this.yaw, back };
  }
}
