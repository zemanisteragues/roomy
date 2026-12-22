import * as T from 'three';
import { district, type District, curb, setback } from '../../../lib/v003/district';

// Variable spacing puts extra vertices under tires, along the granite curb and
// in the dropped ramps. Texture coordinates are in world metres across seams.
class Surface {
  positions: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  vertex(x: number, y: number, z: number, u: number, v: number, shade: number) {
    this.positions.push(x, y, z);
    this.uvs.push(u, v);
    this.colors.push(shade, shade, shade);
  }
  grid(cols: number[], rows: number[], add: (x: number, z: number) => void) {
    const w = cols.length;
    for (let i = 0; i < rows.length; i++)
      for (let j = 0; j < w; j++) {
        const k = this.positions.length / 3;
        add(cols[j], rows[i]);
        if (i && j) this.indices.push(k - w - 1, k - 1, k - w, k - w, k - 1, k);
      }
  }
  mesh(material: T.Material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, material);
    mesh.receiveShadow = true;
    return mesh;
  }
}
const sides = [-1, 1];
const lane = [-6, -5.86, -5.74, -5.3, -3, -1.4, -0.88, -0.49, 0, 0.49, 0.88, 1.4, 3, 5.3, 5.74, 5.86, 6];
const gap = [6, 6.014, 6.039, 6.21, 6.24, 6.65, 7.23, 8.2, 9.52, 9.65, 10.18, 10.84, setback + 0.04];
const weather = (x: number, z: number) =>
  0.92 + 0.075 * Math.sin(0.85 * x + 1.7 * Math.cos(0.74 * z)) + 0.095 * Math.sin(0.48 * z + 0.32 * x);
const asphaltUV = (s: Surface, x: number, y: number, z: number, value: number) => {
  const u = x + 0.28 * Math.sin(0.82 * z + 0.25 * x) + 0.12 * Math.sin(0.81 * x + z);
  const v = z - 0.22 * Math.sin(0.43 * x + 0.3 * z);
  s.vertex(x, y, z, (u + 0.31 * v) / 3.6, (-v + 0.31 * u) / 3.6, value);
};
function tar(road: Surface, x: number, z: number, width: number, length: number) {
  for (const vertical of [true, false]) {
    const end = (vertical ? length : width) - curb;
    const n = Math.ceil((end - curb) / 4.6);
    const run = Array.from({ length: n + 1 }, (_, i) => curb + (i * (end - curb)) / n);
    road.grid(vertical ? lane : run, vertical ? run : lane, (u, v) => {
      const edge = Math.abs(vertical ? u : v);
      const wear = edge > 5.86 ? 0.29 : edge > 5.7 ? 0.6 : edge < 1 && edge > 0.6 ? 0.7 : 1;
      asphaltUV(road, x + u, 0, z + v, weather(x + u, z + v) * wear);
    });
  }
  road.grid(lane, lane, (u, v) => {
    const traffic = Math.min(Math.abs(u), Math.abs(v));
    asphaltUV(road, x + u, 0, z + v, weather(x + u, z + v) * (traffic > 0.6 && traffic < 1 ? 0.72 : 1));
  });
}
function sidewalk(paving: Surface, x: number, z: number, width: number, length: number, grid: District) {
  const { groundLevel } = grid;
  // One corner belongs to each block. Across tile swaps the same geometry
  // lands at the same coordinates, including the slopes at either crossing.
  const long = (span: number, ends: number[]) => {
    const stop = ends.at(-1)!;
    const n = Math.ceil((span - 2 * stop) / 7);
    return [
      ...ends,
      ...Array.from({ length: n - 1 }, (_, i) => stop + ((span - 2 * stop) * (i + 1)) / n),
      ...ends
        .slice()
        .reverse()
        .map((t) => span - t),
    ];
  };
  const draw = (u: number, v: number) => {
    const a = x + u,
      b = z + v;
    const dx = Math.min(u, width - u),
      dz = Math.min(v, length - v),
      edge = Math.min(dx, dz);
    // Keep a continuous curb reveal and a tiny bevel, interrupted only at ramps.
    const kerb = Math.max(dx, dz) > 9.58 && edge < 6.22;
    const y = kerb ? (edge < 6.01 ? 0.001 : edge < 6.02 ? 0.121 : 0.14) : groundLevel(a, b);
    const wall = grid !== district ? 1 : edge > 10.84 ? 0.46 : edge > 10.18 ? 0.76 : 1;
    const shadow = kerb ? (edge < 6.01 ? 0.37 : edge < 6.02 ? 0.88 : 1.42) : edge < 6.25 ? 0.55 : wall;
    paving.vertex(a, Math.max(0.001, y), b, a / 3.18, -b / 3.18, shadow * weather(a, b));
  };
  // Mapped buildings have individual setbacks and walkable courtyards.
  if (grid !== district) {
    paving.grid(long(width, gap), long(length, gap), draw);
    return;
  }
  const lengthwise = long(length, gap);
  const across = long(width, [gap.at(-1)!]);
  for (const positive of [true, false]) {
    const strip = (span: number) =>
      positive
        ? gap
        : gap
            .slice()
            .reverse()
            .map((t) => span - t);
    paving.grid(strip(width), lengthwise, draw);
    paving.grid(across, strip(length), draw);
  }
}

function markings(paint: Surface, x: number, z: number, width: number, length: number, grid: District) {
  // Paint is a thin decal following the same cracks and roughness as the tar.
  for (const vertical of [true, false]) {
    const stripe = (side: number, along: number, w: number, d: number, theta = 0, strength = 1) => {
      if (grid.direction && Math.abs(along) < 17) {
        const flow = grid.direction(vertical, vertical ? grid.indexX(x) : grid.indexZ(z));
        if (flow !== (vertical ? 1 : -1)) {
          along *= -1;
          side *= -1;
        }
      }
      const c = Math.cos(theta),
        s = Math.sin(theta);
      paint.grid([-w / 2, w / 2], [-d / 2, d / 2], (u, v) => {
        const a = side + u * c - v * s,
          b = along + u * s + v * c;
        const X = x + (vertical ? a : -b),
          Z = z + (vertical ? b : a);
        asphaltUV(paint, X, 0.003, Z, strength * weather(X, Z));
      });
    };
    for (const side of sides) {
      for (let j = -5.25; j < 6; j += 1.05) stripe(j, 8 * side, 0.51, 2.67);
      const span = vertical ? length : width;
      stripe(3.23 * side, vertical ? span / 2 : -span / 2, 0.099, span - 22);
      stripe(5.82 * side, vertical ? span / 2 : -span / 2, 0.27, span - 20, 0, 0.21);
      stripe(0.39 * side, 16.7, 0.19, 1.78, 0.49 * side);
    }
    stripe(0, -10.21, 6.42, 0.34);
    stripe(0, 16.06, 0.21, 3.1);
  }
}

export function streetscape(
  ix: number,
  iz: number,
  asphalt: T.Material,
  stone: T.Material,
  paint: T.Material,
  grid: District = district,
) {
  const { crossX, crossZ } = grid;
  const road = new Surface(),
    sidewalks = new Surface(),
    markingsLayer = new Surface();
  for (let i = ix - 2; i <= ix + 1; i++)
    for (let j = iz - 3; j <= iz + 2; j++) {
      const x = crossX(i),
        z = crossZ(j);
      const width = crossX(i + 1) - x,
        length = crossZ(j + 1) - z;
      tar(road, x, z, width, length);
      sidewalk(sidewalks, x, z, width, length, grid);
      markings(markingsLayer, x, z, width, length, grid);
    }
  return [road.mesh(asphalt), sidewalks.mesh(stone), markingsLayer.mesh(paint)];
}
