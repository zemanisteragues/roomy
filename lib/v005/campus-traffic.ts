import { vehicle, type TrafficCar } from '../v002/traffic';
import type { Parked } from '../v003/district';
import type { Point } from '../navigation';
import { length } from './site';
import { streets } from './campus';
import { terrain } from './campus-space';
import { TrafficSimulation } from './traffic';

// The University Drive loop, including the small rotary by Bianculli Blvd.
// Distances are cumulative arc lengths along the survey, not screen pixels.
const loop = ['s5621', 's5622', 's5631', 's5632', 's5623', 's5628', 's5629', 's5630', 's5619'];
const points = loop.flatMap((id) => streets.find((s) => s.id === id)!.path.slice(0, -1));
let circumference = 0;
const lanes = points.map((a, i) => {
  const b = points[(i + 1) % points.length],
    start = circumference,
    size = length(a, b);
  circumference += size;
  return { a, b, start, size };
});
function at(d: number): Point {
  d = ((d % circumference) + circumference) % circumference;
  const { a, b, start, size } = lanes.find((s) => s.start + s.size > d) ?? lanes[0];
  const t = (d - start) / size;
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
function update(c: TrafficCar) {
  const [x, z] = at(c.progress),
    before = at(c.progress - 3),
    after = at(c.progress + 3);
  c.yaw = Math.atan2(before[0] - after[0], before[1] - after[1]);
  c.x = x + Math.cos(c.yaw) * 1.72;
  c.z = z - Math.sin(c.yaw) * 1.72;
}
export class CampusTraffic extends TrafficSimulation {
  private seconds = 0;
  override readonly terrain = terrain;
  constructor() {
    super();
    this.cars.length = 0;
    for (let i = 0; i < 39; i++) {
      const variant = (i * 7 + 1) % 10;
      const { width, length } = vehicle(variant);
      const car: TrafficCar = {
        street: 'Newbury',
        variant,
        width,
        length,
        progress: ((i + 0.2) * circumference) / 39,
        x: 0,
        z: 0,
        yaw: 0,
        speed: 7.2,
        cruise: 7.2,
        braking: false,
        committed: false,
      };
      update(car);
      this.cars.push(car);
    }
  }
  override get time() {
    return this.seconds;
  }
  override blocked(x: number, z: number, r: number) {
    return this.cars.some((c) => {
      const u = x - c.x,
        v = z - c.z,
        cs = Math.cos(c.yaw),
        s = Math.sin(c.yaw);
      return Math.abs(u * cs - v * s) < c.width / 2 + r && Math.abs(u * s + v * cs) < c.length / 2 + r;
    });
  }
  override push(car: Parked, delta: number) {
    if ('speed' in car && typeof car.speed === 'number')
      car.speed = Math.max(-3, Math.min(17, car.speed + delta));
  }
  override drive(dt: number, p: Point) {
    this.advance(dt, { x: p[0], z: p[1], radius: 1.7 });
  }
  override advance(dt: number, player: Parameters<TrafficSimulation['advance']>[1]) {
    this.seconds += dt;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i],
        next = this.cars[(i + 1) % this.cars.length];
      let gap = ((next.progress - c.progress + circumference) % circumference) - 6;
      if (player) {
        const dx = player.x - c.x,
          dz = player.z - c.z;
        const ahead = -dx * Math.sin(c.yaw) - dz * Math.cos(c.yaw);
        const across = dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw);
        if (ahead > 0 && Math.abs(across) < 1.25 + (player.radius ?? 0.3))
          gap = Math.min(gap, ahead - 3.1 - (player.radius ?? 0.3));
      }
      const speed = Math.min(c.cruise, Math.sqrt(8 * Math.max(0, gap)));
      c.braking = c.speed > speed + 0.1;
      c.speed += Math.max(-10 * dt, Math.min(3 * dt, speed - c.speed));
      c.progress = (c.progress + c.speed * dt + circumference) % circumference;
      update(c);
    }
  }
}
