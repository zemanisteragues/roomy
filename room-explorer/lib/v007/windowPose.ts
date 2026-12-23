import type { Point } from '../navigation';
import type { Journey } from '../v005/journey';
import type { City } from '../v006/city';
import { polygonHit, type Building } from '../v005/site';
import type { Plan } from '../v001/types';

// Project the footprint onto the apartment's local X/Z axes. Three's positive
// Y rotation takes local +X towards world -Z.
function bounds(path: Point[], yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const u = path.map(([x, z]) => x * c - z * s);
  const v = path.map(([x, z]) => x * s + z * c);
  return { left: Math.min(...u), right: Math.max(...u), front: Math.min(...v), back: Math.max(...v) };
}

function world(u: number, v: number, yaw: number): Point {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return [u * c + v * s, v * c - u * s];
}

// Map data identifies the parcel and entrance but not the unit. Fit one
// compass frame to the whole suite. A side street at a corner counts too.
function bearing(city: City, wings: Building[], path: Point[], plan: Plan) {
  let longest = 0,
    axis = 0;
  for (const b of wings)
    b.path.forEach(([x, z], i) => {
      const [u, v] = b.path[(i + 1) % b.path.length];
      const length = Math.hypot(u - x, v - z);
      if (length > longest) {
        longest = length;
        axis = Math.atan2(z - v, u - x);
      }
    });
  const sides = new Set(plan.windows.map((o) => o.side));
  if (!sides.size) sides.add(0);
  let best = -Infinity,
    angle = axis;
  for (let i = 0; i < 4; i++) {
    const yaw = axis + (i * Math.PI) / 2;
    const { left, right, front, back } = bounds(path, yaw);
    const midX = (left + right) / 2,
      midZ = (front + back) / 2;
    const edges = [
      [midX, front],
      [right, midZ],
      [midX, back],
      [left, midZ],
    ];
    let score = 0;
    for (const side of sides) {
      if (!edges[side]) continue;
      const [u, v] = edges[side];
      const [x, z] = world(u, v, yaw);
      const { road, distance, point } = city.nearestStreet([x, z]);
      if (!road) continue;
      const [nx, nz] = world(Math.sign(u - midX), Math.sign(v - midZ), yaw);
      const aligned = ((point[0] - x) * nx + (point[1] - z) * nz) / Math.max(1, distance);
      if (aligned <= 0) continue;
      const named = wings[0].address?.toLowerCase().includes(road.name.toLowerCase());
      const access = Math.min(1, city.roadWidth(road.name) / 8);
      score += (aligned * (access + (named ? 0.45 : 0))) / (1 + Math.abs(distance - 10) / 18);
    }
    if (score > best) {
      best = score;
      angle = yaw;
    }
  }
  return angle;
}

// Some addresses (including 28 Exeter) have separate outlines for touching
// wings. Do not aim the viewer into an adjoining wing of the same building.
export function windowSite(j: Journey, city: City) {
  const { building, door, yaw } = j.front;
  const { layout, plan } = j.home;
  const reference = layout?.rooms.find((r) => r.plan?.windows.length)?.plan ?? plan;
  const wings = [building];
  if (building.address && building.path?.length) {
    const candidates = city.nearBuildings(...door, 125).filter((b) => b.address === building.address);
    for (const wing of wings) {
      for (const b of candidates) {
        if (wings.includes(b) || b.id === building.id) continue;
        if (
          b.path.some(([x, z]) => polygonHit(wing.path, x, z, 0.35)) ||
          wing.path.some(([x, z]) => polygonHit(b.path, x, z, 0.35))
        )
          wings.push(b);
      }
    }
  }
  const path = wings.flatMap((b) => b.path ?? []);
  const angle = reference?.windows.length && path.length >= 3 ? bearing(city, wings, path, reference) : yaw;
  return { path, angle, hosts: new Set(wings.map((b) => b.id)) };
}

export function windowPose(j: Journey, city: City, index: number, site = windowSite(j, city)) {
  const { door, yaw } = j.front;
  const { floor, layout, plan } = j.home;
  const pin = layout?.rooms[index];
  const room = pin?.plan ?? plan;
  const y = city.ground(...door) + (floor - 1) * 3.3;
  const north = ((pin?.north ?? 0) * Math.PI) / 180;
  const dx = ((pin?.x ?? 0.5) - 0.5) * (layout?.width ?? 0);
  const dz = ((pin?.y ?? 0.5) - 0.5) * (layout?.width ?? 0);
  if (!room?.windows.length || site.path.length < 3) {
    const [x, z] = world(dx, dz - 3, yaw);
    return { x: x + door[0], y, z: z + door[1], yaw: yaw - north };
  }
  const angle = site.angle - north;
  const { left, right, front, back } = bounds(site.path, angle);
  const [du, dv] = world(dx, dz, north);
  let u = (left + right) / 2 + du,
    v = (front + back) / 2 + dv;
  // Snap perpendicular to each glazed wall, retaining the floor-plan offset
  // along the facade. Corner windows share the same rigid camera transform.
  const sides = new Map(room.windows.map((o) => [o.side, o]));
  if (sides.has(0) !== sides.has(2)) v = sides.has(0) ? front - sides.get(0)!.z : back - sides.get(2)!.z;
  if (sides.has(1) !== sides.has(3)) u = sides.has(1) ? right - sides.get(1)!.x : left - sides.get(3)!.x;
  const [x, z] = world(u, v, angle);
  return { x, y, z, yaw: angle };
}
