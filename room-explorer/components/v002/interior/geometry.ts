import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Finish } from './finishes';

type Vec = [number, number, number];
export const sides = [-1, 1] as const;
const charcoal = 0x272421,
  trim = 0xc79f64,
  black = 0x1d1c1b,
  white = 0xffffff;

// Batch fixed parts by finish, reserving separate geometry only for the
// moving doors and cab. Local +Z is the street-facing side of the building.
export class FitOut {
  private parts = new Map<Finish, T.BufferGeometry[]>();
  add(g: T.BufferGeometry, material: Finish, color: number, position: Vec, yaw = 0, pitch = 0) {
    g.rotateX(pitch)
      .rotateY(yaw)
      .translate(...position);
    const { normal } = g.attributes;
    const tint = new T.Color(color);
    const rgb = new Float32Array(3 * normal.count);
    for (let i = 0; i < normal.count; i++) {
      const brightness = 1 - 0.16 * Math.abs(normal.getX(i)) + 0.08 * normal.getY(i);
      rgb[i * 3] = tint.r * brightness;
      rgb[i * 3 + 1] = tint.g * brightness;
      rgb[i * 3 + 2] = tint.b * brightness;
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material)!.push(g);
  }
  box(color: number, pos: Vec, size: Vec, finish: Finish = 'paint') {
    this.add(new T.BoxGeometry(...size), finish, color, pos);
  }
  face(finish: Finish, pos: Vec, w: number, h: number, yaw = 0, pitch = 0, color = white) {
    this.add(new T.PlaneGeometry(w, h), finish, color, pos, yaw, pitch);
  }
  tube(color: number, pos: Vec, r: number, h: number, finish: Finish = 'paint') {
    this.add(new T.CylinderGeometry(r, r, h, 16), finish, color, pos);
  }
  disc(color: number, pos: Vec, r: number, yaw = 0) {
    this.add(new T.CircleGeometry(r, 24), 'paint', color, pos, yaw);
  }
  finish() {
    return Array.from(this.parts, ([kind, parts]) => ({ kind, geometry: mergeGeometries(parts) }));
  }

  downlight(x: number, y: number, z: number) {
    this.tube(charcoal, [x, y - 0.016, z], 0.091, 0.033);
    this.tube(trim, [x, y - 0.031, z], 0.082, 0.012);
    this.tube(0xfff5cd, [x, y - 0.039, z], 0.065, 0.009);
    this.face('halo', [x, y - 0.05, z], 0.83, 0.83, 0, Math.PI / 2);
  }

  sconce(x: number, z: number, side: number) {
    this.box(black, [x - side * 0.031, 1.85, z], [0.06, 0.79, 0.14]);
    this.box(trim, [x - side * 0.066, 1.85, z], [0.025, 0.76, 0.111]);
    this.tube(0xffedcd, [x - side * 0.12, 1.85, z], 0.054, 0.65);
    for (const s of sides) this.tube(trim, [x - side * 0.12, 1.85 + s * 0.33, z], 0.061, 0.066);
    this.face('halo', [x - side * 0.081, 1.85, z], 1.05, 2.65, (-side * Math.PI) / 2);
  }

  // Seen on the approach from both the lobby and the seventh floor.
  landing(halfWidth: number, ceiling: number) {
    const w = halfWidth - 1.1;
    const base = halfWidth - 1.25;
    for (const s of sides) {
      this.box(0xc0ad90, [s * (1.1 + w * 0.5), ceiling * 0.5, -10], [w, ceiling, 0.106], 'stone');
      // Step the jambs in from the stone. Each vertical ends at its own
      // lintel so the brass grain doesn't compete at the corners.
      this.box(black, [s * 1.17, 1.27, -9.929], [0.16, 2.54, 0.07]);
      this.box(white, [s * 1.15, 1.265, -9.885], [0.14, 2.53, 0.036], 'brass');
      this.box(charcoal, [s * (1.25 + base * 0.5), 0.07, -9.919], [base, 0.14, 0.054]);
      this.box(trim, [s * (1.25 + base * 0.5), 0.138, -9.89], [base, 0.012, 0.016]);
    }
    this.box(0xc8b699, [0, 2.55 + (ceiling - 2.55) / 2, -10], [2.2, ceiling - 2.55, 0.106], 'stone');
    this.box(black, [0, 2.62, -9.929], [2.5, 0.16, 0.07]);
    this.box(white, [0, 2.59, -9.885], [2.44, 0.12, 0.036], 'brass');
    this.box(charcoal, [0, 2.864, -9.916], [0.62, 0.249, 0.084]);
    this.box(white, [0, 2.864, -9.861], [0.586, 0.222, 0.026], 'brass');
    this.box(black, [0, 2.864, -9.841], [0.55, 0.194, 0.022]);
    this.box(0xfff9ec, [0, 0.009, -10], [2.2, 0.018, 0.22], 'brass');
    for (const d of [-0.032, 0.035]) this.box(charcoal, [0, 0.019, -10 + d], [2.2, 0.002, 0.011]);
    this.box(white, [1.395, 1.28, -9.915], [0.175, 0.39, 0.072], 'brass');
    this.box(black, [1.395, 1.28, -9.87], [0.151, 0.37, 0.024]);
    this.disc(trim, [1.395, 1.23, -9.854], 0.052);
    this.disc(0xfde2aa, [1.395, 1.23, -9.85], 0.041);
    this.disc(0x6b5746, [1.395, 1.23, -9.847], 0.034);
  }
}

export function lobby() {
  const p = new FitOut();
  p.landing(5, 3.45);
  p.face('tile', [0, 0.003, -5], 10, 10, 0, -Math.PI / 2);
  p.face('stone', [0, 3.45, -5], 10, 10, 0, Math.PI / 2, 0xcbbca9);
  p.box(0x2e2921, [0, 3.21, -0.07], [10, 0.42, 0.14]);
  for (const s of sides) {
    p.box(0xa68f73, [s * 3.2, 1.5, -0.065], [3.6, 3, 0.13], 'stone');
    p.box(charcoal, [s * 1.45, 1.5, -0.102], [0.14, 3, 0.17]);
    p.box(trim, [s * 1.438, 1.5, -0.005], [0.032, 3, 0.022]);
    p.box(trim, [s * 1.438, 1.5, -0.192], [0.032, 3, 0.018]);
    p.box(charcoal, [s * 3.2, 0.077, -0.15], [3.55, 0.154, 0.071]);

    // Split stone panels, American walnut pilasters, art and shaded lamps.
    p.box(black, [s * 5.03, 1.725, -5], [0.08, 3.45, 9.98]);
    for (let i = 0; i < 7; i++) {
      const z = -5 + (i - 3) * 1.42;
      p.box(white, [s * 4.942, 1.72, z], [0.117, 3.44, 1.409], i % 2 === 0 ? 'stone' : 'wood');
      if (i % 2 === 0) p.sconce(s * 4.88, z, s);
      else {
        p.box(black, [s * 4.836, 1.88, z], [0.1, 1.5, 1.086]);
        p.box(trim, [s * 4.78, 1.88, z], [0.025, 1.46, 1.046]);
        p.face('print', [s * 4.765, 1.88, z], 1.012, 1.426, (-s * Math.PI) / 2);
      }
    }
    p.box(black, [s * 4.84, 0.095, -5], [0.112, 0.19, 9.84]);
    p.box(trim, [s * 4.79, 0.183, -5], [0.044, 0.012, 9.84]);
    p.box(0xede5da, [s * 4.528, 3.315, -5], [0.82, 0.27, 9.98], 'wood');
    p.box(0xffedc0, [s * 4.111, 3.37, -5], [0.018, 0.068, 9.95]);
    p.box(trim, [s * 4.099, 3.224, -5], [0.039, 0.042, 9.95]);

    // A fluted panel either side of the elevator bank.
    p.box(0x2d221c, [s * 3.155, 1.698, -9.928], [3.04, 3.396, 0.066]);
    for (let i = 0; i < 38; i++) {
      const x = s * (1.693 + i * 0.079);
      p.box(i % 3 === 0 ? 0xe7d0ba : 0xfbf0e1, [x, 1.73, -9.849], [0.056, 3.1, 0.12], 'wood');
    }
    p.box(trim, [s * 3.15, 0.17, -9.817], [3.079, 0.023, 0.081]);
    p.box(0xffeab0, [s * 3.15, 3.276, -9.794], [3.079, 0.035, 0.042]);

    p.box(charcoal, [s * 1.67, 3.414, -5], [0.068, 0.072, 9.72]);
    p.box(0xfff0ca, [s * 1.67, 3.374, -5], [0.036, 0.012, 9.6]);
    for (const z of [-1.6, -4.8, -8.4]) {
      p.downlight(s * 1.21, 3.45, z);
      p.downlight(s * 3.7, 3.45, z);
    }
  }
  // Three suspended brass rings with opal diffusers.
  for (let i = 0; i < 3; i++) {
    const y = 2.58 + 0.18 * i,
      r = 0.455 + 0.212 * i;
    for (let j = 0; j < 3; j++) {
      const a = (j * 2 * Math.PI) / 3 + i * 0.57;
      p.tube(charcoal, [r * Math.sin(a), y + (3.45 - y) / 2, -4.4 + r * Math.cos(a)], 0.004, 3.45 - y);
    }
    p.add(new T.TorusGeometry(r, 0.029, 8, 52), 'brass', white, [0, y, -4.4], 0, Math.PI / 2);
    p.add(new T.TorusGeometry(r, 0.015, 8, 52), 'paint', 0xffedcc, [0, y - 0.029, -4.4], 0, Math.PI / 2);
  }
  p.face('halo', [0, 2.47, -4.4], 2.55, 2.55, 0, Math.PI / 2, 0x776e64);
  return p.finish();
}

export function hall() {
  const p = new FitOut();
  const end = -6.05,
    mid = (-10 + end) / 2,
    span = 10 + end;
  p.landing(2, 3.07);
  p.face('tile', [0, 0.002, mid], 4, span, 0, -Math.PI / 2);
  p.face('runner', [0, 0.007, mid], 2.2, span - 0.24, 0, -Math.PI / 2);
  p.face('stone', [0, 3.07, mid], 4, span, 0, Math.PI / 2);
  for (const s of sides) {
    p.box(black, [s * 2.03, 1.536, mid], [0.08, 3.07, span]);
    for (let j = 0; j < 3; j++) {
      const z = mid + ((j - 1) * span) / 3;
      p.box(white, [s * 1.97, 1.54, z], [0.062, 3.07, span / 3 - 0.014], j === 1 ? 'wood' : 'stone');
      if (j === 1) p.sconce(s * 1.93, z, s);
    }
    p.box(charcoal, [s * 1.918, 0.072, mid], [0.043, 0.145, span]);
    p.box(trim, [s * 1.91, 0.144, mid], [0.067, 0.012, span]);
    p.box(0xffedc5, [s * 1.891, 3.035, mid], [0.08, 0.076, span]);
    p.downlight(s * 0.74, 3.07, mid);
    p.box(white, [s * 1.4, 1.536, end - 0.043], [1.2, 3.07, 0.086], 'wood');
    p.box(charcoal, [s * 0.875, 1.22, end - 0.073], [0.17, 2.44, 0.137]);
    p.box(trim, [s * 0.833, 1.215, end - 0.146], [0.106, 2.43, 0.021]);
    p.box(black, [s * 1.447, 0.081, end - 0.108], [0.979, 0.162, 0.058]);
    p.downlight(s * 1.23, 3.07, end - 0.54);
    p.downlight(s * 1.23, 3.07, -9.46);
  }
  p.box(white, [0, 2.76, end - 0.043], [1.6, 0.62, 0.086], 'wood');
  p.box(charcoal, [0, 2.52, end - 0.073], [1.92, 0.16, 0.137]);
  p.box(trim, [0, 2.47, end - 0.146], [1.772, 0.08, 0.021]);
  p.box(white, [0, 0.009, end - 0.066], [1.6, 0.016, 0.132], 'brass');
  p.box(white, [-1.326, 1.606, end - 0.118], [0.46, 0.342, 0.081], 'brass');
  p.box(0x262422, [-1.326, 1.606, end - 0.164], [0.421, 0.314, 0.02]);
  return p.finish();
}

// The interactive cab serves the lobby and the selected apartment.
export const cabButtons = [
  { x: 0.933, y: 1.19, z: -12.55, lobby: true },
  { x: 0.933, y: 1.49, z: -12.55, lobby: false },
];

export function cabin(interactive = false) {
  const p = new FitOut();
  p.face('stone', [0, 0.004, -11.35], 2.8, 2.7, 0, -Math.PI / 2);
  p.face('stone', [0, 2.79, -11.35], 2.8, 2.7, 0, Math.PI / 2);
  p.box(black, [0, 1.395, -12.724], [2.8, 2.79, 0.058]);
  p.box(0xac9684, [0, 1.4, -12.67], [1.28, 2.67, 0.067], 'wood');
  p.box(black, [0, 1.872, -12.63], [0.65, 0.415, 0.034]);
  p.box(white, [0, 1.872, -12.603], [0.62, 0.396, 0.024], 'brass');
  p.box(black, [0, 1.872, -12.584], [0.596, 0.372, 0.022]);
  for (const s of sides) {
    p.box(white, [s * 1.035, 1.389, -12.664], [0.72, 2.666, 0.072], 'brass');
    p.box(0xfff1c5, [s * 0.656, 1.387, -12.646], [0.013, 2.64, 0.031]);
    p.box(black, [s * 1.42, 1.395, -11.35], [0.054, 2.79, 2.7]);
    for (let i = 0; i < 3; i++)
      p.box(
        i === 1 ? 0xf7eede : 0xd9cbb7,
        [s * 1.375, 1.413, -11.35 + 0.866 * (i - 1)],
        [0.064, 2.632, 0.846],
        i === 1 ? 'stone' : 'wood',
      );
    p.box(white, [s * 1.314, 0.113, -11.35], [0.067, 0.216, 2.69], 'brass');
    p.box(trim, [s * 1.291, 0.945, -11.395], [0.04, 0.055, 2.004]);
    for (const axis of sides) {
      p.box(black, [s * 1.336, 0.945, -11.395 + 0.877 * axis], [0.085, 0.046, 0.05]);
      p.downlight(0.926 * s, 2.79, -11.35 + 0.712 * axis);
    }
    // The cab frame overlaps the closed doors by 2 cm on each edge.
    // This keeps the jambs clear of the stone reveal on both landings.
    p.box(white, [s * 1.24, 1.395, -10.062], [0.32, 2.79, 0.112], 'brass');
    p.box(0xffedc0, [s * 1.271, 2.739, -11.35], [0.058, 0.085, 2.61]);
    p.box(charcoal, [s * 1.094, 0.008, -11.35], [0.035, 0.011, 2.43]);
    p.box(charcoal, [0, 0.008, -11.35 + 1.198 * s], [2.153, 0.011, 0.035]);
  }
  p.box(white, [0, 2.66, -10.062], [2.16, 0.26, 0.112], 'brass');
  p.box(0xffe6b8, [0, 2.774, -11.35], [1.144, 0.024, 1.49]);
  p.box(charcoal, [0.933, 1.367, -12.597], [0.372, 0.877, 0.07]);
  if (interactive) {
    for (const { x, y, z } of cabButtons) {
      p.disc(trim, [x, y, z - 0.005], 0.106);
      p.disc(0x242325, [x, y, z - 0.001], 0.093);
    }
  } else
    for (let i = 0; i < 8; i++) {
      const x = 0.933 + ((i % 2) - 0.5) * 0.143,
        y = 1.149 + Math.floor(i / 2) * 0.14;
      p.disc(trim, [x, y, -12.554], 0.055);
      p.disc(0x242325, [x, y, -12.551], 0.047);
    }
  p.box(0xffe9bf, [0.933, 1.686, -12.552], [0.212, 0.017, 0.033]);
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 5; j++) p.disc(0x4b3928, [-1.089 + 0.025 * i, 1.55 + 0.025 * j, -12.622], 0.005);
  return p.finish();
}

export type DoorKind = 'entry' | 'lift' | 'unit';
// Each leaf slides 15 mm into its wall pocket at full travel. Its edge
// then sits behind the reveal instead of sharing a plane with it.
export const halfDoor = { entry: 1.415, lift: 1.115, unit: 0.815 };

export function door(kind: DoorKind, s: number) {
  const p = new FitOut();
  const w = halfDoor[kind];
  const x = (s * w) / 2;
  if (kind === 'entry') {
    p.face('glass', [x, 1.5, -0.068], w - 0.085, 2.853, 0, 0, 0x9cd6ef);
    for (const v of sides) {
      p.box(charcoal, [x + v * (w / 2 - 0.025), 1.5, -0.068], [0.05, 2.804, 0.068]);
      p.box(charcoal, [x, 1.5 + v * 1.451, -0.068], [w, 0.098, 0.069]);
      p.box(trim, [x + v * (w / 2 - 0.029), 1.5, -0.03], [0.014, 2.803, 0.012]);
      p.tube(trim, [s * 0.154, 1.18, -0.068 + v * 0.067], 0.012, 0.72);
      for (const t of sides)
        p.box(trim, [s * 0.154, 1.18 + t * 0.271, -0.068 + v * 0.049], [0.02, 0.02, 0.048]);
    }
    p.box(0xdac4a5, [x, 1.094, -0.068], [w - 0.1, 0.026, 0.015]);
    p.box(0xdac4a5, [x, 1.143, -0.068], [w - 0.1, 0.009, 0.015]);
  } else if (kind === 'lift') {
    p.box(0xd6d8dc, [x + s * 0.006, 1.275, -10.004], [w - 0.012, 2.55, 0.032], 'brass');
    p.box(charcoal, [s * 0.006, 1.275, -10.004], [0.012, 2.55, 0.037]);
    for (const v of sides) {
      // Stop the two vertical inlays at the top of the kick plate.
      p.box(0x473827, [s * (w - 0.076), 1.333, -10.004 + v * 0.018], [0.016, 2.434, 0.007]);
      p.box(0xe8d4ac, [s * (w - 0.095), 1.333, -10.004 + v * 0.018], [0.011, 2.434, 0.007]);
      p.box(0x917653, [x, 0.063, -10.004 + v * 0.018], [w - 0.023, 0.106, 0.007]);
    }
  } else {
    p.box(0xb59479, [x + s * 0.008, 1.225, -6.085], [w - 0.016, 2.45, 0.048], 'wood');
    p.box(charcoal, [s * 0.008, 1.225, -6.085], [0.016, 2.45, 0.056]);
    for (const v of sides) {
      p.box(trim, [s * (w - 0.057), 1.225, -6.085 + v * 0.027], [0.021, 2.45, 0.009]);
      p.box(black, [s * 0.119, 1.153, -6.085 + v * 0.029], [0.071, 0.681, 0.014]);
      p.tube(trim, [s * 0.119, 1.154, -6.085 + v * 0.064], 0.016, 0.71);
      for (const t of sides)
        p.box(trim, [s * 0.119, 1.154 + t * 0.274, -6.085 + v * 0.046], [0.022, 0.022, 0.051]);
    }
  }
  return p.finish();
}
