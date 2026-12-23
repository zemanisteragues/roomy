import type { Point } from '../navigation';
import type { Street } from '../v006/city';
import type { TrafficCar } from '../v002/traffic';
import type { Approach } from './traffic';

export type Lane = {
  street: Street;
  points: Point[];
  distances: number[];
  end: number;
  signal?: Approach;
  elevated?: boolean;
  width?: number;
};
export type Driver = TrafficCar & {
  displacement?: import('./trafficImpact').Displacement;
  lane: Lane;
  at: number;
  upper?: boolean;
  planned?: Lane;
  incoming?: Lane;
  shift?: { from: number; to: number; begin: number; run: number };
  parkedUntil?: number;
  parkingAt?: number;
};

export function locate(l: Lane, d: number): Point {
  let k = 1;
  while (k < l.points.length - 1 && d > l.distances[k]) k++;
  const a = l.points[k - 1],
    b = l.points[k],
    t = (d - l.distances[k - 1]) / (l.distances[k] - l.distances[k - 1] || 1);
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
export function tangent(l: Lane, d: number) {
  const a = locate(l, d - 1.6),
    b = locate(l, d + 1.6);
  return Math.atan2(a[0] - b[0], a[1] - b[1]);
}

const offset = 1.72;
const ease = (v: number) => v * v * (3 - 2 * v);
export function side(c: Driver) {
  if (!c.shift) return offset;
  const { from, to, begin, run } = c.shift;
  return from + (to - from) * ease(Math.max(0, Math.min(1, (c.at - begin) / run)));
}

function lanePoint(l: Lane, d: number, shift: number): Point {
  const [x, z] = locate(l, d);
  const yaw = tangent(l, d);
  return [x + Math.cos(yaw) * shift, z - Math.sin(yaw) * shift];
}

// Blend the final and first metres of adjacent lane centrelines. Keeping
// the same two endpoints on both sides avoids teleporting at right turns.
export function placeOnRoad(c: Driver) {
  c.elevated = c.lane.elevated;
  const enter = c.incoming && c.at < Math.min(7, c.lane.end * 0.45, c.incoming.end * 0.45);
  const a = enter ? c.incoming! : c.lane,
    b = enter ? c.lane : c.planned;
  const d = enter ? c.at : c.at - a.end;
  const reach = b ? Math.min(7, a.end * 0.45, b.end * 0.45) : 0;
  const shift = side(c);
  if (b && Math.abs(d) < reach && Math.abs(shift - offset) < 0.001) {
    const [x, z] = lanePoint(a, a.end - reach, offset);
    const [u, v] = lanePoint(b, reach, offset);
    const yawA = tangent(a, a.end - reach),
      yawB = tangent(b, reach);
    // Cubic Bezier controls aligned to the actual lane tangents.
    const t = (d + reach) / (reach * 2),
      r = 1 - t;
    const pull = Math.min(reach * 0.7, Math.hypot(u - x, v - z) * 0.4);
    const h = x - Math.sin(yawA) * pull,
      k = z - Math.cos(yawA) * pull;
    const j = u + Math.sin(yawB) * pull,
      m = v + Math.cos(yawB) * pull;
    c.x = r * r * r * x + 3 * r * r * t * h + 3 * r * t * t * j + t * t * t * u;
    c.z = r * r * r * z + 3 * r * r * t * k + 3 * r * t * t * m + t * t * t * v;
    c.yaw = Math.atan2(
      r * r * (x - h) + 2 * r * t * (h - j) + t * t * (j - u),
      r * r * (z - k) + 2 * r * t * (k - m) + t * t * (m - v),
    );
    return;
  }
  const [x, z] = locate(c.lane, c.at);
  const heading = tangent(c.lane, c.at);
  c.x = x + Math.cos(heading) * shift;
  c.z = z - Math.sin(heading) * shift;
  c.yaw = heading;
  if (c.shift) {
    const { from, to, begin, run } = c.shift;
    const t = (c.at - begin) / run;
    if (t > 0 && t < 1) c.yaw -= Math.atan(((to - from) * 6 * t * (1 - t)) / run);
  }
}

export function blinker(c: Driver) {
  if (c.shift && c.at < c.shift.begin + c.shift.run) return Math.sign(c.shift.to - c.shift.from);
  const incoming = c.incoming && c.at < 6 ? c.incoming : undefined;
  const a = incoming ?? c.lane,
    b = incoming ? c.lane : c.planned;
  if (!b || (!incoming && c.at < c.lane.end - 24)) return 0;
  const turn = Math.sin(tangent(a, a.end) - tangent(b, 0));
  return Math.abs(turn) > 0.42 ? Math.sign(turn) : 0;
}

export function roomToPass(c: Driver, fleet: Driver[], target: number) {
  const heading = tangent(c.lane, c.at);
  const sin = Math.sin(heading),
    cos = Math.cos(heading);
  const center = target - side(c);
  for (const other of fleet) {
    if (c === other) continue;
    const dx = other.x - c.x,
      dz = other.z - c.z;
    const across = dx * cos - dz * sin;
    if (Math.abs(across - center) > 2.55) continue;
    const along = -dx * sin - dz * cos;
    const opposing = Math.cos(other.yaw - heading) < 0;
    if (along > -14 && along < (opposing ? 75 : 26)) return false;
  }
  return true;
}
