import * as T from 'three';
import type { Building, Entry } from '../../../lib/v005/site';
import type { Point } from '../../../lib/navigation';
import { seeded } from '../../v001/furniture/materials';
import type { Paint } from '../../v003/buildings/materials';

// Albedos, before the warm directional light. Vary the amount of iron
// oxide in fired clay, cool granite and buff sandstone between parcels.
const masonry = [
  0x8d5145, 0xbc8972, 0x74453e, 0x9a5a44, 0x8b674e, 0x784337, 0x6a4b41, 0xad876e, 0x934e40, 0x905d49,
  0x6d3f37, 0xb1997e,
];
const towers = [0xd1c6b8, 0xaaa6a2, 0xb6c6cc, 0x999593];
const stone = [0xcfbfac, 0xbeb6a9, 0x917d69, 0x996f55, 0x806454, 0xbca98e];

// The skyline and the street-level renderer share this choice. Surveyed
// heights, boundaries, entrances and sill elevations remain unchanged.
type Glazing = 'terminal' | 'offices' | 'harbor';
const granite = [0xd8cbb8, 0xb6aa99, 0xa79f95, 0xbeaf9e];
const metal = [0xc1cbd0, 0x8a9aa4, 0x6f8189, 0xd4dbdb];
const spandrels = {
  terminal: [0xc8d3d9, 0xa1b4bf, 0xb1bfc9, 0x7c97aa],
  offices: [0x8e938e, 0xbeafa1, 0x827a70, 0x979fa8],
  harbor: [0x789da5, 0xacc4c6, 0x879da8, 0x628590],
};
const rowhouses: Record<string, number[]> = {
  'Beacon Hill': [0x894032, 0x9a4a3a, 0x84483e, 0x753631, 0x9d5945],
  'Back Bay': [0x885345, 0x9c6649, 0x77463b, 0xa2765c, 0xba9976, 0x804f40],
  'North End': [0x884339, 0x9f5440, 0x884b37, 0xbc846a],
  Downtown: [0xb2997a, 0xb4a490, 0x926958, 0x975d48],
  Seaport: [0x97503e, 0xac664e, 0xa47358, 0xb69680],
};

// Elevations are relative to a level floor, even when one end of the
// building stands higher than the other. The foundation closes the gap.
export type GroundFloor = { floor: number; bottom: number; minHeight: number; shops: boolean };
export type Lot = {
  path: Point[];
  top: number;
  entry?: Entry;
  tower: boolean;
  glazing?: Glazing;
  clay: number;
  stone: number;
  seed: number;
  grade?: GroundFloor;
};

export type Front = {
  x: number;
  z: number;
  yaw: number;
  width: number;
  base: number;
  top: number;
  stone: number;
  seed: number;
  tower: boolean;
  glazing?: Glazing;
  commercial: boolean;
  // Reserve a doorway along the local X axis, including around bay windows.
  portal?: number;
  floor?: number;
};

export type Tile = {
  bounds: T.Box2;
  lots: Lot[];
};

// One batch of wall faces per tile. Keep the local width, lintel height
// and exposure to the sky for weathering and indirect light in the shader.
class Surface {
  private points: number[] = [];
  private normals: number[] = [];
  private uv: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private panel: number[] = [];

  private vertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    color: T.Color,
  ) {
    this.points.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uv.push(u, v);
    this.colors.push(color.r, color.g, color.b);
  }

  wall(
    a: Point,
    b: Point,
    nx: number,
    nz: number,
    lot: Lot,
    offset: number,
    length: number,
    opposite: number,
  ) {
    const idx = this.points.length / 3;
    const color = new T.Color(lot.clay);
    for (const x of [0, length, length, 0]) this.panel.push(x, length, lot.top, opposite);
    const units = lot.tower ? 2.74 : 1.89;
    const u0 = offset / units + (lot.seed % 13);
    const u1 = u0 + length / units;
    const scale = lot.tower ? 3.3 : 1.82;
    const v = lot.top / scale;
    const { floor = 0, bottom = 0 } = lot.grade ?? {};
    this.vertex(a[0], bottom, a[1], nx, 0, nz, u0, (bottom - floor) / scale, color);
    this.vertex(b[0], bottom, b[1], nx, 0, nz, u1, (bottom - floor) / scale, color);
    this.vertex(b[0], floor + lot.top, b[1], nx, 0, nz, u1, v, color);
    this.vertex(a[0], floor + lot.top, a[1], nx, 0, nz, u0, v, color);
    this.indices.push(idx, idx + 1, idx + 2, idx, idx + 2, idx + 3);
  }

  roof({ path, top, grade }: Lot) {
    const idx = this.points.length / 3;
    const color = new T.Color(0x736d63);
    const outline = path.map(([x, z]) => new T.Vector2(x, z));
    for (const [x, z] of path) this.vertex(x, top + (grade?.floor ?? 0), z, 0, 1, 0, x, z, color);
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(outline, []))
      this.indices.push(idx + c, idx + b, idx + a);
  }

  add(parent: T.Group, mat: T.Material) {
    if (!this.indices.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    if (this.panel.length) geometry.setAttribute('panel', new T.Float32BufferAttribute(this.panel, 4));
    geometry.setIndex(this.indices);
    const mesh = new T.Mesh(geometry, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

function twiceArea(path: Point[]) {
  return path.reduce((v, [x, z], i) => {
    const [a, b] = path[(i + 1) % path.length];
    return v + x * b - z * a;
  }, 0);
}

// Keep smaller wharf warehouses in brick. Broad low terminals get
// curtain walls even when below the conventional tower threshold.
export function glazingFor(b: Building, region: string, area = twiceArea(b.path)): Glazing | undefined {
  const sqm = Math.abs(area) / 2;
  if (region === 'Logan Airport') return 'terminal';
  if (region === 'Seaport' && (b.height > 22 || (sqm > 440 && b.height > 11))) return 'harbor';
  if (region === 'Downtown' && (b.height > 25 || (sqm > 620 && b.height > 16))) return 'offices';
}

// Normalize polygon winding so the right-hand side of each edge faces
// the street in the viewer's X/Z coordinate system.
export function lotFor(b: Building, entry?: Entry, grade?: GroundFloor, region?: string): Lot {
  const path = b.path.slice();
  const area = twiceArea(path);
  if (area > 0) path.reverse();
  const draw = seeded(b.id);
  const seed = Math.floor(draw() * 90871);
  const top = Math.max(entry ? 4.6 : 2.6, b.height > 0 ? b.height : 12 + draw() * 5, grade?.minHeight ?? 0);
  const glazing = region && entry?.kind !== 'house' ? glazingFor(b, region, area) : undefined;
  const tower = top > 34 || !!glazing;
  const colors = glazing ? spandrels[glazing] : tower ? towers : (region && rowhouses[region]) || masonry;
  const trim = glazing ? metal : region === 'Beacon Hill' || region === 'Downtown' ? granite : stone;
  return {
    path,
    top,
    tower,
    glazing,
    entry,
    grade,
    clay: colors[seed % colors.length],
    stone: trim[(seed >> 2) % trim.length],
    seed,
  };
}

// The city's row houses share long party walls. Sample the adjacent lot's
// actual height so that panes only appear above the neighbouring roof.
function heightIndex(lots: Lot[]) {
  const bins = new Map<number, Lot[]>();
  const key = (x: number, z: number) => x * 65536 + z;
  for (const lot of lots) {
    const xs = lot.path.map((p) => Math.floor(p[0] / 9));
    const zs = lot.path.map((p) => Math.floor(p[1] / 9));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      for (let z = Math.min(...zs); z <= Math.max(...zs); z++) {
        const k = key(x, z);
        let bucket = bins.get(k);
        if (!bucket) bins.set(k, (bucket = []));
        bucket.push(lot);
      }
    }
  }
  return (x: number, z: number, floor = 0) => {
    const candidates = bins.get(key(Math.floor(x / 9), Math.floor(z / 9)));
    if (!candidates) return 0;
    let top = 0;
    for (const { path, top: height, grade } of candidates) {
      const h = height + (grade?.floor ?? 0) - floor;
      if (h <= top) continue;
      let inside = false;
      for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
        const [ax, az] = path[i],
          [bx, bz] = path[j];
        if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) inside = !inside;
      }
      if (inside) top = h;
    }
    return top;
  };
}

// Combine short consecutive survey segments for window spacing only. Keep
// every vertex for the structural walls and roof, including curved façades.
function faces(path: Point[]) {
  const points = path.slice();
  for (let i = 0; i < points.length && points.length > 3; ) {
    const [a, b] = points[(i + points.length - 1) % points.length];
    const [x, z] = points[i];
    const [c, d] = points[(i + 1) % points.length];
    const dx = c - a,
      dz = d - b;
    const len = Math.hypot(dx, dz);
    const offset = Math.abs((x - a) * dz - (z - b) * dx);
    if (offset < len * (len < 2 ? 0.058 : 0.022) && (x - a) * (x - c) + (z - b) * (z - d) < 0)
      points.splice(i, 1);
    else i++;
  }
  return points;
}

export function district(
  buildings: Building[],
  entries: Entry[],
  paint: Paint,
  survey?: (building: Building, entry?: Entry) => GroundFloor,
  region?: (p: Point) => string,
) {
  const portals = new Map(entries.map((e) => [e.buildingId, e]));
  const lots = buildings
    .filter((b) => b.path.length >= 3)
    .map((b) => {
      const entry = portals.get(b.id);
      return lotFor(b, entry, survey?.(b, entry), region?.(b.path[0]));
    });
  const height = heightIndex(lots);
  const tiles = new Map<string, Tile>();
  const side = 58;
  const point = new T.Vector2();
  for (const lot of lots) {
    // A building belongs to a single tile. Use its actual extents for
    // streaming so a wide parcel never vanishes at the midpoint.
    const cell = (k: number) => Math.floor(lot.path.reduce((s, p) => s + p[k], 0) / lot.path.length / side);
    const x = cell(0),
      z = cell(1);
    const key = x + ':' + z;
    let tile = tiles.get(key);
    if (!tile) tiles.set(key, (tile = { bounds: new T.Box2(), lots: [] }));
    for (const [u, v] of lot.path) tile.bounds.expandByPoint(point.set(u, v));
    tile.lots.push(lot);
  }
  const roofMat = new T.MeshStandardMaterial({ roughness: 0.88, vertexColors: true });
  const build = (tile: Tile) => shellFor(tile, height, paint, roofMat);
  return { tiles: Array.from(tiles.values()), build, roofMat };
}

function shellFor(tile: Tile, height: ReturnType<typeof heightIndex>, paint: Paint, roofMat: T.Material) {
  const brick = new Surface(),
    glass = new Surface(),
    roof = new Surface();
  const fronts: Front[] = [];
  for (const lot of tile.lots) {
    const { path, top, entry, stone, tower, seed } = lot;
    const floor = lot.grade?.floor;
    let offset = 0;
    for (let i = 0; i < path.length; i++) {
      const a = path[i],
        b = path[(i + 1) % path.length];
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const width = Math.hypot(dx, dz);
      if (width < 0.001) continue;
      const nx = -dz / width,
        nz = dx / width;
      const x = (a[0] + b[0]) * 0.5,
        z = (a[1] + b[1]) * 0.5;
      const opposite = Math.max(
        height(x + nx * 3, z + nz * 3, floor),
        0.75 * height(x + nx * 12, z + nz * 12, floor),
        0.5 * height(x + nx * 26, z + nz * 26, floor),
      );
      (tower ? glass : brick).wall(a, b, nx, nz, lot, offset, width, opposite);
      offset += width;
    }
    roof.roof(lot);
    const runs = faces(path);
    for (let i = 0; i < runs.length; i++) {
      const [ax, az] = runs[i],
        [bx, bz] = runs[(i + 1) % runs.length];
      const width = Math.hypot(bx - ax, bz - az);
      if (width < 0.68) continue;
      const nx = (az - bz) / width,
        nz = (bx - ax) / width;
      const x = (ax + bx) * 0.5,
        z = (az + bz) * 0.5;
      const base = height(x + nx * 0.52, z + nz * 0.52, floor);
      if (base >= top - 0.22) continue;
      let portal: number | undefined;
      if (entry) {
        const dx = entry.x - x,
          dz = entry.z - z;
        const along = dx * nz - dz * nx;
        if (Math.abs(dx * nx + dz * nz) < 1.26 && Math.abs(along) < width / 2 + 1.8) portal = along;
      }
      const commercial =
        (lot.grade?.shops ?? (Math.abs(z) < 24 || z > 68 || (Math.abs(nx) > 0.8 && z > -72))) &&
        entry?.kind !== 'house';
      fronts.push({
        x,
        z,
        width,
        yaw: Math.atan2(nx, nz),
        seed,
        base,
        top,
        stone,
        tower,
        glazing: lot.glazing,
        portal,
        commercial,
        floor,
      });
    }
  }
  const shell = new T.Group();
  brick.add(shell, paint.brick);
  glass.add(shell, paint.skyline);
  roof.add(shell, roofMat);
  return { shell, fronts };
}
