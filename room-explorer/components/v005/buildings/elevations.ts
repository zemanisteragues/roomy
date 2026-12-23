import { InstancedMesh, PlaneGeometry } from 'three';
import { Batch, Facade } from '../../v002/buildings/batch';
import { shop, roofline, fireEscape } from './streetscape';
import { finish } from '../../v003/buildings/block';
import type { Paint } from '../../v003/buildings/materials';
import type { Front } from './footprints';

const iron = 0x222827,
  slate = 0x3a4548;
const sides = [-1, 1];
const frames = [0xcabfab, 0x232a29, 0x65645e, 0x2a3430, 0x2b2725];
const doors = [0x23443c, 0x52271d, 0x1b313c, 0x262828];

// Align the structural fins to the curtain-wall shader's 1.73 m bays.
// Keep the roof cap, lobby and transom at both detail levels so the
// silhouette stays put as the trim switches from quads to solids.
function curtain(f: Facade, a: Front, detail: boolean) {
  const { width: w, top, base, stone, glazing, portal } = a;
  const airport = glazing === 'terminal';
  const accent = airport ? 0x17416c : glazing === 'harbor' ? 0x315660 : 0x383b40;
  f.box(stone, 0, top - 0.19, 0.08, w, 0.38, 0.34);
  if (top < 4.15 || w < 1.1) return;
  const count = Math.max(1, Math.round(w / 1.73));
  const pitch = w / count;
  const start = Math.max(3.9, base);
  if (top > start + 0.4) {
    const stride = airport ? 2 : glazing === 'harbor' ? 3 : 4;
    for (let i = stride; i < count; i += stride) {
      const x = pitch * i - w / 2;
      f.box(stone, x, (top + start) / 2, 0.1, 0.145, top - start, 0.32);
    }
  }
  if (base > 0.12) return;
  f.box(accent, 0, 3.66, 0.11, w, 0.44, 0.31);
  f.box(stone, 0, 0.31, 0.062, w, 0.47, 0.128);
  if (w < 6 || portal !== undefined) return;
  const canopy = airport ? Math.min(w - 0.2, 19) : 5.7;
  const depth = airport ? 1.92 : 1.1;
  f.box(stone, 0, 3.36, depth / 2, canopy, 0.16, depth);
  f.box(accent, 0, 3.54, depth - 0.07, canopy, 0.22, 0.16);
  f.box(slate, 0, 1.56, 0.14, 3.21, 2.89, 0.19);
  for (const side of sides) {
    f.box(0x7394a8, side * 0.756, 1.56, 0.245, 1.402, 2.648, 0.04, 'window');
    if (!detail) continue;
    f.box(stone, side * 0.177, 1.37, 0.31, 0.049, 0.83, 0.077);
    f.box(stone, side * 0.76, 1.13, 0.27, 1.41, 0.082, 0.032);
  }
  if (detail) {
    const beams = Math.ceil(canopy / 2.55);
    for (let i = 0; i < beams; i++)
      f.box(accent, canopy * ((i + 0.5) / beams - 0.5), 3.21, depth * 0.48, 0.084, 0.15, depth * 0.96);
    f.box(0xffeed4, 0, 3.25, depth * 0.89, canopy - 0.33, 0.07, 0.064, 'light');
  }
}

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
    roofline(f, a, roof);
    fireEscape(f, a, levels, pitch);
    if (w > 3.7 && top > 5 && base < 3.7) {
      f.box(iron, 0, 3.872, 0.109, w, 0.048, 0.298);
      f.box(stone, 0, 4.126, 0.12, w, 0.059, 0.425);
      if (w > 6.6) {
        // The downspout, collar straps and capped string courses break
        // up long runs of brick without extending into the walking path.
        const at = -w * 0.5 + 0.125;
        f.box(slate, at, (roof + 4.18) * 0.5, 0.114, 0.079, roof - 4.18, 0.088);
        for (let k = 0; k < levels; k++) f.box(iron, at, 4.47 + pitch * k, 0.136, 0.117, 0.045, 0.126);
        if (levels > 2 && seed % 3 !== 1) {
          const band = 4.18 + pitch;
          f.box(stone, 0, band, 0.068, w, 0.106, 0.22);
          f.box(stone, 0, band + 0.084, 0.096, w, 0.076, 0.302);
        }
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
        if (w >= 1.35) f.box(stone, x, y + h / 2 + 0.11, 0.054, glass + 0.331, 0.165, 0.186);
        continue;
      }
      f.box(frame, x, y, 0.058, glass + 0.139, h + 0.109, 0.125);
      f.box(frame, x, y + 0.079, 0.147, glass + 0.015, 0.061, 0.037);
      if (glass > 1.6 || seed % 3 === 0) f.box(frame, x, y, 0.15, 0.049, h, 0.044);
      if (k === 0 && seed % 4 !== 2 && w > 1.58) {
        f.box(stone, x, y + h * 0.5 + 0.21, 0.11, glass + 0.446, 0.069, 0.256);
        f.box(stone, x, y + h / 2 + 0.16, 0.114, 0.237, 0.328, 0.184);
        for (const s of sides) f.box(stone, x + s * (glass / 2 + 0.111), y, 0.05, 0.105, h + 0.113, 0.128);
      }
      if (
        !apartment ||
        k % 2 !== 0 ||
        w < 5.9 ||
        j % 3 !== 0 ||
        (w >= 12 && seed % 5 === 2 && x > w * 0.5 - 6.31)
      )
        continue;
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

type Stoop = (face: Facade, front: Front, x: number, detail: boolean) => boolean;

function base(f: Facade, a: Front, left: number, right: number, detail: boolean, stoop?: Stoop) {
  const { stone, seed, commercial } = a;
  const w = right - left,
    x = (left + right) / 2;
  if (w < 0.125) return;
  if (commercial && w >= 4.45 && a.top >= 4.2) {
    const count = Math.max(1, Math.round(w / 7.92));
    for (let i = 0; i < count; i++) {
      const mid = left + ((i + 0.5) * w) / count;
      if (detail)
        shop(f, mid, w / count, seed + i * 11 + (a.portal !== undefined && left > a.portal ? 3 : 0), stone);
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
    if (door && (!stoop || stoop(f, a, center, detail))) {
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
export function elevation(fronts: Front[], paint: Paint, near: boolean, stoop?: Stoop) {
  const main = new Batch();
  for (const a of fronts) {
    const { x, z, yaw, width, base: lowest, portal } = a;
    const f = new Facade(main, x, z, yaw, a.floor);
    if (a.glazing) {
      curtain(f, a, near);
      continue;
    }
    panes(f, a, false);
    if (near) panes(f, a, true);
    if (lowest > 0.12) continue;
    if (portal === undefined) base(f, a, -width / 2, width / 2, near, stoop);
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
    if (mesh.name === 'store') {
      const geo = face.clone();
      geo.setAttribute('shop', mesh.geometry.getAttribute('shop'));
      mesh.geometry.dispose();
      mesh.geometry = geo;
    } else if (!near || mesh.name === 'window') {
      mesh.geometry = face;
      mesh.castShadow = false;
    }
  }
  return group;
}
