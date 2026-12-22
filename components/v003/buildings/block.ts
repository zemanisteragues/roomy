import * as T from 'three';
import { crossX, crossZ, setback } from '../../../lib/v003/district';
import { seeded } from '../../v001/furniture/materials';
import { Batch, Facade } from '../../v002/buildings/batch';
import { apartment, rowHouse } from '../../v002/buildings/street';
import { setShopBounds, type Paint } from './materials';

const masonry = [
  0x9b553e, 0x964e43, 0xb8886f, 0xb88266, 0x744c3b, 0x744439, 0xbe8f74, 0x944c35, 0x815340, 0xa9785c,
];
const trim = [0x9d7765, 0xd1b79c, 0xc6b9a1, 0xa89b88, 0xd8cec0, 0x9d7a5d];
const iron = 0x252c2c,
  stone = 0xb9afa0;
const sides = [-1, 1];

export function finish(batch: Batch, paint: Paint) {
  const part = batch.finish(paint);
  for (const mesh of part.children)
    if (mesh instanceof T.InstancedMesh && mesh.name === 'store') setShopBounds(mesh);
  return part;
}

export function release(group: T.Group) {
  const geometries = new Set<T.BufferGeometry>();
  group.traverse((o) => {
    if (o instanceof T.InstancedMesh) o.dispose();
    if (o instanceof T.Mesh) geometries.add(o.geometry);
  });
  for (const geo of geometries) geo.dispose();
}

// Irregular roofline with patinated copper mansards, dormers, air handlers
// and paired chimney pots. The profile depends only on the parcel seed.
function roof(f: Facade, w: number, d: number, h: number, id: number) {
  const slate = id % 2 ? 0x415752 : 0x3f403c;
  f.box(0x665e54, 0, h, -d / 2, w, 0.075, d);
  f.box(slate, 0, h + 0.09, -d + 0.18, w, 0.29, 0.26);
  for (const side of sides) f.box(slate, (w / 2 - 0.118) * side, h + 0.1, -d / 2, 0.23, 0.27, d);
  if (id % 3 === 0) {
    f.box(slate, 0, h + 0.916, -d / 2, w - 0.17, 1.8, d - 1.78);
    f.box(slate, 0, h + 1, -0.429, w - 0.071, 0.1, 1.935, 'trim', 0, 1.1);
    f.box(iron, 0, h + 1.91, -0.85, w, 0.11, 0.216);
    for (const side of sides) {
      const x = w * side * 0.256;
      f.box(slate, x, h + 1, -0.486, 1.37, 1.42, 0.95);
      f.box(stone, x, h + 1, 0, 1.23, 1.36, 0.063);
      f.box(0xafb6b1, x, h + 1, 0.04, 1.068, 1.173, 0.038, 'window');
      f.box(iron, x, h + 1, 0.073, 0.055, 1.2, 0.08);
      f.box(iron, x, h + 1.77, -0.54, 1.55, 0.15, 1.196);
    }
  } else if (id % 2) {
    f.box(0x83807a, 0, h + 0.634, -d * 0.68, 2.8, 1.24, 2.38);
    f.box(0xbcb7ae, 0, h + 1.276, -d * 0.68, 2.93, 0.12, 2.5);
    for (let i = 0; i < 7; i++)
      f.box(0x46484a, 0, h + 0.26 + i * 0.113, -d * 0.68 + 1.196, 2.2, 0.063, 0.025);
  }
  if (id % 4) {
    const x = w * 0.385,
      z = -d * 0.4;
    f.box(0x885847, x, h + 1.128, z, 0.86, 2.24, 0.73);
    f.box(0xbcb0a4, x, h + 2.25, z, 1.02, 0.15, 0.89);
    for (const side of sides) f.box(iron, x + side * 0.209, h + 2.46, z, 0.22, 0.3, 0.22);
  }
}

function escapes(f: Facade, width: number, levels: number, pitch: number) {
  const center = -width * 0.24,
    w = width * 0.44;
  for (let i = 0; i < levels; i++) {
    const floor = 4.48 + i * pitch;
    f.box(iron, center, floor, 0.629, w, 0.091, 1.236);
    for (const height of [0.1, 0.85]) f.box(iron, center, floor + height, 1.21, w, 0.042, 0.039);
    for (const side of sides) {
      f.box(iron, center + (side * w) / 2, floor + 0.85, 0.618, 0.035, 0.04, 1.21);
      f.box(iron, center + (side * w) / 2, floor - 0.4, 0.59, 0.042, 0.043, 1.33, 'trim', 0, -0.57);
    }
    const n = Math.round(w / 0.19);
    for (let j = 0; j <= n; j++)
      f.box(iron, center + (j / n - 0.5) * w, floor + 0.432, 1.209, 0.019, 0.863, 0.019);
    if (i === levels - 1) continue;
    const angle = Math.atan2(pitch, w * 0.72);
    for (const side of sides)
      f.box(
        iron,
        center,
        floor + pitch / 2,
        0.62 + side * 0.3,
        Math.hypot(pitch, w * 0.72),
        0.092,
        0.055,
        'trim',
        0,
        0,
        angle,
      );
    for (let j = 0; j < 14; j++)
      f.box(iron, center + (j / 14 - 0.5) * w * 0.72, floor + (j / 14) * pitch, 0.62, 0.198, 0.034, 0.6);
  }
}

// A residential row interrupts the run of shops with rusticated stone
// bases, recessed paired doors, brass kick plates and a glazed fanlight.
function brownstone(f: Facade, w: number, levels: number, pitch: number, id: number) {
  const lime = trim[id % trim.length],
    top = 4 + levels * pitch;
  const paint = [0x212522, 0x4f2722, 0x163834][id % 3];
  for (let course = 0; course < 10; course++)
    f.box(lime, 0, 0.328 + course * 0.383, 0.049, w - 0.013, 0.368, 0.103);
  f.box(iron, 0, 1.69, 0.132, 2.1, 3.24, 0.081);
  f.box(0xd6bd90, 0, 2.971, 0.178, 1.82, 0.455, 0.028, 'window');
  for (const side of sides) {
    const x = side * 0.46;
    f.box(paint, x, 1.4, 0.163, 0.91, 2.51, 0.062);
    f.box(0x96978c, x, 1.836, 0.207, 0.642, 1.34, 0.027, 'window');
    f.box(iron, x, 0.677, 0.202, 0.665, 0.661, 0.037);
    f.box(paint, x, 0.675, 0.223, 0.605, 0.604, 0.036);
    f.box(0xbc9c62, x, 0.215, 0.204, 0.875, 0.141, 0.033, 'brass');
    f.box(0xcfab6f, side * 0.119, 1.26, 0.256, 0.034, 0.344, 0.065, 'brass');
    f.box(lime, side * 1.134, 1.794, 0.187, 0.27, 3.282, 0.192);
    f.box(iron, side * 1.507, 2.307, 0.164, 0.179, 0.457, 0.187);
    f.box(0xffdbac, side * 1.507, 2.307, 0.195, 0.126, 0.365, 0.137, 'light');
    const wx = side * w * 0.31;
    apartment(f, wx, 1.958, 0.115, w * 0.236, 2.143, stone, id + side, iron, true);
    for (let col = -4; col <= 4; col++) f.box(iron, wx + col * w * 0.025, 1.312, 0.328, 0.024, 0.93, 0.024);
    f.box(iron, wx, 1.775, 0.328, w * 0.236, 0.039, 0.056);
  }
  f.box(lime, 0, 3.434, 0.232, 2.76, 0.199, 0.33);
  f.box(iron, 0, 3.537, 0.236, 2.978, 0.063, 0.368);
  f.box(lime, 0, 4, 0.091, w, 0.218, 0.364);
  const bays = Math.round(w / 2.89);
  for (let i = 0; i < levels; i++)
    for (let j = 0; j < bays; j++) {
      const x = w * ((j + 0.5) / bays - 0.5),
        y = 4 + (i + 0.5) * pitch;
      apartment(f, x, y, 0, (w / bays) * 0.57, 2.13, lime, id + i * 5 + j, paint, i === 0);
      f.box(lime, x, y + 1.32, 0.14, 0.26, 0.347, 0.169);
    }
  f.box(lime, 0, top - 0.126, 0.152, w, 0.38, 0.424);
  f.box(iron, 0, top + 0.103, 0.218, w, 0.087, 0.547);
}

function frontage(f: Facade, w: number, levels: number, pitch: number, id: number, detail: boolean) {
  if (!detail) {
    // Distant lots retain the same sill courses and roof profile.
    f.box(iron, 0, 2, 0.1, w - 0.5, 3.7, 0.24);
    const awning = [0x305748, 0x7e4238, 0x2c353a, 0x3f4449, 0x74583e, 0x364642, 0x764734][id % 7];
    f.box(awning, 0, 3.203, 0.487, w - 0.4, 0.43, 1.04);
    const n = Math.round(w / 2.9);
    f.box(trim[id % trim.length], 0, 4, 0.134, w, 0.21, 0.35);
    for (let i = 0; i < levels; i++)
      for (let col = 0; col < n; col++) {
        const x = w * ((col + 0.5) / n - 0.5),
          y = 4 + (i + 0.5) * pitch,
          wd = (w / n) * 0.57;
        f.box(0xa7b3ba, x, y, 0.086, wd, 2.03, 0.064, 'window');
        f.box(trim[id % trim.length], x, y - 1.085, 0.098, wd + 0.28, 0.143, 0.25);
        f.box(iron, x, y, 0.132, wd, 0.086, 0.065);
      }
    f.box(iron, 0, 4 + pitch * levels, 0.153, w, 0.28, 0.354);
    return;
  }
  const stair = id % 6 === 0;
  if (w < 12 && id % 5 === 0) brownstone(f, w, levels, pitch, id);
  else rowHouse(f, w, levels, pitch, id, trim[id % trim.length], !stair);
  if (stair) escapes(f, w, levels, pitch);
  const x = w / 2 - 0.149,
    top = 4 + levels * pitch;
  f.box(iron, x, top / 2, 0.22, 0.074, top, 0.077);
  for (let j = 0; j < levels; j++) f.box(0x665f52, x, 3.93 + j * pitch, 0.22, 0.115, 0.058, 0.139);
}

// The tower is inside the perimeter of the block, leaving through streets
// open. A high crowned tower marks a block southwest of 28 Exeter.
function tower(batch: Batch, a: number, b: number, x: number, z: number, random: () => number) {
  const f = new Facade(batch, x, z, 0);
  const landmark = a === -1 && b === 0;
  const glass = a === 0 && b === 0;
  const height = landmark ? 105 : glass ? 89 : 14 + random() ** 2 * 61;
  const w = landmark ? 30 : 19 + random() * 13;
  const d = landmark ? 22 : 16 + random() * 4.5;
  const tint = glass ? 0x99b6c8 : landmark ? 0xc5c8c2 : random() < 0.5 ? 0xadb6b7 : 0xbca998;
  f.wall(tint, 0, height * 0.5, 0, w, height, d, 'skyline');
  f.box(0x818784, 0, height, 0, w + 0.3, 0.35, d + 0.3);
  f.box(0x8f8f84, 0, height + 1.87, 0, w * 0.53, 3.51, d * 0.5);
  if (height < 27) return;
  for (const side of sides) {
    const interval = landmark ? 2 : 5;
    for (let dy = 1; dy < height; dy += interval * 3.3) {
      f.box(tint, 0, dy, side * (d * 0.5 + 0.14), w + 0.23, 0.395, 0.33);
      f.box(tint, side * (w * 0.5 + 0.14), dy, 0, 0.33, 0.395, d + 0.23);
    }
    const cols = landmark ? 8 : 4;
    for (let i = 0; i <= cols; i++) {
      f.box(tint, w * (i / cols - 0.5), height / 2, d * 0.5 * side, 0.37, height, 0.69);
      f.box(tint, w * 0.5 * side, height / 2, d * (i / cols - 0.5), 0.69, height, 0.37);
    }
  }
  if (landmark) {
    f.box(0xdbdacf, 0, height - 1, 0, w + 0.41, 4.018, d + 0.41);
    f.box(0xb2aca6, 0, height + 3.17, 0, 12.2, 4.34, 13.1);
    f.box(0xe1e0d8, 0, height + 14.5, 0, 0.33, 21, 0.33);
    f.box(0xfe8471, 0, height + 25.2, 0, 0.41, 0.41, 0.41, 'light');
  }
}

export function buildBlock(a: number, b: number, detail: boolean, paint: Paint) {
  // The wall is slightly behind the collision plane to accommodate trim.
  const inset = setback + 0.16;
  const x0 = crossX(a) + inset,
    x1 = crossX(a + 1) - inset;
  const z0 = crossZ(b) + inset,
    z1 = crossZ(b + 1) - inset;
  const body = new Batch();
  const structure = seeded('Back Bay ' + a + ':' + b);
  const sections = [new Batch(), new Batch(), new Batch(), new Batch()];
  const [north, south, west, east] = sections;
  const alongX = (side: number, x: number) =>
    new Facade(side === 0 ? north : south, x, side === 0 ? z0 : z1, side === 0 ? Math.PI : 0);
  const alongZ = (side: number, z: number) =>
    new Facade(side === 0 ? west : east, side === 0 ? x0 : x1, z, side === 0 ? -Math.PI / 2 : Math.PI / 2);
  const corner = 13.8;
  const rental = a === 0 && b === 0;
  const base = new Facade(body, 0, 0, 0);
  const count = (len: number) => Math.max(1, Math.round(len / 10));
  const house = (x: number, z: number, w: number, d: number, f: Facade, vertical: boolean, g?: Facade) => {
    const id = Math.floor(structure() * 7891);
    const levels = g ? 4 : 2 + Math.floor(structure() * 3);
    const pitch = 3.18 + structure() * 0.44;
    const height = 4 + levels * pitch;
    base.wall(masonry[id % masonry.length], x, height / 2, z, w, height, d);
    frontage(f, vertical ? d : w, levels, pitch, id, detail);
    if (g) frontage(g, d, levels, pitch, id + 7, detail);
    if (detail) roof(f, vertical ? d : w, vertical ? w : d, height, id);
  };

  for (let s = 0; s <= 1; s++) {
    const northSouth = s === 0 ? z0 : z1,
      westEast = s === 0 ? x0 : x1;
    const sign = s === 0 ? 1 : -1;
    for (let t = 0; t <= 1; t++) {
      if (rental && s === 0 && t === 0) continue;
      const x = westEast + (sign * corner) / 2,
        z = t === 0 ? z0 + corner / 2 : z1 - corner / 2;
      house(x, z, corner, corner, alongX(t, x), false, alongZ(s, z));
    }
    const startX = rental && s === 0 ? 49 : x0 + corner,
      startZ = rental && s === 0 ? 45 : z0 + corner;
    const spanX = x1 - corner - startX,
      spanZ = z1 - corner - startZ;
    const w = spanX / count(spanX),
      d = spanZ / count(spanZ);
    for (let i = 0; i < count(spanX); i++) {
      const x = startX + w * (i + 0.5),
        depth = 10.35 + structure() * 2.92;
      house(x, northSouth + (sign * depth) / 2, w, depth, alongX(s, x), false);
    }
    for (let i = 0; i < count(spanZ); i++) {
      const z = startZ + d * (i + 0.5),
        depth = 10.87 + structure() * 2.5;
      house(westEast + (sign * depth) / 2, z, depth, d, alongZ(s, z), true);
    }
  }
  tower(body, a, b, (x0 + x1) / 2, (z0 + z1) / 2, structure);
  const group = finish(body, paint);
  const faces = sections.map((s) => finish(s, paint));
  group.add(...faces);
  return { group, faces, x0, z0, x1, z1 };
}
