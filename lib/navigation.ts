import RAPIER from '@dimforge/rapier3d-compat';

export type Point = [number, number];
export type Model = {
  file: string;
  panorama: boolean;
  boundary: Point[];
  size: Point;
  triangles: number;
};
export type Space = {
  id: string;
  title: string;
  base: string;
  heading: number;
  room: Model;
  original?: string;
  capture?: Model;
};
export type Mode = 'walk' | 'drive';
export type Pose = { x: number; z: number; yaw: number; pitch: number; speed: number };
export type Input = {
  keys: Set<string>;
  stick: Point;
  turn: number;
  tilt: number;
  zoom: number;
  target: Point | null;
  reset: boolean;
};
export function newInput(): Input {
  return { keys: new Set(), stick: [0, 0], turn: 0, tilt: 0, zoom: 1, target: null, reset: false };
}
export const deg = Math.PI / 180;
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const rotationDelta = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const step = 1 / 60;
export function walkFov(model: Model, aspect: number) {
  if (model.panorama) return model.size[0] > 3000 ? 76 : 68;
  if (model.size[0] > 2.05 * model.size[1]) return Math.min(60, (140 * model.size[1]) / model.size[0]);
  return Math.min(73, (Math.atan(Math.tan(43 * deg) / aspect) * 2) / deg);
}

// Ray/edge intersection for the chase camera and click-to-walk marker.
export function clearance(boundary: Point[], x: number, z: number, yaw: number) {
  const dx = Math.sin(yaw),
    dz = -Math.cos(yaw);
  let free = Infinity;
  for (let i = 0; i < boundary.length; i++) {
    const [a, b] = boundary[i],
      [c, d] = boundary[(i + 1) % boundary.length];
    const ex = c - a,
      ez = d - b;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-8) continue;
    const u = ((a - x) * dz - (b - z) * dx) / det;
    const t = ((a - x) * ez - (b - z) * ex) / det;
    if (u >= -1e-6 && u <= 1.000001 && t >= 0) free = Math.min(free, t);
  }
  return free;
}

let boot: Promise<void> | undefined;
export function physicsReady() {
  return (boot ??= RAPIER.init());
}

export class Navigation {
  private world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  private actor: RAPIER.Collider;
  private mover = this.world.createCharacterController(0.005);
  private vx = 0;
  private vz = 0;
  private mode: Mode = 'walk';
  private orbit = 0;
  readonly motion = { speed: 0, steering: 0 };
  readonly pose: Pose = { x: 0, z: 0, yaw: 0, pitch: 0, speed: 0 };
  constructor(
    readonly model: Model,
    readonly start: number,
  ) {
    const edges = model.boundary;
    edges.forEach(([x, z], index) => {
      const [bx, bz] = edges[(index + 1) % edges.length];
      const rotation = -Math.atan2(bz - z, bx - x) / 2;
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(Math.hypot(bx - x, bz - z) / 2 + 0.012, 1, 0.012)
          .setTranslation((x + bx) / 2, 0, (z + bz) / 2)
          .setRotation({ x: 0, y: Math.sin(rotation), z: 0, w: Math.cos(rotation) }),
      );
    });
    this.actor = this.world.createCollider(RAPIER.ColliderDesc.ball(0.285));
    this.world.timestep = step;
    this.world.step();
    this.reset();
  }
  reset() {
    Object.assign(this.pose, {
      x: 0,
      z: 0,
      yaw: this.start,
      pitch: this.model.panorama ? (this.model.size[0] > 3000 ? -0.215 : -0.07) : 0,
      speed: 0,
    });
    this.vx = this.vz = this.orbit = this.motion.speed = this.motion.steering = 0;
    this.actor.setTranslation({ x: 0, y: 0, z: 0 });
    this.world.step();
  }
  get heading() {
    return this.pose.yaw + this.orbit;
  }

  advance(input: Input, mode: Mode) {
    const p = this.pose,
      drive = mode === 'drive';
    if (input.reset) {
      this.reset();
      Object.assign(input, newInput());
    }
    if (mode !== this.mode) {
      p.yaw = this.heading;
      p.pitch = 0;
      this.vx = this.vz = this.orbit = this.motion.speed = this.motion.steering = 0;
      input.target = null;
      input.zoom = 1;
      this.mode = mode;
    }
    const down = (key: string) => Number(input.keys.has(key));
    const horizontal = down('KeyD') - down('KeyA') + input.stick[0];
    const arrows = down('ArrowRight') - down('ArrowLeft');
    const forward = clamp(
      down('KeyW') + down('ArrowUp') - down('KeyS') - down('ArrowDown') - input.stick[1],
      -1,
      1,
    );
    if (forward || horizontal || arrows) input.target = null;
    p.pitch += input.tilt + (down('KeyI') - down('KeyK')) * step;
    p.pitch = clamp(p.pitch, drive ? -0.65 : -1.43, drive ? 0.45 : 1.43);
    const look = input.turn + (down('KeyL') - down('KeyJ')) * step * 1.5;
    input.turn = input.tilt = 0;
    if (drive) {
      this.orbit += look;
      if (forward && !look) this.orbit = lerp(rotationDelta(this.orbit), 0, 0.088);
      const steer = clamp(horizontal + arrows, -1, 1);
      const m = this.motion;
      m.steering = lerp(m.steering, -steer * 0.48, 0.22);
      m.speed = lerp(
        m.speed,
        down('Space') ? 0 : (forward < 0 ? 0.75 : 1.45) * forward,
        down('Space') ? 0.48 : forward ? 0.065 : 0.1,
      );
      p.yaw -= ((Math.tan(m.steering) * m.speed) / 0.342) * step;
      this.vx = Math.sin(p.yaw) * m.speed;
      this.vz = -Math.cos(p.yaw) * m.speed;
    } else {
      p.yaw += look + arrows * step * 1.7;
      const speed = (this.model.panorama ? 1.05 : 0.38) / Math.max(1, Math.hypot(horizontal, forward));
      let vx = (Math.sin(p.yaw) * forward + Math.cos(p.yaw) * horizontal) * speed;
      let vz = (Math.sin(p.yaw) * horizontal - Math.cos(p.yaw) * forward) * speed;
      if (input.target) {
        const dx = input.target[0] - p.x,
          dz = input.target[1] - p.z;
        const d = Math.hypot(dx, dz);
        const k = Math.min(4, 1.65 / Math.max(0.001, d));
        vx = dx * k;
        vz = dz * k;
        if (d < 0.025) input.target = null;
      }
      this.vx = lerp(this.vx, vx, 0.19);
      this.vz = lerp(this.vz, vz, 0.19);
    }
    if (!this.model.panorama) {
      p.pitch = clamp(p.pitch, -0.42, 0.42);
      if (!drive) p.yaw = clamp(p.yaw, -0.53, 0.53);
    }
    this.mover.computeColliderMovement(this.actor, { x: this.vx * step, y: 0, z: this.vz * step });
    const delta = this.mover.computedMovement();
    p.x += delta.x;
    p.z += delta.z;
    p.speed = Math.hypot(delta.x, delta.z) / step;
    if (this.mover.numComputedCollisions()) {
      if (p.speed < 0.05) input.target = null;
      if (drive && p.speed < Math.abs(this.motion.speed) * 0.5) this.motion.speed *= 0.44;
    }
    this.actor.setTranslation({ x: p.x, y: 0, z: p.z });
    this.world.step();
  }
  dispose() {
    this.world.free();
  }
}
