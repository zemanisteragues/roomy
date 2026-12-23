import { cell, spatial } from './spatial';
import type { Point } from '../navigation';
import { length, polygonHit, type Building, type Front } from './site';

type Edge = [Point, Point];
type Segment = { a: Point; b: Point; name: string; size: number; width: number };
type Prop = { x: number; z: number; r: number };
export function createSpace(
  {
    buildings,
    land,
    bounds,
    streets,
    roadWidth,
    openShore,
  }: {
    buildings: Building[];
    land: Point[][];
    streets: { path: Point[]; name: string }[];
    bounds: { left: number; right: number; top: number; bottom: number };
    roadWidth: (name: string) => number;
    openShore?: boolean;
  },
  fixtures: Prop[] = [],
  ground?: (x: number, z: number) => number,
) {
  const lots = spatial<Building>(),
    walls = spatial<Edge>(),
    poles = spatial<Prop>(),
    roads = spatial<Segment>();
  const shoreRows = new Map<number, Edge[]>();
  function ring(path: Point[], coast = false) {
    for (let i = 0; i < path.length; i++) {
      const a = path[i],
        b = path[(i + 1) % path.length],
        edge: Edge = [a, b];
      if (length(a, b) < 0.001) continue;
      if (!coast || !openShore) walls.add(edge, edge);
      if (!coast) continue;
      const end = Math.floor(Math.max(a[1], b[1]) / cell);
      for (let row = Math.floor(Math.min(a[1], b[1]) / cell); row <= end; row++) {
        if (!shoreRows.has(row)) shoreRows.set(row, []);
        shoreRows.get(row)!.push(edge);
      }
    }
  }
  for (const p of land) ring(p, true);
  // Keep the survey boundary solid even where the clipped shoreline
  // coincides with it. Walkers always use the original land rings.
  if (openShore) {
    const { left, right, top, bottom } = bounds;
    ring([
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ]);
  }
  for (const b of buildings) {
    lots.add(b, b.path);
    ring(b.path);
  }
  function register(props: Prop[]) {
    for (const prop of props) poles.add(prop, [[prop.x, prop.z]], prop.r + 4);
  }
  register(fixtures);
  for (const road of streets) {
    const width = roadWidth(road.name);
    for (let i = 1; i < road.path.length; i++) {
      const a = road.path[i - 1],
        b = road.path[i],
        size = length(a, b);
      if (size > 0.01) roads.add({ a, b, size, width, name: road.name }, [a, b], ground ? 35 : 100);
    }
  }
  function clearOfRoad(x: number, z: number, margin: number, except?: string) {
    for (const { a, b, size, width, name } of roads.near(x, z)) {
      if (width < 4 || name === except) continue;
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (size * size)));
      if ((a[0] + t * dx - x) ** 2 + (a[1] + t * dz - z) ** 2 < (width / 2 + margin) ** 2) return false;
    }
    return true;
  }
  function nearestStreet([x, z]: Point) {
    let gap = Infinity,
      road: Segment | undefined,
      point: Point = [x, z];
    for (const r of roads.near(x, z)) {
      const { a, b, size } = r;
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (size * size)));
      const u = a[0] + t * dx,
        v = a[1] + t * dz,
        d = (u - x) ** 2 + (v - z) ** 2;
      if (d < gap) {
        gap = d;
        road = r;
        point = [u, v];
      }
    }
    return { point, road, distance: Math.sqrt(gap) };
  }
  function onLand(x: number, z: number) {
    if (x < bounds.left || x > bounds.right || z < bounds.top || z > bounds.bottom) return false;
    if (ground && ground(x, z) <= 0.08) return false;
    let inside = false;
    for (const [[a, b], [c, d]] of shoreRows.get(Math.floor(z / cell)) ?? []) {
      if (b > z !== d > z && x < a + ((c - a) * (z - b)) / (d - b)) inside = !inside;
    }
    return inside;
  }
  function blocked(x: number, z: number, r = 0.32) {
    return lots.near(x, z).some((b) => polygonHit(b.path, x, z, r));
  }
  function obstructed(x: number, z: number, r = 0.32) {
    return (
      blocked(x, z, r) || poles.near(x, z).some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 <= (p.r + r) ** 2)
    );
  }
  const terrain = { edges: walls.near, props: poles.near };
  function walkable([x, z]: Point) {
    return onLand(x, z) && !obstructed(x, z);
  }
  function visible(a: Point, b: Point) {
    const n = Math.ceil(length(a, b) / 0.23);
    for (let i = 1; i <= n; i++) {
      if (!walkable([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false;
    }
    return true;
  }

  // Look outwards from either winding of a GIS ring. Avoid shared walls,
  // the shoreline and projecting a doorway into a tree or an adjoining wing.
  function entrance(building: Building): Front | undefined {
    const path = building.path;
    let front: Front | undefined,
      best = Infinity;
    for (let i = 0; i < path.length; i++) {
      const a = path[i],
        b = path[(i + 1) % path.length],
        span = length(a, b);
      if (span < 2.35) continue;
      const door: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const { distance, road, point } = nearestStreet(door);
      const cost = Math.min(110, distance) - Math.min(10, span) * 0.55;
      if (cost >= best) continue;
      for (const side of [1, -1]) {
        const dx = ((b[1] - a[1]) * side) / span,
          dz = ((a[0] - b[0]) * side) / span;
        const at = (k: number): Point => [door[0] + k * dx, door[1] + k * dz];
        const step = at(2.05);
        if (ground && (!onLand(...door) || Math.abs(ground(...door) - ground(...step)) > 0.32)) continue;
        if (!walkable(at(0.5)) || !walkable(step) || !walkable(at(1.24))) continue;
        if (road && distance < road.width / 2 + 2.8 && length(point, step) < distance) continue;
        const name =
          building.address || (road?.name || (ground ? 'Boston' : 'Columbia Point')) + ' · ' + building.id;
        front = {
          building: { ...building, address: name },
          door,
          yaw: Math.atan2(dx, dz),
          step,
          curb: step,
          road: { vertical: false, index: 0 },
        };
        best = cost;
        break;
      }
    }
    return front;
  }
  const campusFronts = new Map<string, Front>();
  for (const b of buildings) {
    const f = entrance(b);
    if (f) campusFronts.set(b.id, f);
  }

  return {
    nearestStreet,
    clearOfRoad,
    onLand,
    obstructed,
    terrain,
    walkable,
    visible,
    campusFronts,
    register,
    blocked,
  };
}
