import { Motion } from '../v001/motion';
import type { Plan, RoomObject } from '../v001/types';
import type { Point, Input, Mode } from '../navigation';
import { indexX, indexZ, crossX, crossZ, fixturesNear, heading, start, setback } from './district';

export const walkingSpeed = 2.55,
  sprintSpeed = 6.5;
const margin = 68;
const crossing = 8.55;

// The collision window follows the player independently of the view distance.
// Ground plans contain physical barriers only. Roads are open in both directions.
function ground(room: Plan, cx: number, cz: number): Plan {
  const left = cx - margin,
    right = cx + margin,
    top = cz - margin,
    bottom = cz + margin;
  const objects: RoomObject[] = [];
  function box(x: number, z: number, width: number, depth: number) {
    if (
      x + width / 2 < left ||
      x - width / 2 > right ||
      z + depth / 2 < top ||
      z - depth / 2 > bottom ||
      width <= 0 ||
      depth <= 0
    )
      return;
    objects.push({
      x,
      z,
      width,
      depth,
      id: 'wall',
      shape: 'box',
      height: 1,
      yaw: 0,
      solid: true,
      label: 'wall',
      color: '',
      source: 'semantic',
      evidence: [],
      score: 1,
    });
  }
  function span(x0: number, z0: number, x1: number, z1: number) {
    box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0);
  }
  const ix = indexX(cx),
    iz = indexZ(cz);
  for (let i = ix - 1; i <= ix + 1; i++)
    for (let j = iz - 2; j <= iz + 1; j++) {
      const x = crossX(i),
        z = crossZ(j),
        east = crossX(i + 1) - setback,
        south = crossZ(j + 1) - setback;
      if (i === 0 && j === 0) {
        // Cut the vestibule, lobby and lift out of the first block.
        span(11, 11, east, 19.2);
        span(11, 28.8, east, south);
        span(23.55, 19.2, east, 28.8);
        span(20.9, 19.2, 23.55, 22.9);
        span(20.9, 25.1, 23.55, 28.8);
        span(11, 19.2, 11.14, 22.6);
        span(11, 25.4, 11.14, 28.8);
        for (const sign of [-1, 1])
          for (const [mid, width] of [
            [1.35, 1.5],
            [4.95, 3.7],
            [8.85, 1.5],
          ]) {
            box(11 + mid, 24 + sign * 4.12, width, 1.87);
          }
      } else span(x + setback, z + setback, east, south);
      for (const sign of [-1, 1]) {
        box(x + sign * 7.05, z - sign * 10.3, 0.14, 0.14);
        for (const side of [-1, 1]) box(x + sign * 6.55, z + side * 6.55, 0.29, 0.29);
      }
    }
  const { trees, lamps, hydrants, parking } = fixturesNear(ix, iz);
  for (const [x, z] of trees) box(x, z, 0.42, 0.42);
  for (const [x, z] of [...lamps, ...hydrants]) box(x, z, 0.31, 0.31);
  for (const p of parking) {
    const vert = p.yaw === Math.PI;
    box(p.x, p.z, vert ? 1.94 : 4.84, vert ? 4.84 : 1.94);
  }
  return {
    ...room,
    boundary: [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ],
    objects,
    heading,
    spawn: start,
  };
}

export class StreetMotion extends Motion {
  readonly origin: Plan;
  sprint = false;
  private cx = 0;
  private cz = 0;
  constructor(private room: Plan) {
    const plan = ground(room, 0, 0);
    super(plan);
    this.origin = plan;
  }
  // Retain waypoints and momentum as the nearby buildings change.
  stream(x: number, z: number, force = false) {
    if (!force && Math.abs(x - this.cx) < 26 && Math.abs(z - this.cz) < 26) return;
    this.cx = x;
    this.cz = z;
    const path = this.route;
    this.updatePlan(ground(this.room, x, z));
    this.route = path;
  }
  override updatePlan(plan: Plan) {
    if (plan === this.origin) {
      this.cx = this.cz = 0;
    }
    super.updatePlan(plan);
  }
  override advance(input: Input, mode: Mode) {
    super.advance(input, mode, this.sprint ? sprintSpeed : walkingSpeed, this.sprint ? sprintSpeed : 2.35);
  }
  // Long trips join the nearest sidewalk. Its straight section is free of
  // parked cars and street furniture, including on newly generated blocks.
  approach() {
    const { x, z } = this.pose;
    const x0 = crossX(indexX(x)),
      z0 = crossZ(indexZ(z));
    const vertical = Math.abs(x - x0) < Math.abs(z - z0);
    const cornerX = x0 + (x >= x0 ? crossing : -crossing);
    const cornerZ = z0 + (z >= z0 ? crossing : -crossing);
    const [ax, az] = vertical ? [cornerX, z] : [x, cornerZ];
    if (!super.goTo(ax, az)) return false;
    if (vertical && x0 !== 0) this.route.push([ax, 8]);
    if (!vertical || x0 !== 0 || ax < 0) {
      if (vertical && x0 === 0) this.route.push([ax, 8]);
      this.route.push([crossing, vertical ? 8 : az]);
    }
    this.route.push([crossing, 24]);
    return true;
  }
}
