import { Facade } from './batch';
import { shops } from './materials';

const iron = 0x283738,
  cream = 0xf1e1bc,
  brass = 0xcd9f58,
  dark = 0x171c20;
const sides = [-1, 1];
const awnings = [0x176257, 0x9e3d34, 0x242f38, 0x334658, 0x996d40, 0x2c4943, 0x774137];

// Ground floor bays have a recessed transom and projecting shop shades.
export function shop(front: Facade, cx: number, w: number, id: number, stone: number) {
  const name = shops[id % shops.length];
  const canvas = awnings[id % awnings.length];
  const striped = id % 5 === 1;
  const door = cx - w * 0.32;
  const width = w - 0.44;
  front.box(iron, cx, 1.99, 0.055, width, 3.64, 0.14);
  front.box(iron, cx, 0.35, 0.151, width, 0.4, 0.094);
  front.box(iron, cx, 2.78, 0.169, width, 0.074, 0.094);
  front.box(brass, cx, 2.825, 0.19, width, 0.015, 0.066, 'brass');
  const panes = Math.max(3, Math.round(width / 1.7));
  for (let i = 0; i <= panes; i++) {
    if (i < panes) {
      const tint = [0xffe1c1, 0xd3cdc6, 0xdab691, 0xbbb3a9][(i + id) % 4];
      front.box(
        tint,
        cx + width * ((i + 0.5) / panes - 0.5),
        1.82,
        0.139,
        width / panes - 0.029,
        3.02,
        0.028,
        'store',
      );
    }
    front.box(iron, cx + width * (i / panes - 0.5), 1.81, 0.162, 0.074, 3.16, 0.09);
  }
  front.box(dark, door, 1.48, 0.2, 1.18, 2.64, 0.086);
  front.box(0xc3c5cb, door, 1.47, 0.251, 1.035, 2.49, 0.026, 'store');
  front.box(brass, door + 0.415, 1.43, 0.306, 0.032, 0.65, 0.051, 'brass');
  for (const side of sides) {
    const x = cx + side * (w / 2 - 0.19);
    front.box(stone, x, 2.0, 0.102, 0.38, 3.91, 0.225);
    front.box(stone, x, 0.42, 0.154, 0.435, 0.565, 0.28);
    front.box(stone, x, 3.78, 0.147, 0.446, 0.226, 0.301);
  }
  if (id % 4 === 2) {
    front.box(canvas, cx, 3.49, 0.18, width, 0.743, 0.21);
    front.sign(name, cream, cx, 3.5, 0.292, Math.min(width * 0.79, name.length * 0.302), 0.421);
    front.box(brass, cx, 3.137, 0.248, width, 0.037, 0.121, 'brass');
  } else {
    const depth = 1.15;
    const c = striped ? 16 : 1;
    for (let i = 0; i < c; i++) {
      const col = i % 2 ? 0xf6e7c5 : canvas;
      const x = cx + width * ((i + 0.5) / c - 0.5);
      front.box(col, x, 3.457, 0.682, width / c + 0.001, 0.05, 1.32, 'trim', 0, 0.52);
    }
    front.box(canvas, cx, 2.935, depth + 0.106, width, 0.403, 0.082);
    front.box(cream, cx, 2.764, depth + 0.15, width, 0.019, 0.023);
    front.sign(name, 0xffedcf, cx, 2.956, depth + 0.157, Math.min(width * 0.73, name.length * 0.175), 0.306);
  }
  if (id % 4 === 1) {
    const x = cx + w * 0.375;
    front.box(iron, x, 3.5, 0.91, 0.047, 0.055, 1.8);
    front.box(iron, x, 2.991, 1.5, 0.097, 0.805, 0.63);
    for (const side of sides) {
      front.box(brass, x + side * 0.047, 2.99, 1.5, 0.013, 0.743, 0.59, 'brass');
      front.box(iron, x + side * 0.054, 2.99, 1.5, 0.012, 0.697, 0.552);
      front.sign(name, cream, x + side * 0.073, 3.0, 1.5, 0.473, 0.115, (side * Math.PI) / 2);
    }
  }
}

const glassTones = [0xd3d7db, 0x99aab4, 0xeecba0, 0xafc3ca, 0xf6d495, 0xa6b3b5, 0xccd4d4];

export function apartment(
  front: Facade,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  sill: number,
  kind: number,
  trim: number,
  gridded = false,
) {
  // The dark reveal behind each sash adds contact shading in indirect light.
  front.box(dark, x, y, z + 0.015, w + 0.186, h + 0.18, 0.065);
  front.box(trim, x, y, z + 0.066, w + 0.101, h + 0.115, 0.084);
  front.box(glassTones[kind % glassTones.length], x, y, z + 0.117, w, h, 0.032, 'window');
  front.box(trim, x, y + h * 0.051, z + 0.147, w + 0.08, 0.062, 0.045);
  if (gridded || w > 1.64) front.box(trim, x, y, z + 0.153, 0.049, h, 0.046);
  if (w > 2.3) for (const side of sides) front.box(trim, x + w * 0.298 * side, y, z + 0.15, 0.036, h, 0.049);
  front.box(sill, x, y - h * 0.5 - 0.102, z + 0.093, w + 0.342, 0.124, 0.26);
  front.box(sill, x, y + h * 0.5 + 0.127, z + 0.069, w + 0.356, 0.166, 0.205);
}

// Chamfered masonry bays, topped with a cornice. Alternating bay depths break
// up the roofline at shallow viewing angles along Newbury.
function bay(
  f: Facade,
  x: number,
  w: number,
  base: number,
  levels: number,
  height: number,
  sill: number,
  id: number,
) {
  const total = levels * height;
  const shell = id % 3 === 0 ? 0x467367 : sill;
  const trim = id % 2 === 0 ? iron : cream;
  const wing = w * 0.19,
    middle = w - 2 * wing;
  f.box(shell, x, base + total / 2, 0.415, middle, total, 0.85);
  for (const s of sides) {
    f.box(
      shell,
      x + s * (middle * 0.5 + wing * 0.4),
      base + total / 2,
      0.35,
      wing * 1.26,
      total,
      0.45,
      'trim',
      s * 0.76,
    );
  }
  for (let floor = 0; floor < levels; floor++) {
    const y = base + height * (floor + 0.5);
    apartment(f, x, y, 0.844, middle - 0.33, 2.2, shell, id + floor, trim, true);
    for (const s of sides) {
      const u = x + s * (middle * 0.5 + wing * 0.65);
      f.box(trim, u, y, 0.528, wing * 1.02, 2.29, 0.115, 'trim', s * 0.76);
      f.box(0xabbac0, u + 0.047 * s, y, 0.574, wing * 0.918, 2.17, 0.032, 'window', s * 0.76);
      f.box(trim, u + 0.071 * s, y, 0.603, wing * 1.03, 0.053, 0.045, 'trim', s * 0.76);
    }
    f.box(shell, x, y - height / 2 + 0.06, 0.469, middle + 0.18, 0.139, 0.956);
  }
  f.box(shell, x, base + total + 0.061, 0.445, middle + 0.296, 0.212, 1.0);
  f.box(iron, x, base + total + 0.18, 0.463, middle + 0.35, 0.082, 1.055);
}

export function rowHouse(
  f: Facade,
  w: number,
  levels: number,
  storey: number,
  id: number,
  stone: number,
  near: boolean,
  shopIndex = id,
) {
  const top = 4 + levels * storey;
  const trim = id % 3 ? iron : 0xe5d9bf;
  if (w > 11) {
    shop(f, -w * 0.25, w * 0.5, shopIndex, stone);
    shop(f, w * 0.25, w * 0.5, shopIndex + 1, stone);
  } else shop(f, 0, w, id, stone);
  f.box(stone, 0, 3.976, 0.082, w, 0.236, 0.356);
  f.box(iron, 0, 4.14, 0.066, w, 0.063, 0.275);
  const n = Math.round(w / 2.9);
  const middle = id % 3 !== 1 && near && n % 2 === 1;
  for (let col = 0; col < n; col++) {
    const x = w * ((col + 0.5) / n - 0.5);
    if (middle && col === (n - 1) * 0.5) {
      bay(f, x, (w / n) * 1.21, 4.18, levels, storey - 0.07, stone, id);
      continue;
    }
    for (let floor = 0; floor < levels; floor++) {
      const y = 4 + storey * (floor + 0.5);
      const width = Math.min(1.67, (w / n) * 0.57);
      const height = floor === 0 ? 2.22 : 2.04;
      apartment(f, x, y, 0, width, height, stone, 7 * id + col + floor, trim, near && id % 2 === 0);
      if (near && floor === 0 && id % 2 === 0) {
        f.box(stone, x, y + height * 0.5 + 0.25, 0.095, 0.214, 0.38, 0.272);
        for (const s of sides)
          f.box(stone, x + s * (width * 0.5 + 0.116), y, 0.06, 0.106, height + 0.13, 0.146);
      }
    }
  }
  f.box(stone, 0, top - 0.21, 0.116, w, 0.164, 0.34);
  f.box(iron, 0, top + 0.07, 0.149, w, 0.237, 0.509);
  f.box(stone, 0, top + 0.238, 0.193, w, 0.127, 0.608);
  if (near) {
    const brackets = Math.max(6, Math.round(w / 0.56));
    for (let i = 0; i < brackets; i++) {
      f.box(iron, w * ((i + 0.5) / brackets - 0.5), top - 0.193, 0.272, 0.184, 0.352, 0.176);
    }
  }
}
