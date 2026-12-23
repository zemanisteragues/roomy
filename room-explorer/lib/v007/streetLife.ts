import type { City } from '../v006/city';
import type { Point } from '../navigation';

export type Installation = {
  kind: 'cart' | 'works';
  stop: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  gradeX: number;
  gradeZ: number;
  footprint: { x: number; z: number; r: number }[];
};

// Probe both sides ahead of the map stops. A refreshed survey can remove
// a spot, so leave the block alone when no clear level space is available.
export function streetLife(city: City) {
  const sites: Installation[] = [];
  const stands = new Set([
    'Back Bay',
    'Boston Common',
    'UMass Boston',
    'HarborWalk',
    'Castle Island',
    'North End',
  ]);
  const works = new Set([
    'South End',
    'Mission Hill',
    'Fort Point',
    'East Boston',
    'Dorchester',
    'Charlestown',
  ]);
  for (const stop of city.stops) {
    const cart = stands.has(stop.name);
    if (!cart && !works.has(stop.name)) continue;
    const [a, b] = stop.pos,
      c = Math.cos(stop.yaw),
      s = Math.sin(stop.yaw);
    const radius = cart ? 1.49 : 2.11;
    search: for (let d = 12; d <= 56; d += 3) {
      for (const offset of [9, 11, 13, 15.5, 18, 22]) {
        for (const side of [-1, 1]) {
          const x = a + d * s + side * offset * c,
            z = b - d * c + side * offset * s;
          if (
            !city.clearOfRoad(x, z, 2.35 + radius) ||
            city.obstructed(x, z, radius + 0.5) ||
            !city.onLand(x, z)
          )
            continue;
          if (city.stops.some((p) => (x - p.pos[0]) ** 2 + (z - p.pos[1]) ** 2 < 8 ** 2)) continue;
          if (sites.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < 24 ** 2)) continue;
          if (
            city.nearBuildings(x, z, 8).some((building) => {
              const step = city.fronts.get(building.id)?.step;
              return step && (x - step[0]) ** 2 + (z - step[1]) ** 2 < (radius + 1.65) ** 2;
            })
          )
            continue;
          const ground = city.pavement ?? city.ground,
            y = ground(x, z);
          const yaw = Math.atan2(-side * c, -side * s);
          const at = (u: number, v: number): Point => [
            x + u * Math.cos(yaw) + v * Math.sin(yaw),
            z - u * Math.sin(yaw) + v * Math.cos(yaw),
          ];
          const corners = [at(radius, 0), at(-radius, 0), at(0, radius), at(0, -radius)];
          if (corners.some((p) => !city.walkable(p) || Math.abs(ground(...p) - y) > 0.094)) continue;
          const gradeX = (ground(...corners[0]) - ground(...corners[1])) / (2 * radius);
          const gradeZ = (ground(...corners[2]) - ground(...corners[3])) / (2 * radius);
          const footprint: Installation['footprint'] = [];
          for (const u of cart ? [-0.54, 0, 0.54] : [-1.25, -0.62, 0, 0.62, 1.25]) {
            for (const v of cart ? [0.09, -0.39] : [-0.66, 0, 0.66]) {
              const [px, pz] = at(u, v);
              footprint.push({ x: px, z: pz, r: cart ? 0.43 : 0.4 });
            }
          }
          sites.push({
            kind: cart ? 'cart' : 'works',
            stop: stop.name,
            x,
            y,
            z,
            yaw,
            gradeX,
            gradeZ,
            footprint,
          });
          break search;
        }
      }
    }
  }
  return sites;
}
