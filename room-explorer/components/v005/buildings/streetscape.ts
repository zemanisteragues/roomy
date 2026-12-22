import { Facade } from '../../v002/buildings/batch';
import { shops } from '../../v002/buildings/materials';
import type { Front } from './footprints';

const sides = [-1, 1];
const iron = 0x252729;
const charcoal = 0x171918;
const bronze = 0xb18958;
const canvas = [0x294739, 0x75372e, 0x28302f, 0x313d48, 0x71553b, 0x463a32, 0x624238];
const edging = [0xd4c2a6, 0xc8a684, 0xe3d8c3];

// Keep the display windows contiguous in the batch, followed by the
// entrance. They share the same virtual shop behind the glass.
export function shop(f: Facade, x: number, span: number, seed: number, stone: number) {
  const w = span - 0.46;
  const colour = canvas[seed % canvas.length];
  const edge = edging[seed % edging.length];
  const wood = seed % 3 ? 0x21302d : 0x40271f;
  const title = shops[seed % shops.length];
  const count = Math.max(3, Math.round(w / 1.62));
  const pitch = w / count;
  const entrance = seed % 2 ? 0 : count - 1;
  const door = x + pitch * (entrance + 0.5 - count * 0.5);
  f.box(wood, x, 1.98, 0.056, w, 3.685, 0.143);
  f.box(charcoal, x, 0.276, 0.145, w, 0.268, 0.12);
  f.box(wood, x, 0.474, 0.149, w, 0.173, 0.115);
  f.box(bronze, x, 0.566, 0.206, w, 0.023, 0.04, 'brass');
  for (let i = 0; i < count; i++) {
    const cx = x + pitch * (i + 0.5 - count * 0.5);
    f.box(0xe3d2bd, cx, 1.86, 0.14, pitch - 0.023, 2.605, 0.026, 'store');
    f.box(wood, cx - pitch * 0.5, 1.76, 0.182, 0.079, 3.087, 0.111);
  }
  f.box(wood, x + w * 0.5, 1.76, 0.182, 0.079, 3.087, 0.111);
  f.box(wood, x, 2.683, 0.168, w, 0.115, 0.117);
  f.box(bronze, x, 2.721, 0.239, w, 0.015, 0.022, 'brass');
  const panel = Math.min(pitch - 0.115, 1.18);
  f.box(charcoal, door, 1.422, 0.242, panel, 2.56, 0.116);
  f.box(0xd3c4a8, door, 1.493, 0.305, panel - 0.132, 2.245, 0.035, 'store');
  f.box(bronze, door, 0.27, 0.302, panel - 0.095, 0.175, 0.059, 'brass');
  const pull = door + (entrance ? -1 : 1) * (panel * 0.5 - 0.17);
  f.box(bronze, pull, 1.39, 0.375, 0.031, 0.68, 0.038, 'brass');
  for (const s of sides) {
    const pos = x + s * (span / 2 - 0.111);
    f.box(stone, pos, 1.984, 0.069, 0.235, 3.71, 0.212);
    f.box(stone, pos, 0.425, 0.112, 0.292, 0.57, 0.3);
    f.box(stone, pos, 3.658, 0.103, 0.36, 0.195, 0.337);
    f.box(iron, pos, 3.559, 0.095, 0.288, 0.035, 0.26);
    f.box(stone, pos, 3.792, 0.106, 0.401, 0.09, 0.388);
    f.box(bronze, pull, 1.39 + s * 0.279, 0.346, 0.039, 0.038, 0.071, 'brass');
  }
  const style = seed % 5;
  if (style === 0 || style === 2) {
    // Framed fascia with a projecting blade sign on some of the narrower shops.
    f.box(wood, x, 3.41, 0.146, w, 0.724, 0.245);
    f.box(charcoal, x, 3.807, 0.215, w + 0.15, 0.119, 0.4);
    for (const s of sides) f.box(bronze, x, 3.411 + s * 0.315, 0.276, w - 0.082, 0.021, 0.028, 'brass');
    f.sign(title, edge, x, 3.4, 0.294, Math.min(w * 0.71, title.length * 0.23), 0.385);
    if (style === 2) {
      const bx = x + w * 0.4;
      f.box(iron, bx, 3.532, 0.78, 0.054, 0.055, 1.39);
      f.box(colour, bx, 3.009, 1.045, 0.111, 0.704, 0.852);
      for (const s of sides) {
        f.box(iron, bx, 3.46, 1.045 + s * 0.282, 0.02, 0.24, 0.02);
        f.box(bronze, bx, 3.009 + s * 0.31, 1.045, 0.122, 0.016, 0.807, 'brass');
        f.sign(title, edge, bx + s * 0.062, 3.015, 1.045, 0.703, 0.153, (s * Math.PI) / 2);
      }
    }
  } else {
    // Sun-faded duck cloth with a contrasting welt, seam strips, brackets
    // and an individual roll bar above each display.
    const depth = style === 4 ? 1.065 : 1.315;
    const tilt = Math.atan2(0.685, depth - 0.15);
    const slope = Math.hypot(0.685, depth - 0.15);
    const stripes = style === 3 && seed % 2 ? Math.max(7, Math.floor(w * 1.6) * 2 + 1) : 1;
    for (let i = 0; i < stripes; i++)
      f.box(
        i % 2 ? 0xc6b69f : colour,
        x + w * ((i + 0.5) / stripes - 0.5),
        3.436,
        (depth + 0.15) / 2,
        w / stripes,
        0.038,
        slope,
        'trim',
        0,
        tilt,
      );
    f.box(iron, x, 3.807, 0.168, w + 0.08, 0.093, 0.216);
    f.box(colour, x, 2.929, depth, w, 0.364, 0.042);
    f.box(edge, x, 2.774, depth + 0.021, w, 0.012, 0.01);
    f.sign(title, 0xeee0c7, x, 2.946, depth + 0.036, Math.min(0.76 * w, title.length * 0.169), 0.243);
    for (const s of sides) {
      const bx = x + s * (w * 0.5 - 0.052);
      f.box(iron, bx, 3.058, depth * 0.5, 0.032, 0.032, depth);
      f.box(iron, bx, 3.376, (depth + 0.15) / 2, 0.027, 0.028, slope, 'trim', 0, tilt);
      f.box(iron, bx, 3.367, 0.159, 0.039, 0.66, 0.056);
    }
  }
}

export function roofline(f: Facade, a: Front, roof: number) {
  const { width: w, seed, stone } = a;
  if (w < 3.15) return;
  const slate = seed % 2 ? 0x40534e : 0x494743;
  f.box(slate, 0, roof - 0.253, 0.108, w, 0.055, 0.316);
  f.box(stone, 0, roof + 0.26, 0.127, w, 0.103, 0.477);
  f.box(iron, 0, roof + 0.318, 0.144, w, 0.036, 0.518);
  if (w > 6 && seed % 4 !== 3) {
    const x = w * 0.5 - 0.84;
    f.box(0x72463a, x, roof + 0.99, -1.94, 0.85, 1.8, 0.638);
    f.box(stone, x, roof + 1.922, -1.94, 0.97, 0.128, 0.78);
    for (const s of sides) f.box(iron, x + s * 0.221, roof + 2.109, -1.94, 0.214, 0.296, 0.214);
  }
  if (seed % 2 && roof < 24) {
    const n = Math.floor(w / 0.73);
    for (let i = 0; i < n; i++)
      f.box(stone, w * ((i + 0.5) / n - 0.5), roof - 0.064, 0.189, 0.149, 0.27, 0.19);
  }
  if (w < 4.5 || roof > 23 || seed % 3 !== 0) return;
  const count = Math.max(1, Math.floor(w / 3));
  f.box(slate, 0, roof + 1.143, -0.355, w - 0.025, 0.146, 1.979, 'trim', 0, 1.09);
  f.box(iron, 0, roof + 2.013, -0.811, w - 0.033, 0.124, 0.21);
  for (let i = 0; i < count; i++) {
    const x = w * ((i + 0.5) / count - 0.5);
    f.box(slate, x, roof + 1.047, -0.337, 1.241, 1.467, 0.79);
    f.box(stone, x, roof + 1.024, 0.092, 1.168, 1.363, 0.096);
    f.box(0xdacbbb, x, roof + 1.024, 0.17, 0.993, 1.214, 0.044, 'window');
    f.box(iron, x, roof + 1.024, 0.203, 0.053, 1.222, 0.042);
    f.box(iron, x, roof + 1.789, -0.276, 1.391, 0.141, 1.101);
    f.box(stone, x, roof + 1.869, -0.261, 1.456, 0.068, 1.164);
  }
}

// One stack of shallow iron landings on selected broad walls. Cantilever
// braces and stringers use the same instance batch as window trim.
export function fireEscape(f: Facade, a: Front, levels: number, pitch: number) {
  if (a.width < 12 || a.base > 0.1 || a.seed % 5 !== 2 || levels < 2) return;
  const span = 3.69,
    run = 2.56;
  const x = a.width * 0.5 - 3.12;
  for (let i = 0; i < levels; i++) {
    const y = 4.334 + i * pitch;
    f.box(iron, x, y, 0.611, span, 0.093, 1.168);
    f.box(iron, x, y + 0.897, 1.179, span, 0.054, 0.048);
    f.box(iron, x, y + 0.11, 1.179, span, 0.032, 0.035);
    for (let k = 0; k <= 17; k++)
      f.box(iron, x + span * (k / 17 - 0.5), y + 0.495, 1.177, 0.024, 0.791, 0.027);
    for (const s of sides) {
      f.box(iron, x + s * span * 0.5, y + 0.897, 0.62, 0.04, 0.047, 1.159);
      f.box(iron, x + s * (span * 0.5 - 0.146), y - 0.32, 0.613, 0.05, 0.056, 1.305, 'trim', 0, -0.495);
    }
    if (i === levels - 1) continue;
    for (const s of sides)
      f.box(
        iron,
        x,
        y + pitch * 0.5,
        0.641 + s * 0.328,
        Math.hypot(pitch, run),
        0.11,
        0.04,
        'trim',
        0,
        0,
        Math.atan2(pitch, run),
      );
    for (let k = 1; k < 16; k++)
      f.box(iron, x + run * (k / 16 - 0.5), y + (k * pitch) / 16, 0.641, 0.194, 0.023, 0.644);
  }
}
