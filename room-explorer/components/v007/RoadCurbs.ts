import * as T from 'three';
import type { City, Street } from '../../lib/v006/city';
import { stationing, curbRamp, curbHeight, hasCurb } from '../../lib/v007/roads';

type Section = { x: number; z: number; nx: number; nz: number; scale: number };
const strips = new WeakMap<Street, Section[][]>();

// Build once for any street touching the current tile, then reuse the
// sampled cross-sections on neighbouring tiles. A section belongs to the
// tile containing its midpoint. Its UVs can run into the two-metre gutter.
function sections(city: City, street: Street) {
  const cached = strips.get(street);
  if (cached) return cached;
  const { length, frame } = stationing(street.path);
  const half = city.roadWidth(street.name) / 2;
  const stripsForStreet: Section[][] = [];
  strips.set(street, stripsForStreet);
  if (length <= 22) return stripsForStreet;
  const steps = Math.ceil((length - 21) / 1.4);
  for (const side of [-1, 1]) {
    const row: Section[] = [];
    for (let i = 0; i <= steps; i++) {
      const d = 10.5 + ((length - 21) * i) / steps;
      const f = frame(d);
      const nx = side * f.nx,
        nz = side * f.nz;
      const x = f.x + nx * half,
        z = f.z + nz * half;
      const clear =
        city.clearOfRoad(x, z, 1.15, street.name) &&
        city.clearOfRoad(x + 1.89 * nx, z + 1.89 * nz, 0.25, street.name);
      row.push({ x, z, nx, nz, scale: clear ? curbRamp(Math.min(d, length - d)) : 0 });
    }
    stripsForStreet.push(row);
  }
  return stripsForStreet;
}

export function curbs(city: City, x: number, z: number, size: number) {
  const verts: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const width = 2.18;
  const profile = [
    [0.01, -0.05],
    [0.022, 0.085],
    [0.065, curbHeight],
    [0.32, curbHeight],
    [1.41, curbHeight],
    [width, -0.025],
  ];
  for (const s of city.nearStreets(x + size / 2, z + size / 2, size)) {
    if (!hasCurb(s.name, city.roadWidth(s.name)) || city.bridges.includes(s.id)) continue;
    const rows = sections(city, s);
    for (const [side, row] of rows.entries()) {
      let last = -1;
      for (let i = 1; i < row.length; i++) {
        const a = row[i - 1],
          b = row[i];
        if (!a.scale && !b.scale) continue;
        const px = (a.x + b.x) / 2 + 0.5 * (a.nx + b.nx),
          pz = (a.z + b.z) / 2 + 0.5 * (a.nz + b.nz);
        if (px < x || pz < z || px >= x + size || pz >= z + size) continue;
        const append = (f: Section) => {
          for (const [w, h] of profile) {
            const u = f.x + f.nx * w,
              v = f.z + f.nz * w;
            verts.push(u, city.ground(u, v) + (h + 0.025) * f.scale - 0.025, v);
            uv.push((u - x) / size, (v - z) / size);
          }
        };
        if (last !== i - 1) append(a);
        append(b);
        last = i;
        const n = profile.length;
        const k = verts.length / 3 - n * 2;
        for (let j = k; j < k + n - 1; j++) {
          if (side) indices.push(j, j + 1, j + n, j + 1, j + n + 1, j + n);
          else indices.push(j, j + n, j + 1, j + 1, j + n, j + n + 1);
        }
      }
    }
  }
  if (!verts.length) return;
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
