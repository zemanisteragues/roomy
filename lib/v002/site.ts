import type { Point } from '../navigation';
import type { Plan, RoomObject } from '../v001/types';

export const entry: Point = [11, 24],
  highFloor = 19.8,
  apartmentDoor = 17.05,
  roomX = 14.45;
export const limit = 65;
export const start: Point = [-10.12, -6.98];
export const curb = 6;
export const parking: { x: number; z: number; yaw: number; variant: number }[] = [];
export const trees: Point[] = [],
  lamps: Point[] = [],
  hydrants: Point[] = [];
for (const flip of [false, true])
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      const site = (l: number, t: number): Point => (flip ? [side * t, l * end] : [l * end, side * t]);
      // Clear the marked crossing and the rental's drop-off zone.
      const frontage = flip && side === 1 && end === 1;
      for (const [i, l] of [15.5, 23, 31, 38.5, 49, 56.5, 68].entries()) {
        if ((i === 1 && frontage) || (i + Number(flip) + (side + end + 2) / 2) % 5 === 1) continue;
        const [x, z] = site(l, 4.57);
        parking.push({
          x,
          z,
          yaw: flip ? Math.PI : Math.PI / 2,
          variant: [0, 7, 3, 5, 6, 1, 8, 9][(i + 3 + side + end + Number(flip)) % 8],
        });
      }
      for (const n of [13.6, 29.8, 43.8, 58, 74, 89, 105]) trees.push(site(n, 6.94));
      for (const n of [19, 36, 53, 68, 86]) lamps.push(site(n, 6.59));
      hydrants.push(site(11.5, 6.49));
    }

function solid(x: number, z: number, width: number, depth: number): RoomObject {
  return {
    x,
    z,
    width,
    depth,
    height: 1,
    yaw: 0,
    shape: 'box',
    solid: true,
    id: 'structure',
    label: 'structure',
    score: 1,
    color: '',
    source: 'semantic',
    evidence: [],
  };
}
export const upperObjects = (room: Plan) =>
  room.objects.map((item) => ({
    ...item,
    x: roomX + item.z,
    z: entry[1] - item.x,
    yaw: item.yaw + Math.PI / 2,
  }));
export function makeSite(room: Plan, upper: boolean): Plan {
  // The same +X axis runs from the entrance, through the lobby, into the car.
  // The seventh floor wraps back towards Exeter Street. All units are metres.
  const lift: Point[] = [
    [21, 22.9],
    [21, 22.7],
    [23.55, 22.7],
    [23.55, 25.3],
    [21, 25.3],
    [21, 25.1],
  ];
  if (upper) {
    return {
      ...room,
      objects: upperObjects(room),
      boundary: [
        [11, 20.21],
        [apartmentDoor, 20.21],
        [apartmentDoor, 23.2],
        [17.21, 23.2],
        [17.21, 22.18],
        [20.95, 22.18],
        [20.95, 22.9],
        ...lift,
        [20.95, 25.1],
        [20.95, 25.82],
        [17.21, 25.82],
        [17.21, 24.8],
        [apartmentDoor, 24.8],
        [apartmentDoor, 27.79],
        [11, 27.79],
      ],
      spawn: [22.3, 24],
      heading: -Math.PI / 2,
    };
  }
  const L = limit,
    w = 10.68;
  const boundary: Point[] = [
    [-w, -L],
    [w, -L],
    [w, -w],
    [L, -w],
    [L, w],
    [w, w],
    [w, 22.6],
    [11.14, 22.6],
    [11.14, 19.2],
    [20.9, 19.2],
    [20.9, 22.9],
    ...lift,
    [20.9, 25.1],
    [20.9, 28.8],
    [11.14, 28.8],
    [11.14, 25.4],
    [w, 25.4],
    [w, L],
    [-w, L],
    [-w, w],
    [-L, w],
    [-L, -w],
    [-w, -w],
  ];
  const objects: RoomObject[] = [];
  // On foot, use the crosswalks. One obstacle per road arm also covers
  // parked cars and keeps the router from preferring the middle of traffic.
  for (const sign of [-1, 1]) {
    objects.push(solid(sign * 7.05, -sign * 10.3, 0.14, 0.14));
    objects.push(solid(0, sign * 38, 12, 56.8), solid(sign * 38, 0, 56.8, 12));
    for (const s of [-1, 1]) objects.push(solid(sign * 6.55, s * 6.55, 0.29, 0.29));
    for (const [mid, size] of [
      [1.35, 1.5],
      [4.95, 3.7],
      [8.85, 1.5],
    ])
      objects.push(solid(11 + mid, 24 + sign * 4.12, size, 1.87));
  }
  objects.push(solid(0, 0, 12.62, 12.62));
  for (const [x, z] of [...trees, ...lamps, ...hydrants])
    if (Math.max(Math.abs(x), Math.abs(z)) < L) objects.push(solid(x, z, 0.48, 0.48));
  return { ...room, objects, boundary, spawn: start, heading: 2.52 };
}

export function groundLevel(x: number, z: number) {
  const r = Math.min(Math.abs(x), Math.abs(z));
  const ramp = Math.max(Math.abs(x), Math.abs(z)) < 9.58;
  return 0.14 * Math.min(1, Math.max(0, (r - 6) / (ramp ? 1.2 : 0.17)));
}
