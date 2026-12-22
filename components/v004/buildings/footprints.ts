import * as T from 'three';
import type { Building, Entry } from '../../../lib/v004/site';
import type { Point } from '../../../lib/navigation';
import { seeded } from '../../v001/furniture/materials';
import type { Paint } from '../../v003/buildings/materials';

const masonry = [0x984934, 0xb97861, 0x884133, 0xad6949, 0xac765d, 0x975640, 0x744537, 0xb6866a, 0x8d4938];
const towers = [0xc8bdb1, 0xaaa39a, 0xa3b2b9, 0x9c9392];
const stone = [0xd8c7b0, 0xd5c9ba, 0xb39e89, 0xb08a6b, 0x9d8671, 0xd2bd9f];

type Lot = {
  path: Point[];
  top: number;
  entry?: Entry;
  tower: boolean;
  brick: number;
  stone: number;
  seed: number;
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
  commercial: boolean;
  // Reserve a doorway along the local X axis, including around bay windows.
  portal?: number;
};

export type Tile = {
  x: number;
  z: number;
  radius: number;
  fronts: Front[];
};

// One indexed masonry draw across the district. UVs use true edge lengths,
// including the angled bay windows, and wrap at the scan's original scale.
class Surface {
  private points: number[] = [];
  private normals: number[] = [];
  private uv: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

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

  wall(a: Point, b: Point, nx: number, nz: number, lot: Lot, offset: number, length: number) {
    const idx = this.points.length / 3;
    const color = new T.Color(lot.brick);
    const units = lot.tower ? 2.74 : 1.89;
    const u0 = offset / units;
    const u1 = (offset + length) / units;
    const v = lot.top / (lot.tower ? 3.3 : 1.82);
    this.vertex(a[0], 0, a[1], nx, 0, nz, u0, 0, color);
    this.vertex(b[0], 0, b[1], nx, 0, nz, u1, 0, color);
    this.vertex(b[0], lot.top, b[1], nx, 0, nz, u1, v, color);
    this.vertex(a[0], lot.top, a[1], nx, 0, nz, u0, v, color);
    this.indices.push(idx, idx + 1, idx + 2, idx, idx + 2, idx + 3);
  }

  roof({ path, top }: Lot) {
    const idx = this.points.length / 3;
    const color = new T.Color(0x736d63);
    const outline = path.map(([x, z]) => new T.Vector2(x, z));
    for (const [x, z] of path) this.vertex(x, top, z, 0, 1, 0, x, z, color);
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
    geometry.setIndex(this.indices);
    const mesh = new T.Mesh(geometry, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

// Normalize polygon winding so the right-hand side of each edge faces
// the street in the viewer's X/Z coordinate system.
function lotFor(b: Building, entry?: Entry): Lot {
  const path = b.path.slice();
  const area = path.reduce((v, [x, z], i) => {
    const [a, b] = path[(i + 1) % path.length];
    return v + x * b - z * a;
  }, 0);
  if (area > 0) path.reverse();
  const draw = seeded(b.id);
  const seed = Math.floor(draw() * 90871);
  const top = Math.max(entry ? 4.6 : 2.6, b.height > 0 ? b.height : 12 + draw() * 5);
  const tower = top > 36 && !entry;
  const colors = tower ? towers : masonry;
  return {
    path,
    top,
    tower,
    entry,
    brick: colors[seed % colors.length],
    stone: stone[(seed >> 2) % stone.length],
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
  return (x: number, z: number) => {
    const candidates = bins.get(key(Math.floor(x / 9), Math.floor(z / 9)));
    if (!candidates) return 0;
    let top = 0;
    for (const { path, top: h } of candidates) {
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

export function district(buildings: Building[], entries: Entry[], paint: Paint) {
  const portals = new Map(entries.map((e) => [e.buildingId, e]));
  const lots = buildings.filter((b) => b.path.length >= 3).map((b) => lotFor(b, portals.get(b.id)));
  const height = heightIndex(lots);
  const brick = new Surface(),
    glass = new Surface(),
    roof = new Surface();
  const tiles = new Map<string, Tile>();
  const tileSize = 67;
  for (const lot of lots) {
    const { path, top, entry, stone, tower, seed } = lot;
    let offset = 0;
    for (let i = 0; i < path.length; i++) {
      const a = path[i],
        b = path[(i + 1) % path.length];
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const width = Math.hypot(dx, dz);
      if (width < 0.001) continue;
      (tower ? glass : brick).wall(a, b, -dz / width, dx / width, lot, offset, width);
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
      const base = height(x + nx * 0.52, z + nz * 0.52);
      if (base >= top - 0.22) continue;
      const u = tileSize * (Math.floor(x / tileSize) + 0.5),
        v = tileSize * (Math.floor(z / tileSize) + 0.5);
      const key = u + ':' + v;
      let tile = tiles.get(key);
      if (!tile) tiles.set(key, (tile = { x: u, z: v, radius: 0, fronts: [] }));
      tile.radius = Math.max(tile.radius, Math.hypot(ax - u, az - v), Math.hypot(bx - u, bz - v));
      let portal: number | undefined;
      if (entry) {
        const dx = entry.x - x,
          dz = entry.z - z;
        const along = dx * nz - dz * nx;
        if (Math.abs(dx * nx + dz * nz) < 1.26 && Math.abs(along) < width / 2 + 1.8) portal = along;
      }
      const commercial =
        (Math.abs(z) < 24 || z > 68 || (Math.abs(nx) > 0.8 && z > -72)) && entry?.kind !== 'house';
      tile.fronts.push({
        x,
        z,
        width,
        yaw: Math.atan2(nx, nz),
        seed,
        base,
        top,
        stone,
        tower,
        portal,
        commercial,
      });
    }
  }
  const shell = new T.Group();
  const roofMat = new T.MeshStandardMaterial({ roughness: 0.88, vertexColors: true });
  brick.add(shell, paint.brick);
  glass.add(shell, paint.skyline);
  roof.add(shell, roofMat);
  return { tiles: Array.from(tiles.values()), shell, roofMat };
}
