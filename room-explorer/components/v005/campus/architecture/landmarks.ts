import * as T from 'three';
import type { Building, Entry } from '../../../../lib/v005/site';
import type { Point } from '../../../../lib/navigation';
import { Batch, Facade } from '../../../v002/buildings/batch';
import { type Paint } from '../../../v003/buildings/materials';

const shell = 0xdcdad2,
  limestone = 0xcac2b5,
  iron = 0x313d43,
  aluminum = 0xacb5b8,
  blue = 0x004773;
const glazes = [0x7aa5bd, 0x90a8af, 0xa4b5b7, 0x73909e, 0x6c899a];

type Style =
  | 'center'
  | 'kennedy'
  | 'hall'
  | 'institute'
  | 'garage'
  | 'residence'
  | 'science'
  | 'library'
  | 'brick'
  | 'archive';
const sites: Record<string, Style> = {
  b126999: 'center',
  b127544: 'center',
  b125721: 'center',
  b127616: 'center',
  b126360: 'kennedy',
  b127087: 'kennedy',
  b127088: 'kennedy',
  b127089: 'kennedy',
  b127090: 'kennedy',
  b127091: 'kennedy',
  b127092: 'kennedy',
  b129217: 'kennedy',
  b125807: 'kennedy',
  'umb-university-hall': 'hall',
  'umb-emk': 'institute',
  'umb-isc': 'science',
  'umb-west-garage': 'garage',
  'umb-residence-east': 'residence',
  'umb-residence-west': 'residence',
  b126979: 'library',
  b126980: 'library',
  b126981: 'library',
  b127009: 'library',
  b125719: 'library',
  b23225: 'archive',
  b125717: 'brick',
  b127613: 'brick',
  b127614: 'brick',
  b127615: 'brick',
  b127000: 'brick',
  b24311: 'brick',
};
export const custom = (b: Building) => !!sites[b.id];

// Respect actual roofline outlines, including partial overlapping
// volumes. The triangle library tower and glass atrium differ in height.
function height(b: Building) {
  switch (b.id) {
    case 'b126999':
      return 21;
    case 'b127544':
    case 'b125721':
    case 'b127616':
      return 23.4;
    case 'b127091':
    case 'b127092':
      return 35;
    case 'b126360':
    case 'b127087':
    case 'b127090':
      return 38;
    case 'b127089':
      return 10.8;
    default:
      return Math.max(4, b.height);
  }
}
type Wall = { face: Facade; x: number; z: number; yaw: number; w: number };
function wall(m: Batch, a: Point, b: Point): Wall {
  const yaw = Math.atan2(a[1] - b[1], b[0] - a[0]);
  const x = (a[0] + b[0]) / 2,
    z = (a[1] + b[1]) / 2;
  return { face: new Facade(m, x, z, yaw), x, z, yaw, w: Math.hypot(b[1] - a[1], b[0] - a[0]) };
}

function label(
  group: T.Group,
  f: Wall,
  title: string,
  width: number,
  y: number,
  depth: number,
  height: number,
  secondary = '',
) {
  const c = document.createElement('canvas');
  c.width = 1536;
  c.height = Math.round((1536 * height) / width);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = secondary ? '#004876' : '#19344a';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fcfbf8';
  ctx.font =
    'bold ' + Math.round(Math.min(214, c.height * (secondary ? 0.55 : 0.74))) + 'px Arial, sans-serif';
  ctx.fillText(title, c.width / 2, c.height * (secondary ? 0.35 : 0.535), c.width * 0.91);
  if (secondary) {
    ctx.font = '600 ' + Math.round(c.height * 0.181) + 'px Arial, sans-serif';
    ctx.letterSpacing = '9px';
    ctx.fillStyle = '#a6dcfd';
    ctx.fillText(secondary, c.width / 2, c.height * 0.78, c.width * 0.9);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  const sign = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({ map: tex }));
  sign.position.set(f.x + Math.sin(f.yaw) * depth, y, f.z + Math.cos(f.yaw) * depth);
  sign.rotation.y = f.yaw;
  f.face.box(iron, 0, y, depth - 0.124, width + 0.09, height + 0.09, 0.235, 'brass');
  group.add(sign);
}

// Deeply shaded upper clerestory, paired limestone piers and a continuous
// curved roof edge. Match the rhythm across the many short survey chords.
function colonnade(f: Wall, bay: number, east: boolean, entry: boolean) {
  const { face: v, w } = f;
  const pier = east ? 0.37 : 0.56;
  const trim = 0xc9ced0;
  v.box(limestone, 0, 0.24, 0.055, w + 0.045, 0.45, 0.19);
  for (let i = 0; i < 3; i++) {
    const y = i * 4.75;
    const n = east ? 4 : 3,
      span = (w - pier) / n;
    for (let k = 0; k < n; k++) {
      const x = (k - (n - 1) / 2) * span;
      v.box(glazes[(k + bay * 3 + i) % 5], x, y + 2.255, 0.072, span, 3.85, 0.08, 'window');
      v.box(iron, x - span / 2, y + 2.255, 0.14, 0.067, 3.9, 0.135, 'brass');
      v.box(trim, x - span / 2, y + 2.255, 0.213, 0.043, 3.9, 0.019, 'brass');
    }
    v.box(trim, 0, y + 3.57, 0.136, w - pier, 0.065, 0.075, 'brass');
    v.box(0xbeb7ae, 0, y + 4.64, 0.086, w + 0.045, 0.96, 0.27);
    v.box(0x8c8984, 0, y + 5.14, 0.13, w + 0.04, 0.057, 0.25);
    if (!east) v.box(0xd9d4c9, 0.14 * w, y + 2.275, 0.18, 0.12 * w, 3.95, 0.35);
  }
  v.box(shell, -w / 2, 7.3, 0.19, pier, 14.58, 0.48);
  v.box(shell, w / 2, 7.3, 0.19, pier, 14.58, 0.48);
  v.box(shell, 0, 14.54, 0.18, w + 0.03, 0.58, 0.52);
  for (let k = 0; k < 4; k++) {
    const x = w * (k / 4 - 0.375);
    v.box(0x97aec0, x, 17.79, 0.08, w / 4, 5.94, 0.1, 'window');
    v.box(aluminum, x - w / 8, 17.79, 0.166, 0.068, 5.94, 0.104, 'brass');
  }
  v.box(aluminum, 0, 19.04, 0.155, w, 0.066, 0.091, 'brass');
  v.box(shell, -w / 2, 17.8, 0.21, 0.24, 5.97, 0.48);
  // Structural steel rafters splay out over the upper curtain wall.
  v.box(shell, -w / 2, 17.8, 1.45, 0.135, 6.56, 0.29, 'trim', 0, 0.391);
  v.box(0x86827d, 0, 20.923, 1.95, w + 0.024, 0.39, 4.6, 'trim', 0, -0.053);
  for (let k = 0; k < 12; k++) v.box(0x706d69, 0, 20.638 + k * 0.02, -0.08 + k * 0.36, w, 0.033, 0.039);
  v.box(0xd6d4ca, 0, 21.34, 4.19, w + 0.025, 0.49, 0.25, 'brass');
  v.box(iron, 0, 21.353, 4.337, w + 0.025, 0.054, 0.075, 'brass');
  if (entry) {
    for (const dx of [-1, 1]) {
      v.box(iron, dx * 1.065, 1.57, 0.295, 2.12, 3.14, 0.13, 'brass');
      for (const k of [-1, 1]) {
        const x = dx * 1.065 + k * 0.515;
        v.box(0x536876, x, 1.591, 0.39, 0.927, 2.82, 0.036, 'window');
        v.box(0xc7c8cc, dx * 1.065 + k * 0.104, 1.4, 0.5, 0.04, 0.72, 0.058, 'brass');
      }
    }
  }
}

// The angled glazed bay above the east entrance is inclined out at
// the bottom and meets the roof supports at its upper corners.
function gate(group: T.Group, m: Batch) {
  const f = wall(m, [155.85, 155.46], [162.92, 138.24]);
  const { face: v, w } = f;
  const tilt = -0.302;
  const bottom = 4.08,
    top = 14.3,
    length = (top - bottom) / Math.cos(tilt);
  const depth = 3.92;
  for (let k = 0; k < 12; k++) {
    const x = w * (k / 12 - 0.5);
    v.box(0x385772, x + w / 24, (top + bottom) / 2, depth, w / 12, length, 0.086, 'window', 0, tilt);
    v.box(aluminum, x, (top + bottom) / 2, depth + 0.084, 0.068, length, 0.12, 'brass', 0, tilt);
  }
  for (let k = 0; k < 5; k++) {
    const d = (k / 4 - 0.5) * length;
    v.box(
      aluminum,
      0,
      (top + bottom) / 2 + Math.cos(tilt) * d,
      depth + 0.131 + Math.sin(tilt) * d,
      w + 0.14,
      0.115,
      0.173,
      'brass',
      0,
      tilt,
    );
  }
  for (const s of [-1, 1])
    v.box(shell, (s * w) / 2, (top + bottom) / 2, depth, 0.27, length, 0.46, 'brass', 0, tilt);
  v.box(0xbbc2c5, 0, 4.36, 2.72, w + 0.64, 0.61, 6.18);
  v.box(0x54575a, 0, 4.08, 2.82, w + 0.25, 0.15, 5.9);
  for (let i = -4; i <= 4; i++) v.box(0xfff0d3, (i * w) / 10, 3.985, 4.81, 0.39, 0.055, 0.1, 'light');
  label(group, f, 'UMass Boston', w + 0.2, 5.04, 5.966, 2.2, 'CAMPUS CENTER');
}

function center(group: T.Group, m: Batch, b: Building) {
  const ring = b.path;
  // Traverse only the exposed bay-facing side of the crescent.
  const nearest = (x: number, z: number) =>
    ring.reduce((best, p) =>
      Math.hypot(p[0] - x, p[1] - z) < Math.hypot(best[0] - x, best[1] - z) ? p : best,
    );
  const a = nearest(154.84, 163.94),
    end = nearest(198.93, 116.59);
  const walk = (step: number) => {
    const arc = [a];
    let i = ring.indexOf(a);
    while (ring[i] !== end) {
      i = (i + step + ring.length) % ring.length;
      arc.push(ring[i]);
    }
    return arc;
  };
  const arc = [walk(1), walk(-1)].sort((aa, bb) => aa.length - bb.length)[0];
  if (arc.length < 2) return;
  const dist = [0];
  for (let k = 1; k < arc.length; k++)
    dist.push(dist[k - 1] + Math.hypot(arc[k][0] - arc[k - 1][0], arc[k][1] - arc[k - 1][1]));
  const at = (frac: number): Point => {
    const d = frac * dist.at(-1)!;
    const i = Math.max(
      1,
      dist.findIndex((x) => x >= d),
    );
    const t = (d - dist[i - 1]) / (dist[i] - dist[i - 1]);
    return [arc[i - 1][0] * (1 - t) + arc[i][0] * t, arc[i - 1][1] * (1 - t) + arc[i][1] * t];
  };
  for (let i = 0; i < 13; i++) colonnade(wall(m, at(i / 13), at((i + 1) / 13)), i, true, i < 4);
  const front = [a, nearest(45.02, 147.84)];
  const point = (k: number): Point => [
    front[1][0] + k * (front[0][0] - front[1][0]),
    front[1][1] + k * (front[0][1] - front[1][1]),
  ];
  for (let i = 0; i < 21; i++) colonnade(wall(m, point(i / 21), point((i + 1) / 21)), i, false, i === 5);
  gate(group, m);
}

// The shared v005 entrance renderer draws the moving door and lintel.
function portal(f: Wall, entry?: Entry) {
  if (!entry) return false;
  const dx = f.x - entry.x,
    dz = f.z - entry.z;
  return (
    Math.abs(dx * Math.cos(f.yaw) - dz * Math.sin(f.yaw)) < f.w / 2 + 1.48 &&
    Math.abs(dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw)) < 0.45
  );
}
function library(f: Wall, id: string, top: number, entry?: Entry) {
  const clear = portal(f, entry);
  const { face: v, w } = f;
  const black = 0x1e262c;
  if (id === 'b127091' || id === 'b127092') {
    const n = Math.ceil(w / 2.05);
    for (let i = 0; i < n; i++) {
      const x = (i / n - 0.5) * w;
      v.box(0x465f72, x + w / (2 * n), top / 2, 0.038, w / n, top, 0.065, 'window');
      v.box(black, x, (top + (clear ? 4 : 0)) / 2, 0.133, 0.13, top - (clear ? 4 : 0), 0.17);
      for (let k = clear ? 1 : 0; k < 7; k++) {
        v.box(
          0x49545d,
          x + w / (2 * n),
          k * 5 + 2.5,
          0.148,
          0.065,
          Math.hypot(w / n, 5),
          0.061,
          'brass',
          0,
          0,
          (k % 2 ? -1 : 1) * Math.atan2(w / n, 5),
        );
      }
    }
    for (let k = clear ? 2 : 0; k <= 14; k++) v.box(black, 0, k * 2.5, 0.114, w, 0.118, 0.24);
    return;
  }
  if (w < 2) return;
  const levels = top > 30 ? 9 : 3;
  for (let i = 0; i <= levels; i++) {
    v.box(0xa7a49d, 0, (i * top) / levels, 0.026, w, 0.055, 0.05);
    if ((i === 0 && !clear) || i === levels - 1 || (i === levels - 2 && top > 30)) {
      v.box(0x354451, 0, (i * top) / levels + 1.76, 0.049, w - 0.2, 1.53, 0.068, 'window');
      for (let k = 0; k < w / 1.36; k++)
        v.box(black, k * 1.36 - w / 2 + 0.12, (i * top) / levels + 1.76, 0.09, 0.048, 1.54, 0.085);
    }
  }
  for (let x = -w / 2; x < w / 2; x += 3.7) v.box(0xb8b6b2, x, top * 0.5, 0.019, 0.042, top, 0.037);
}

function academic(f: Wall, kind: Style, h: number, entry?: Entry) {
  const { face: v, w } = f;
  const modern = kind === 'science' || kind === 'hall';
  const residential = kind === 'residence',
    book = kind === 'library',
    garage = kind === 'garage';
  const count = Math.max(1, Math.round(w / (garage ? 7.2 : book ? 2.9 : modern ? 1.82 : 3.68)));
  const levels = Math.max(1, Math.round(h / (garage ? 3.21 : residential ? 3.6 : 4.29)));
  const width = w / count,
    floor = h / levels;
  for (let k = 0; k < levels; k++) {
    const y = (k + 0.5) * floor;
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5) * width - w / 2;
      if (
        !k &&
        entry &&
        Math.hypot(f.x + x * Math.cos(f.yaw) - entry.x, f.z - x * Math.sin(f.yaw) - entry.z) <
          width / 2 + 1.45
      )
        continue;
      const ww = width * (book ? 0.44 : modern || garage ? 0.986 : residential ? 0.56 : 0.69),
        wh = floor * (book ? 0.83 : modern ? 0.84 : garage ? 0.65 : 0.59);
      if (garage) v.box(0x282e31, x, y, 0.069, ww, wh, 0.09);
      else v.box(glazes[(i + 3 * k) % glazes.length], x, y, 0.043, ww, wh, 0.068, 'window');
      v.box(modern ? aluminum : iron, x - ww / 2, y, 0.085, 0.079, wh, 0.109, 'brass');
      if (!garage) v.box(iron, x, y + (modern ? 0.26 : 0.08) * floor, 0.092, ww, 0.05, 0.1, 'brass');
      if (modern && i % 3 === 1) v.box(0xa3b3ba, x - ww / 2, y, 0.27, 0.17, floor, 0.45, 'brass', 0.23);
      if (residential && (i * 7 + k * 13) % 8 < 3)
        v.box(i % 2 ? 0x2174a1 : 0x4b899d, x + ww * 0.68, y, 0.1, 0.47, wh, 0.11, 'brass');
    }
    if (k || !portal(f, entry))
      v.box(
        garage ? 0xb4b2ae : modern ? 0x85959d : book ? 0x773d2e : 0x66534b,
        0,
        k * floor + 0.18,
        0.091,
        w,
        garage ? 0.42 : 0.16,
        0.22,
      );
  }
  v.box(aluminum, 0, h, 0.04, w, 0.29, 0.4);
}

const names: Record<string, string> = {
  'umb-university-hall': 'UNIVERSITY HALL',
  'umb-isc': 'INTEGRATED SCIENCES',
  'umb-west-garage': 'WEST GARAGE',
  'umb-residence-east': 'RESIDENCE HALL EAST',
  'umb-residence-west': 'RESIDENCE HALL WEST',
  'umb-emk': 'EDWARD M. KENNEDY INSTITUTE',
  b126979: 'HEALEY LIBRARY',
  b127615: 'WHEATLEY HALL',
  b125717: 'CLARK ATHLETIC CENTER',
  b127000: 'McCORMACK HALL',
  b23225: 'MASSACHUSETTS ARCHIVES',
  b127613: 'QUINN ADMINISTRATION',
};
const stone: Record<Style, number> = {
  center: 0xcfcac0,
  kennedy: 0xe2e2da,
  hall: 0x777d85,
  institute: 0xd4d2c6,
  garage: 0xa29e96,
  residence: 0xc6c4ba,
  science: 0x879599,
  library: 0x974f3c,
  brick: 0x904639,
  archive: 0xaa654a,
};

function mass(group: T.Group, batch: Batch, b: Building, entry?: Entry, bottom = 0) {
  const path = b.path.slice(),
    top = height(b),
    kind = sites[b.id];
  if (T.ShapeUtils.area(path.map((p) => new T.Vector2(...p))) > 0) path.reverse();
  const shape = new T.Shape(path.map((p) => new T.Vector2(p[0], -p[1])));
  const slab = new T.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, top, 0);
  const roof = new T.Mesh(slab, new T.MeshStandardMaterial({ color: 0x817b73, roughness: 0.88 }));
  roof.castShadow = roof.receiveShadow = true;
  group.add(roof);
  let longest: Wall | undefined;
  for (let i = 0; i < path.length; i++) {
    const f = wall(batch, path[i], path[(i + 1) % path.length]);
    if (f.w < 0.02) continue;
    const { face: v, w } = f;
    if (!longest || w > longest.w) longest = f;
    if ((kind === 'brick' || kind === 'library' || kind === 'archive') && w > 1) {
      v.wall(stone[kind], 0, (top + bottom) * 0.5, -0.106, w, top - bottom, 0.212);
    } else {
      v.box(stone[kind], 0, (top + bottom) * 0.5, -0.091, w, top - bottom, 0.182);
    }
    if (kind === 'kennedy') library(f, b.id, top, entry);
    else if (kind === 'center') {
      if (b.id !== 'b126999' && w > 2) academic(f, 'hall', top, entry);
      else if (b.id === 'b127544' && f.z < 134 && w < 2.5 && Math.sin(f.yaw) < 0) {
        for (let k = 0; k < 5; k++)
          v.box(glazes[k], 0, k * 4.5 + 2.18, 0.073, w * 0.74, 3.4, 0.096, 'window');
      }
    } else if (w > 1.9) academic(f, kind, top, entry);
  }
  if (b.id === 'b126999') center(group, batch, b);
  if (b.id === 'b127087') {
    const f = wall(batch, [325.17, -226.54], [369.25, -230.39]);
    label(group, f, 'JOHN F. KENNEDY PRESIDENTIAL LIBRARY AND MUSEUM', 25.2, 5.1, 0.37, 1.22);
    f.face.box(shell, 0, 3.87, 1.5, 25.7, 0.52, 3);
    for (let i = -2; i <= 2; i++) {
      if (portal(f, entry) && Math.abs(i) < 2) continue;
      f.face.box(0x526774, i * 2.2, 1.78, 0.21, 2.05, 3.53, 0.064, 'window');
      f.face.box(iron, i * 2.2, 1.74, 0.265, 0.055, 3.46, 0.08);
      for (const dir of [-1, 1])
        f.face.box(aluminum, i * 2.2 + dir * 0.11, 1.18, 0.33, 0.027, 0.59, 0.067, 'brass');
    }
  }
  if (longest && names[b.id] && longest.w > 6) {
    const w = Math.min(15, longest.w * 0.82);
    const f = longest;
    label(group, f, names[b.id], w, 4.98, 0.68, 1.02);
    f.face.box(blue, 0, 4.09, 1.42, w + 0.18, 0.35, 2.88, 'brass');
    if (!portal(f, entry))
      for (let i = -2; i <= 2; i++) f.face.box(0x445d75, i * 0.99, 1.88, 0.24, 0.929, 3.74, 0.065, 'window');
  }
}

// Keep each landmark's matrices together to let Three cull the rest
// of campus, including offscreen shadow casters.
export function buildLandmarks(
  buildings: Building[],
  entries: Entry[],
  paint: Paint,
  survey?: (building: Building, entry?: Entry) => { floor: number; bottom: number },
) {
  const parent = new T.Group(),
    finishes: (T.MeshStandardMaterial | T.MeshBasicMaterial)[] = [];
  const doors = new Map(entries.map((e) => [e.buildingId, e]));
  const blocks = new Map<string, { batch: Batch; group: T.Group }>();
  for (const b of buildings) {
    const key = sites[b.id] === 'kennedy' || sites[b.id] === 'center' ? sites[b.id] : b.id;
    const entry = doors.get(b.id);
    const grade = survey?.(b, entry);
    if (!blocks.has(key)) {
      const group = new T.Group();
      group.position.y = grade?.floor ?? 0;
      blocks.set(key, { batch: new Batch(), group });
    }
    const { batch, group } = blocks.get(key)!;
    mass(group, batch, b, entry, grade ? Math.min(0, grade.bottom - group.position.y) : 0);
  }
  const sections = [];
  for (const { batch, group } of blocks.values()) {
    for (const mesh of group.children) if (mesh instanceof T.Mesh) finishes.push(mesh.material);
    group.add(batch.finish(paint));
    parent.add(group);
    const bounds = new T.Box3().setFromObject(group);
    sections.push({ group, bounds });
  }
  return {
    parent,
    sections,
    dispose() {
      for (const finish of finishes) {
        finish.map?.dispose();
        finish.dispose();
      }
    },
  };
}
