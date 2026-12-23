import type { Point } from '../navigation';
import type { Journey } from '../v005/journey';

// Only visual transforms are interpolated. Collision, steering, suspension
// input and the route all still advance on the same 60 Hz simulation clock.
export class DrivePose {
  private previous: Point = [0, 0];
  private angle = 0;
  private valid = false;
  readonly position: Point = [0, 0];
  yaw = 0;

  beforeTick(j: Pick<Journey, 'driving' | 'pos' | 'yaw'>) {
    this.valid = j.driving;
    this.previous[0] = j.pos[0];
    this.previous[1] = j.pos[1];
    this.angle = j.yaw;
  }

  sample(j: Pick<Journey, 'driving' | 'pos' | 'yaw'>, fraction: number, reset: boolean) {
    const dx = j.pos[0] - this.previous[0],
      dz = j.pos[1] - this.previous[1];
    if (reset || !j.driving || dx * dx + dz * dz > 4) this.valid = false;
    const back = this.valid ? 1 - Math.max(0, Math.min(1, fraction)) : 0;
    this.position[0] = j.pos[0] - back * dx;
    this.position[1] = j.pos[1] - back * dz;
    const turn = j.yaw - this.angle;
    this.yaw = j.yaw - back * Math.atan2(Math.sin(turn), Math.cos(turn));
    return this;
  }
}

// Solve the height of the camera end of the sightline. Checking just
// the lens misses the ridge between a low car and the orbiting camera.
export function cameraFloor(
  terrain: (x: number, z: number) => number,
  x: number,
  y: number,
  z: number,
  eyeX: number,
  eyeZ: number,
) {
  const dx = eyeX - x,
    dz = eyeZ - z;
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.8));
  let floor = 0.48;
  for (let i = 1; i <= count; i++) {
    const r = i / count;
    const top = Math.max(0, terrain(x + dx * r, z + dz * r)) + 0.18 + 0.4 * r;
    floor = Math.max(floor, y + (top - y) / r);
  }
  return floor;
}
