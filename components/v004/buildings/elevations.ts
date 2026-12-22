import { InstancedMesh, PlaneGeometry } from 'three';
import { Batch, Facade } from '../../v002/buildings/batch';
import { shop } from '../../v002/buildings/street';
import { finish } from '../../v003/buildings/block';
import type { Paint } from '../../v003/buildings/materials';
import type { Front, Tile } from './footprints';

const iron = 0x222827,
  slate = 0x3a4548;
const sides = [-1, 1];
const frames = [0xe0d3bb, 0x1d2423, 0x313838, 0x2c3936, 0x252424];
const doors = [0x23443c, 0x52271d, 0x1b313c, 0x262828];

function panes(f: Facade, a: Front, detail: boolean) {
  const { width: w, seed, top, base, stone, tower } = a;
  const roof = top > 5 ? top - 0.24 : top;
  if (tower) {
    if (!detail) {
      if (w > 2) for (let y = 4; y < roof; y += 13.2) if (y >= base) f.box(stone, 0, y, 0.1, w, 0.22, 0.24);
      f.box(stone, 0, roof, 0.11, w, 0.52, 0.31);
    }
    return;
  }

  // Floor count and proportions follow the local roof height. Keep all
  // elevations of each building on the same datum, even on a curved bay.
  const levels = Math.max(0, Math.round((roof - 4.18) / 3.32));
  const pitch = (roof - 4.18) / Math.max(levels, 1);
  const frame = frames[seed % frames.length];
  const count = Math.max(1, Math.round(w / 2.87));
  const spacing = w / count;
  const glass = Math.min(spacing * 0.63, 1.885);
  const apartment = a.portal !== undefined;
  if (!detail) {
    f.box(stone, 0, roof - 0.11, 0.07, w, 0.195, 0.254);
    f.box(slate, 0, roof + 0.117, 0.09, w, 0.224, 0.409);
    if (base < 4 && top > 4.45) f.box(stone, 0, 4.006, 0.082, w, 0.219, 0.33);
  } else {
    if (w > 4.3 && top < 21 && seed % 4 === 0) {
      // Metal mansard and shallow dormers on low, broad walls.
      const copper = seed % 3 ? 0x3d504a : 0x44413e;
      f.box(copper, 0, roof + 1, -0.313, w - 0.064, 0.127, 1.817, 'trim', 0, 1.087);
      f.box(iron, 0, roof + 1.84, -0.68, w - 0.046, 0.1, 0.238);
      for (let x = 2.24 - w / 2; x < w / 2 - 0.8; x += 3.59) {
        f.box(copper, x, roof + 0.963, -0.309, 1.34, 1.424, 0.83);
        f.box(stone, x, roof + 0.916, 0.125, 1.24, 1.286, 0.122);
        f.box(0xefede3, x, roof + 0.916, 0.198, 1.047, 1.113, 0.036, 'window');
        f.box(iron, x, roof + 0.916, 0.225, 0.052, 1.125, 0.048);
        f.box(iron, x, roof + 1.688, -0.268, 1.55, 0.143, 1.136);
      }
    }
    if (w > 3.6) {
      f.box(stone, 0, roof + 0.264, 0.13, w, 0.092, 0.471);
      if (roof < 23 && seed % 2) {
        const n = Math.floor(w / 0.74);
        for (let i = 0; i < n; i++)
          f.box(iron, w * ((i + 0.5) / n - 0.5), roof - 0.14, 0.168, 0.145, 0.333, 0.18);
      }
    }
  }

  if (w < 1.07 || levels < 1) return;
  for (let j = 0; j < count; j++) {
    const x = (j + 0.5) * spacing - w / 2;
    for (let k = 0; k < levels; k++) {
      const y = 4.18 + pitch * (k + 0.5);
      if (y - 1.2 < base) continue;
      const h = Math.min(k === 0 ? 2.21 : 2.037, pitch - 0.52);
      if (!detail) {
        f.box(0xb6c2c7, x, y, 0.095, glass, h, 0.079, 'window');
        f.box(stone, x, y - h / 2 - 0.077, 0.069, glass + 0.235, 0.136, 0.254);
        continue;
      }
      f.box(frame, x, y, 0.047, glass + 0.119, h + 0.103, 0.112);
      f.box(frame, x, y + 0.079, 0.147, glass + 0.015, 0.061, 0.037);
      if (glass > 1.6 || seed % 3 === 0) f.box(frame, x, y, 0.15, 0.049, h, 0.044);
      if (w >= 1.35) f.box(stone, x, y + h / 2 + 0.11, 0.054, glass + 0.331, 0.165, 0.186);
      if (k === 0 && seed % 4 === 1 && w > 1.58) {
        f.box(stone, x, y + h / 2 + 0.16, 0.114, 0.237, 0.328, 0.184);
        for (const s of sides) f.box(stone, x + s * (glass / 2 + 0.111), y, 0.05, 0.105, h + 0.113, 0.128);
      }
      if (!apartment || k % 2 !== 0 || w < 5.9 || j % 3 !== 0) continue;
      // Iron Juliet balconies on the listed frontage.
      const apron = y - h / 2 - 0.105;
      f.box(stone, x, apron, 0.261, glass + 0.543, 0.156, 0.622);
      f.box(iron, x, apron + 0.801, 0.518, glass + 0.42, 0.052, 0.055);
      for (const s of sides)
        f.box(iron, x + s * (glass / 2 + 0.172), apron + 0.799, 0.261, 0.043, 0.071, 0.5);
      for (let n = -6; n <= 6; n++)
        f.box(iron, x + (n * (glass + 0.34)) / 12, apron + 0.443, 0.515, 0.022, 0.723, 0.026);
    }
  }
}

function base(f: Facade, a: Front, left: number, right: number, detail: boolean) {
  const { stone, seed, commercial } = a;
  const w = right - left,
    x = (left + right) / 2;
  if (w < 0.125) return;
  if (commercial && w >= 4.45 && a.top >= 4.2) {
    const count = Math.max(1, Math.round(w / 8.68));
    for (let i = 0; i < count; i++) {
      const mid = left + ((i + 0.5) * w) / count;
      if (detail)
        shop(f, mid, w / count, seed + i + (a.portal !== undefined && left > a.portal ? 1 : 0), stone);
      else {
        f.box(iron, mid, 1.877, 0.071, w / count - 0.36, 3.36, 0.18);
        f.box(0x988879, mid, 1.86, 0.178, w / count - 0.56, 2.94, 0.064, 'window');
        f.box(doors[(seed + i) % doors.length], mid, 3.18, 0.461, w / count - 0.41, 0.364, 1.055);
      }
    }
    return;
  }
  const tall = Math.min(3.916, a.top - 0.25);
  if (!commercial && detail && (seed % 3 === 1 || a.portal !== undefined)) {
    for (let i = 0; i < 9; i++)
      f.box(stone, x, (tall * (i + 0.5)) / 9, 0.008, w - 0.006, tall / 9 - 0.014, 0.108);
  }
  f.box(stone, x, 0.349, 0.055, w - 0.01, 0.408, 0.151);
  if (w < 1.08) return;
  const n = Math.max(1, Math.round(w / 2.35)),
    stride = w / n;
  for (let i = 0; i < n; i++) {
    const center = left + (i + 0.5) * stride;
    const wd = Math.min(1.723, stride * (commercial ? 0.78 : 0.638));
    const door = a.portal === undefined && !commercial && stride > 1.93 && i === seed % n && w > 2.094;
    const h = Math.min(2.85, tall - 0.665);
    if (door) {
      const color = doors[seed % doors.length];
      f.box(iron, center, h / 2 + 0.158, 0.107, 1.462, h + 0.083, 0.113);
      f.box(color, center, h / 2 + 0.157, 0.166, 1.293, h, 0.055);
      if (detail) {
        f.box(0x96836e, center, 0.636 * h + 0.143, 0.207, 0.958, h * 0.49, 0.036, 'window');
        f.box(0xb7945c, center + 0.502, 1.3, 0.231, 0.038, 0.305, 0.071, 'brass');
        for (const s of sides) f.box(color, center + s * 0.267, 0.663, 0.214, 0.47, 0.649, 0.059);
        f.box(stone, center, h + 0.295, 0.094, 1.71, 0.177, 0.347);
      }
    } else {
      const y = h / 2 + 0.682;
      f.box(iron, center, y, 0.092, wd + 0.134, h + 0.092, 0.113);
      f.box(0xb7b0a3, center, y, 0.157, wd, h, 0.027, 'window');
      if (detail) {
        f.box(iron, center, y + h * 0.261, 0.184, wd + 0.068, 0.061, 0.069);
        f.box(iron, center, y, 0.186, 0.051, h, 0.073);
        f.box(stone, center, 0.593, 0.102, wd + 0.237, 0.149, 0.229);
        if (!commercial && w > 2.2) {
          f.box(iron, center, 1.331, 0.259, wd + 0.155, 0.04, 0.059);
          for (let k = -3; k <= 3; k++) f.box(iron, center + (k * wd) / 6, 0.981, 0.251, 0.022, 0.697, 0.019);
        }
      }
    }
  }
}

// Each tile uses a single batch per surface. The distant version shares
// the same glass, sills and cornices with the fully detailed frontage.
export function elevation(tile: Tile, paint: Paint, near: boolean) {
  const main = new Batch();
  for (const a of tile.fronts) {
    const { x, z, yaw, width, base: lowest, portal } = a;
    const f = new Facade(main, x, z, yaw);
    panes(f, a, false);
    if (near) panes(f, a, true);
    if (lowest > 0.12) continue;
    if (portal === undefined) base(f, a, -width / 2, width / 2, near);
    else {
      base(f, a, -width / 2, Math.min(width / 2, portal - 1.54), near);
      base(f, a, Math.max(-width / 2, portal + 1.54), width / 2, near);
    }
  }
  const group = finish(main, paint);
  // Glazing is one-sided. Beyond the detailed range all trim can use
  // the same two-triangle representation instead of six-sided boxes.
  const face = new PlaneGeometry().translate(0, 0, 0.5);
  for (const mesh of group.children) {
    if (!(mesh instanceof InstancedMesh)) continue;
    if (!near || mesh.name === 'window') {
      mesh.geometry = face;
      mesh.castShadow = false;
    }
  }
  return group;
}
