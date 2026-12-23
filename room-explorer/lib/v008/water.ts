import ponds from '../../public/v007/ponds.json';
import { clamp, step as dt, type Point } from '../navigation';
import { contact } from '../v005/handling';
import type { Journey } from '../v005/journey';
import { length, polygonHit } from '../v005/site';
import type { City } from '../v006/city';

export const towDelay = 4.5;
type Track = { pos: Point; yaw: number };
export type Immersion = {
  time: number;
  waterY: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  vx: number;
  vz: number;
  spin: number;
};

// Match the sea plane and the raised meshes in ground/garden. Most queries
// need only two rectangle checks. A polygon alone can't tell a road deck
// or a raised bank from the actual water surface.
export function waterSurface(land: City['land']) {
  const lakes = ponds.flatMap(({ ring, level }) => {
    const path = land[ring];
    if (!path) return [];
    const xs = path.map((p) => p[0]),
      zs = path.map((p) => p[1]);
    return [
      {
        path,
        level,
        left: Math.min(...xs),
        right: Math.max(...xs),
        top: Math.min(...zs),
        bottom: Math.max(...zs),
      },
    ];
  });
  return (x: number, z: number) => {
    for (const lake of lakes) {
      if (
        x >= lake.left &&
        x <= lake.right &&
        z >= lake.top &&
        z <= lake.bottom &&
        polygonHit(lake.path, x, z, 0)
      )
        return lake.level;
    }
    return 0;
  };
}

export class WaterDrive {
  private readonly surface;
  private readonly tracks: Track[] = [];
  hit?: Immersion;

  constructor(private city: City) {
    this.surface = waterSurface(city.land);
  }

  reset() {
    this.hit = undefined;
    this.tracks.length = 0;
  }

  observe(j: Journey, slide: number, spin: number) {
    const [x, z] = j.pos;
    const waterY = this.surface(x, z);
    const depth = waterY - j.ground(x, z) - (j.suspensionRoad?.clearance ?? 0);
    // A tyre or bumper can dip in and back out. Stall only when the
    // water has reached the chassis at the centre of the vehicle.
    if (depth < 0.22) {
      const last = this.tracks.at(-1);
      if (depth < -0.1 && (!last || length(last.pos, j.pos) >= 2.5) && this.city.onLand(x, z)) {
        this.tracks.push({ pos: [x, z], yaw: j.yaw });
        if (this.tracks.length > 12) this.tracks.shift();
      }
      return;
    }
    const { yaw, speed } = j;
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    this.hit = {
      time: 0,
      waterY,
      x,
      z,
      yaw,
      speed,
      spin,
      vx: s * speed + c * slide,
      vz: -c * speed + s * slide,
    };
  }

  advance(j: Journey) {
    const hit = this.hit!;
    hit.time += dt;
    // Quadratic drag takes the force out of a fast entry. Preserve the
    // car's lateral momentum and spin instead of snapping to its heading.
    const drag = Math.exp(-dt * (1.15 + 0.17 * Math.hypot(hit.vx, hit.vz)));
    hit.vx *= drag;
    hit.vz *= drag;
    hit.spin *= Math.exp(-3.6 * dt);
    const yaw = j.yaw + hit.spin * dt;
    const p: Point = [j.pos[0] + hit.vx * dt, j.pos[1] + hit.vz * dt];
    if (this.surface(...p) !== hit.waterY || j.ground(...p) >= hit.waterY || contact(p, yaw, j.traffic)) {
      hit.vx = hit.vz = hit.spin = 0;
    } else {
      j.pos = p;
      j.yaw = yaw;
    }
    j.speed = hit.vx * Math.sin(j.yaw) - hit.vz * Math.cos(j.yaw);
    if (hit.time >= towDelay) j.recover();
  }

  private safe(j: Journey, pos: Point, yaw: number) {
    if (
      !this.city.walkable(pos) ||
      j.traffic.pedestrians?.blocksCar(pos, yaw) ||
      contact(pos, yaw, j.traffic)
    )
      return false;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (const side of [-1, 1])
      for (const end of [-2.4, 2.4]) {
        const x = pos[0] + side * c + end * s,
          z = pos[1] + side * s - end * c;
        if (!this.city.onLand(x, z) || this.city.ground(x, z) <= this.surface(x, z) + 0.08) return false;
      }
    return true;
  }

  landing(j: Journey): Track | undefined {
    const hit = this.hit!;
    const entry: Point = [hit.x, hit.z];
    // Revalidate the approach because another driver may have moved into
    // it. Face away from the water on both forward and reverse entries.
    for (let i = this.tracks.length - 1; i >= 0; i--) {
      const { pos, yaw } = this.tracks[i];
      if (length(pos, entry) < 6 || !this.safe(j, pos, yaw)) continue;
      const toward = (hit.x - pos[0]) * Math.sin(yaw) - (hit.z - pos[1]) * Math.cos(yaw);
      return { pos, yaw: toward > 0 ? yaw + Math.PI : yaw };
    }
    // A car summoned right on the bank may have no dry history.
    const away = hit.yaw + (hit.speed >= 0 ? Math.PI : 0);
    for (let d = 7; d <= 25; d += 3)
      for (let i = 0; i < 16; i++) {
        const yaw = away + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 8;
        const p: Point = [hit.x + d * Math.sin(yaw), hit.z - d * Math.cos(yaw)];
        if (this.safe(j, p, yaw)) return { pos: p, yaw };
      }
  }
}

// The baked sea bed flattens at 1.5 m for rendering. Let buoyancy carry
// the car briefly, then lower it below the waves in deep water. In the
// shallow ponds the wheels come to rest on the actual bottom.
export function floatingBody(hit: Immersion, ground: number, grade: number, bank: number) {
  const t = hit.time;
  const depth = hit.waterY - ground;
  const deep = clamp((depth - 1.05) / 0.44, 0, 1);
  const sink = clamp((t - 0.65) / 2.85, 0, 1);
  const floor = ground - deep * 0.82;
  const bob = Math.sin(t * 7) * Math.exp(-2.3 * t) * 0.18;
  const height = Math.max(floor, hit.waterY - 0.31 - bob - 2.05 * sink * sink);
  const buoyancy = clamp((height - floor) * 3, 0, 1);
  const pitch = -0.17 * Math.sign(hit.speed) * Math.sin(Math.min(1, t / 3.5) * Math.PI);
  return {
    height,
    grade: grade + (pitch - grade) * buoyancy,
    bank: bank * (1 - buoyancy) + 0.07 * Math.sin(t * 4) * buoyancy,
  };
}
