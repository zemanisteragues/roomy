import { outsideBlocked } from './outskirts';
import type { Point } from '../navigation';
import {
  center,
  direction,
  grid,
  length,
  nearest,
  position,
  station,
  type Road,
  type Front,
  blocked,
} from './site';

import { laneOffset } from './traffic';
const sign = (r: Road) => direction(r.vertical, r.index);
export const lane = (r: Road) => center(r) + (r.vertical ? 1 : -1) * sign(r) * laneOffset;
const join = (x: number, z: number): Point => [
  lane({ vertical: true, index: x }),
  lane({ vertical: false, index: z }),
];
export const tripLength = (points: Point[]) =>
  points.slice(1).reduce((d, p, k) => d + length(points[k], p), 0);
export const close = (a: Point, b: Point) => length(a, b) < 0.03;
const clean = (points: Point[]) => points.filter((p, i) => !i || !close(p, points[i - 1]));

export function streetRoute(from: Point, front: Front) {
  const r = front.road;
  const a = nearest(from);
  const start = position(a, station(a, from), lane(a) - center(a));
  const end = position(r, station(r, front.curb), lane(r) - center(r));
  if (
    a.vertical === r.vertical &&
    a.index === r.index &&
    (station(a, end) - station(a, start)) * sign(a) >= 0
  )
    return [start, end];
  // Dijkstra on one node per intersection. Offset each lane before computing
  // the route so a turn starts and ends in the correct lane.
  const x0 = grid.indexX(start[0]),
    z0 = grid.indexZ(start[1]);
  const x1 = grid.indexX(end[0]),
    z1 = grid.indexZ(end[1]);
  let i = x0,
    j = z0;
  const first = join(i, j);
  if ((station(a, first) - station(a, start)) * sign(a) < 0) {
    if (a.vertical) j += sign(a);
    else i += sign(a);
  }
  const next = join(i, j);
  const todo = [{ i, j, cost: length(start, next), path: [start, next] }],
    seen = new Set<string>();
  while (todo.length) {
    todo.sort((a, b) => b.cost - a.cost);
    const n = todo.pop()!,
      key = n.i + ',' + n.j;
    if (seen.has(key)) continue;
    seen.add(key);
    const last = n.path.at(-1)!;
    for (const vertical of [true, false]) {
      const index = vertical ? n.i : n.j;
      const move = direction(vertical, index);
      const u = n.i + (vertical ? 0 : move),
        v = n.j + (vertical ? move : 0),
        p = join(u, v);
      if (
        vertical === r.vertical &&
        index === r.index &&
        (station(r, end) - station(r, last)) * move >= 0 &&
        (station(r, p) - station(r, end)) * move >= 0
      )
        return clean([...n.path, end]);
      if (
        u < Math.min(x0, x1) - 3 ||
        u > Math.max(x0, x1) + 3 ||
        v < Math.min(z0, z1) - 3 ||
        v > Math.max(z0, z1) + 3
      )
        continue;
      todo.push({ i: u, j: v, cost: n.cost + length(last, p), path: [...n.path, p] });
    }
  }
  throw new Error('Street network is disconnected');
}
export function smooth(path: Point[], radius: number) {
  const out = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1],
      b = path[i],
      c = path[i + 1];
    const r = Math.min(radius, length(a, b) * 0.48, length(b, c) * 0.48);
    if (!r) continue;
    const arm = (p: Point, k: number) => b[k] + (r * (p[k] - b[k])) / length(p, b);
    const at = (t: number, k: number) =>
      arm(a, k) * (1 - t) ** 2 + b[k] * 2 * t * (1 - t) + arm(c, k) * t * t;
    if (Math.abs(length(a, b) + length(b, c) - length(a, c)) < 0.001) continue;
    for (let s = 0; s <= 10; s++) out.push([at(s / 10, 0), at(s / 10, 1)]);
  }
  return clean([...out, path.at(-1)!]);
}
export function openLine(a: Point, b: Point) {
  const n = Math.ceil(length(a, b) / 0.32);
  for (let i = 1; i <= n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n,
      z = a[1] + ((b[1] - a[1]) * i) / n;
    if (blocked(x, z) || outsideBlocked(x, z)) return false;
  }
  return true;
}
// Sidewalk centre lines connect across the zebra crossings. Use the side
// nearest the entrance, even if the building is on the opposite curb.
export function walkRoute(from: Point, f: Front) {
  const a = nearest(from),
    b = f.road,
    side = from[a.vertical ? 0 : 1] - center(a);
  const start = position(a, station(a, from), Math.sign(side || 1) * 7.9);
  const end = f.curb;
  const path = [from, start];
  if (a.vertical !== b.vertical) {
    path.push(a.vertical ? [start[0], end[1]] : [end[0], start[1]]);
  } else if (Math.abs(start[a.vertical ? 0 : 1] - end[a.vertical ? 0 : 1]) > 0.01) {
    const t = station(a, start),
      e = station(a, end);
    const cross = a.vertical ? grid.crossZ : grid.crossX;
    const at = (a.vertical ? grid.indexZ : grid.indexX)(t);
    const choices = [at - 1, at, at + 1].flatMap((i) => [cross(i) - 7.9, cross(i) + 7.9]);
    const cost = (v: number) => Math.abs(v - t) + Math.abs(v - e);
    const u = choices.sort((l, r) => cost(l) - cost(r))[0];
    path.push(a.vertical ? [start[0], u] : [u, start[1]], a.vertical ? [end[0], u] : [u, end[1]]);
  }
  path.push(end, f.step);
  return clean(path);
}
