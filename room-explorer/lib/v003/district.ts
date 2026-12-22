import type { Point } from '../navigation';

// The six named centerlines are straightened from the Back Bay extract.
// Beyond these intersections the spacing repeats, with locally seeded blocks.
// Addresses use signed integer indices so negative blocks also regenerate exactly.
export const crossX = (i: number) => i * (i < 0 ? 201 : 190);
export const crossZ = (i: number) => i * (i < 0 ? 115 : 95);
export const indexX = (x: number) => Math.floor(x / (x < 0 ? 201 : 190) + 0.5);
export const indexZ = (z: number) => Math.floor(z / (z < 0 ? 115 : 95) + 0.5);
export const streetX = (i: number) =>
  ['Fairfield St', 'Exeter St', 'Dartmouth St'][i + 1] ?? (i < 0 ? 'West ' : 'East ') + Math.abs(i) + ' St';
export const streetZ = (i: number) =>
  ['Commonwealth Ave', 'Newbury St', 'Boylston St'][i + 1] ??
  (i < 0 ? 'North ' : 'South ') + Math.abs(i) + ' Ave';
export const curb = 6;
export const setback = 11;
export const start: Point = [-8.58, -6.55];
export const heading = 2.537;
export type Parked = { x: number; z: number; yaw: number; variant: number };
type Layout = { trees: Point[]; lamps: Point[]; hydrants: Point[]; parking: Parked[] };

export type Axes = {
  direction?: (vertical: boolean, index: number) => number;
  crossX: (i: number) => number;
  crossZ: (i: number) => number;
  indexX: (x: number) => number;
  indexZ: (z: number) => number;
  streetX: (i: number) => string;
  streetZ: (i: number) => string;
};
export function makeDistrict(axes: Axes) {
  const { crossX, crossZ, indexX, indexZ, streetX, streetZ } = axes;
  function streetAt(x: number, z: number) {
    const ix = indexX(x),
      iz = indexZ(z);
    return Math.abs(x - crossX(ix)) < Math.abs(z - crossZ(iz)) ? streetX(ix) : streetZ(iz);
  }
  function groundLevel(x: number, z: number) {
    const dx = Math.abs(x - crossX(indexX(x))),
      dz = Math.abs(z - crossZ(indexZ(z)));
    const slope = Math.max(dx, dz) < 9.58 ? 1.2 : 0.17;
    return 0.14 * Math.max(0, Math.min(1, (Math.min(dx, dz) - curb) / slope));
  }

  const cache = new Map<string, Layout>();
  function layout(ix: number, iz: number) {
    const key = ix + ':' + iz;
    const previous = cache.get(key);
    if (previous) return previous;
    const data: Layout = { trees: [], lamps: [], hydrants: [], parking: [] };
    const centerX = crossX(ix),
      centerZ = crossZ(iz);
    // Build each street segment from its lower-index endpoint once. Cull by
    // distance to the active crossing, with a margin for the midpoint handoff.
    for (let a = ix - 2; a <= ix + 1; a++)
      for (let b = iz - 3; b <= iz + 2; b++) {
        for (const vertical of [false, true]) {
          const x = crossX(a),
            z = crossZ(b);
          const length = vertical ? crossZ(b + 1) - z : crossX(a + 1) - x;
          if (Math.abs(vertical ? x - centerX : z - centerZ) > (vertical ? 205 : 196)) continue;
          const inRange = ([px, pz]: Point) => Math.abs(px - centerX) < 235 && Math.abs(pz - centerZ) < 196;
          for (const side of [-1, 1]) {
            const local = (u: number, v: number): Point =>
              vertical ? [x + side * v, z + u] : [x + u, z + side * v];
            const frontage = (u: number) =>
              a === 0 && b === 0 && vertical && side > 0 && u > 19.5 && u < 28.5;
            const add = (list: Point[], p: Point) => {
              if (inRange(p)) list.push(p);
            };
            for (const at of [11.75, length - 11.75]) add(data.hydrants, local(at, 6.54));
            const count = Math.max(1, Math.round((length - 28) / 15.8));
            const spacing = (length - 28) / count;
            for (let k = 0; k <= count; k++) {
              const at = 14 + k * spacing;
              if (!frontage(at)) add(data.trees, local(at, 6.98));
              if (k < count) add(data.lamps, local(frontage(at + spacing / 2) ? 19 : at + spacing / 2, 6.61));
            }
            const n = Math.max(1, Math.floor((length - 29) / 7.7));
            for (let k = 0; k <= n; k++) {
              const at = 14.5 + (k * (length - 29)) / n;
              const seed =
                (Math.imul(a, 7193) ^
                  Math.imul(b, 3781) ^
                  Math.imul(k + 47, 7933) ^
                  Math.imul(side, 137) ^
                  (vertical ? 284 : 39)) >>>
                0;
              if (seed % 5 === 0 || frontage(at)) continue;
              const p = local(at, 4.57);
              if (inRange(p))
                data.parking.push({
                  x: p[0],
                  z: p[1],
                  yaw: vertical
                    ? axes.direction?.(true, a) === -1
                      ? 0
                      : Math.PI
                    : axes.direction?.(false, b) === 1
                      ? -Math.PI / 2
                      : Math.PI / 2,
                  variant: [0, 7, 3, 5, 6, 1, 8, 9][(Math.imul(seed, 0x9e3779b1) >>> 22) % 8],
                });
            }
          }
        }
      }
    if (cache.size >= 6) cache.delete(cache.keys().next().value!);
    cache.set(key, data);
    return data;
  }
  const fixturesNear = (ix: number, iz: number) => layout(ix, iz);
  const parkingNear = (ix: number, iz: number) => layout(ix, iz).parking;

  return { ...axes, streetAt, groundLevel, fixturesNear, parkingNear };
}
export type District = ReturnType<typeof makeDistrict>;
export const district = makeDistrict({ crossX, crossZ, indexX, indexZ, streetX, streetZ });
export const { streetAt, groundLevel, fixturesNear, parkingNear } = district;
