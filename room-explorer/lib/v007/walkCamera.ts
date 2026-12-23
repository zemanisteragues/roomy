import { clamp } from '../navigation';
import type { Journey } from '../v005/journey';
import type { Vehicle } from '../v006/clearance';
import { trafficClearance } from '../v005/chase';

const fade = (low: number, high: number, value: number) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);

export const lookDown = -1.26;
export const lookUp = 1.28;

// The viewer can move faster than the 60 Hz simulation. Smooth the rendered
// head, never the input used by steering, picking or doorway traversal.
export class WalkingCamera {
  private x = 0;
  private z = 0;
  private yaw = 0;
  private pitch = 0;
  private floor = 0;
  private sprint = 0;
  private distance = 0;
  private shoulder = 0;
  private radius = 0;
  private space = '';
  reset() {
    this.space = '';
  }

  update(j: Journey, portrait: boolean, dt: number, reduced: boolean) {
    const room = j.mode === 'room' ? j.nav?.pose : null;
    const space = room ? j.home.id + '/' + j.roomIndex : 'street';
    const x = room?.x ?? j.pos[0],
      z = room?.z ?? j.pos[1];
    const yaw = room?.yaw ?? j.yaw,
      pitch = room?.pitch ?? j.pitch;
    const jump = space !== this.space || Math.hypot(x - this.x, z - this.z) > 1.6;
    this.space = space;
    const ground = room ? 0 : j.ground(x, z);
    const snap = jump || reduced;
    const elapsed = clamp(dt, 0, 0.1);
    // Keep large turns responsive while damping small mouse and thumb jitter.
    const turn = this.yaw - yaw;
    const error = Math.atan2(Math.sin(turn), Math.cos(turn));
    const lag = snap ? 0 : Math.exp(-elapsed * 43);
    this.yaw = yaw + clamp(error * lag, -0.11, 0.11);
    this.pitch = pitch + clamp((this.pitch - pitch) * lag, -0.08, 0.08);
    this.x = snap ? x : damp(this.x, x, 44, elapsed);
    this.z = snap ? z : damp(this.z, z, 44, elapsed);
    this.floor = jump || Math.abs(ground - this.floor) > 0.6 ? ground : damp(this.floor, ground, 15, elapsed);
    const speed = room?.speed ?? j.speed;
    const running = room ? fade(1.7, 3.8, speed) : fade(2.55, 6.5, speed);
    this.sprint = snap ? 0 : damp(this.sprint, running, 7, elapsed);

    if (room) {
      return {
        x: this.x,
        y: 1.5,
        z: this.z,
        yaw: this.yaw,
        pitch: this.pitch,
        fov: (portrait ? 80 : 66) + 2 * this.sprint,
        opacity: 0,
      };
    }

    const third = j.thirdPerson;
    const zoom = j.walkZoom;
    const radius = (portrait ? 3.65 : 4.05) * zoom;
    const offset = (portrait ? 0.12 : 0.62) * j.walkShoulder;
    this.shoulder = snap ? offset : damp(this.shoulder, offset, 13, elapsed);
    this.radius = snap ? radius : damp(this.radius, radius, 12, elapsed);

    // Orbit around the upper torso. Preserve the full viewing angle even
    // when the ground prevents the eye from swinging any lower.
    // Scale the shoulder offset down on steep angles so looking straight
    // down keeps the walker's feet in the frame.
    const tilt = this.pitch - (portrait ? 0.205 : 0.147);
    const lateral = this.shoulder * Math.min(1, 1.3 * Math.cos(tilt));
    const back = Math.cos(tilt) * this.radius;
    const arm = Math.hypot(back, lateral);
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw);
    const dx = (lateral * c - back * s) / arm;
    const dz = (lateral * s + back * c) / arm;
    let allowed = arm;
    let desired = arm;
    if (third || this.distance > 0.001) {
      allowed = trafficClearance(j.traffic.cars, this.x, this.z, dx, dz, arm, j.traffic.separate);
      if (j.parked) allowed = Math.min(allowed, parkedClearance(j.parked, this.x, this.z, dx, dz));
      const blocked = j.campus?.obstructed;
      if (blocked) {
        // Approach corners with a soft buffer. The narrower second sweep
        // is the hard limit and always wins, even during fast turns.
        desired = wallClearance(blocked, this.x, this.z, dx, dz, allowed, 0.52);
        if (desired < allowed) allowed = wallClearance(blocked, this.x, this.z, dx, dz, allowed, 0.23);
      }
    }
    // Measure camera travel along the entire arm, not just its horizontal
    // projection. Looking down should not zoom through the player's back.
    const scale = this.radius / arm;
    const goal = third ? Math.min(allowed, desired) * scale : 0;
    if (snap) this.distance = goal;
    else {
      const rate = third ? (goal < this.distance ? 16 : 7) : 14;
      this.distance = Math.min(allowed * scale, damp(this.distance, goal, rate, elapsed));
      if (Math.abs(this.distance - goal) < 0.001) this.distance = goal;
    }
    const distance = this.distance / scale;
    const blend = fade(0, 2.45, this.distance);
    const u = this.x + dx * distance,
      v = this.z + dz * distance;
    const head = this.floor + 1.61;
    const orbit = this.floor + 1.31 - Math.sin(tilt) * this.distance;
    const eyeY = Math.max(
      this.distance > 0 ? j.ground(u, v) + 0.59 : -Infinity,
      head + (orbit - head) * blend,
    );
    const firstFov = portrait ? 80 : 65,
      chaseFov = portrait ? 70 : 56;
    return {
      x: u,
      y: eyeY,
      z: v,
      yaw: this.yaw,
      pitch: this.pitch + (tilt - this.pitch) * blend,
      fov: firstFov + (chaseFov - firstFov) * blend + 4 * this.sprint,
      opacity: fade(0.92, 1.86, Math.hypot(distance, eyeY - head)),
    };
  }
}

// Intersect the parked car in its own coordinates. A world-space box
// spuriously blocks the view when the player walks beside a diagonal car.
function parkedClearance({ p, yaw }: Vehicle, x: number, z: number, dx: number, dz: number) {
  const u = Math.cos(yaw),
    v = Math.sin(yaw);
  const a = x - p[0],
    b = z - p[1];
  let enter = 0,
    exit = Infinity;
  function slab(origin: number, dir: number, r: number) {
    if (Math.abs(dir) < 1e-7) {
      if (Math.abs(origin) > r) exit = -1;
      return;
    }
    const center = -origin / dir,
      half = r / Math.abs(dir);
    enter = Math.max(enter, center - half);
    exit = Math.min(exit, center + half);
  }
  slab(a * u + b * v, dx * u + dz * v, 1.26);
  slab(a * v - b * u, dx * v - dz * u, 2.46);
  return enter <= exit ? enter : Infinity;
}

// A sphere sweep includes poles, porch walls and the camera near plane.
// Refine only the first obstruction so sliding beside a wall does not
// alternate between visible steps in the sampling grid.
function wallClearance(
  blocked: (x: number, z: number, r: number) => boolean,
  x: number,
  z: number,
  dx: number,
  dz: number,
  limit: number,
  radius: number,
) {
  const hits = (d: number) => blocked(x + dx * d, z + dz * d, 0.23 + (radius - 0.23) * fade(0.45, 2.5, d));
  let low = 0;
  while (low < limit) {
    let high = Math.min(limit, low + 0.16);
    if (hits(high)) {
      for (let i = 0; i < 5; i++) {
        const mid = (low + high) / 2;
        if (hits(mid)) high = mid;
        else low = mid;
      }
      return low;
    }
    low = high;
  }
  return limit;
}
