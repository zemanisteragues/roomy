import * as T from 'three';
import type { RoomObject } from '../../../lib/v001/types';
import { Pieces, edges, mix, tau, tone, type Tint, type Vec } from './geometry';

const brass = 0xb58d59,
  black = 0x332826,
  oak = 0x8b5a3a;

function foliage(p: Pieces, x: number, y: number, z: number, width: number, h: number, small = false) {
  // Each leaf is a folded, arching strip with a light strip along its midrib.
  const n = small ? 13 : 38;
  for (let i = 0; i < n; i++) {
    const angle = 2.39996 * i;
    const s = Math.sin(angle),
      c = Math.cos(angle);
    const stage = (i + 0.5) / n;
    const reach = width * (0.11 + 0.39 * Math.sqrt(stage)) * (0.82 + p.random() * 0.18);
    const high = h * (1 - 0.62 * stage) * (0.86 + p.random() * 0.14);
    const start: Vec = [x + s * reach * 0.28, y + high * 0.6, z + c * reach * 0.28];
    p.rod(
      'paint',
      0x48552b,
      [x + s * width * 0.032, y, z + c * width * 0.032],
      start,
      small ? 0.0014 : 0.0045,
      small ? 0.001 : 0.003,
      5,
    );
    const g = new T.PlaneGeometry(1, 1, 4, 9);
    const pos = g.attributes.position;
    const rgb = new Float32Array(pos.count * 3);
    const tint = mix(0x193c29, 0x829840, p.random() * 0.65);
    const span = width * (small ? 0.052 : 0.105) * (0.63 + p.random() * 0.37);
    for (let k = 0; k < pos.count; k++) {
      const u = pos.getX(k) * 2,
        v = pos.getY(k) + 0.5;
      const half = span * Math.pow(Math.max(0.002, Math.sin(Math.PI * v)), 0.72) * (1.2 - 0.53 * v);
      const d = reach * v * 0.72;
      const dy = high * 0.38 * Math.sin(v * 1.9) - h * stage * 0.19 * v * v + Math.abs(u) * half * 0.22;
      const offset = half * u * Math.cos(v * 0.72);
      pos.setXYZ(
        k,
        start[0] + d * s + c * offset,
        start[1] + dy + half * u * Math.sin(v * 0.72),
        start[2] + d * c - s * offset,
      );
      const intensity = (0.67 + v * 0.48) * (u === 0 ? 1.22 : 1);
      rgb[3 * k] = tint.r * intensity;
      rgb[3 * k + 1] = tint.g * intensity;
      rgb[3 * k + 2] = tint.b * intensity;
    }
    g.computeVertexNormals();
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    p.add('leaf', 0xffffff, g);
  }
}

function vessel(p: Pieces, x: number, y: number, z: number, r: number, h: number, color: Tint) {
  p.lathe(
    'paint',
    color,
    [x, y, z],
    [
      [0, 0],
      [0.52 * r, 0],
      [0.68 * r, 0.02 * h],
      [0.96 * r, 0.2 * h],
      [r, 0.41 * h],
      [0.95 * r, 0.54 * h],
      [0.72 * r, 0.72 * h],
      [0.39 * r, 0.85 * h],
      [0.31 * r, 0.93 * h],
      [0.31 * r, h],
      [0.245 * r, h],
      [0.22 * r, h * 0.74],
      [0, 0.74 * h],
    ],
  );
}

export function plant(p: Pieces, item: RoomObject) {
  const { height: h, width: w, depth: d, color } = item;
  if (item.style === 'arrangement') {
    const size = Math.min(w, d);
    const vaseHeight = h * 0.43;
    vessel(p, 0, 0, 0, size * 0.215, vaseHeight, mix(color, 0x93aeb5, 0.42));
    foliage(p, 0, vaseHeight * 0.91, 0, size * 0.94, h - vaseHeight * 0.91, true);
    p.contact(0, 0, size * 0.4, size * 0.4, 0.4, true, 0.002);
    return;
  }
  const r = Math.min(w, d) * 0.263,
    pot = Math.min(h * 0.35, r * 1.96);
  if (item.label === 'vase') {
    vessel(p, 0, 0, 0, Math.min(w, d) * 0.5, h, color);
    p.contact(0, 0, w, d, 0.49, true);
    return;
  }
  p.lathe(
    'stone',
    0xe3d3b9,
    [0, 0, 0],
    [
      [0, 0],
      [r * 0.62, 0],
      [r * 0.72, pot * 0.034],
      [r * 0.87, pot * 0.18],
      [r * 0.95, pot * 0.41],
      [r, pot * 0.97],
      [r * 0.99, pot],
      [r * 0.89, pot],
      [r * 0.88, 0.93 * pot],
      [0, pot * 0.93],
    ],
  );
  p.rod('paint', 0x31201a, [0, pot * 0.93, 0], [0, pot * 0.947, 0], r * 0.89, r * 0.89, 36);
  p.contact(0, 0, r * 2.1, r * 2.1, 0.52, true);
  foliage(p, 0, pot * 0.94, 0, Math.min(w, d), h - pot * 0.94);
}

export function table(p: Pieces, item: RoomObject) {
  const { width: w, depth: d, height: h } = item;
  const radius = w / 2;
  const top = Math.min(0.062, h * 0.12);
  if (item.style === 'island') {
    // Set the carcass back from the seating side. Leave room under the lip
    // for the stools and recess the kick plate under the doors.
    const face = mix(item.color, 0xe7e3d8, 0.23);
    const width = w - 0.08;
    const count = Math.max(1, Math.round(width / 0.51));
    const pitch = width / count;
    const base = h - top;
    p.box('stone', mix(item.color, 0xfaf3e5, 0.72), [0, h - top / 2, 0], [w, top, d], 0.007);
    p.box('paint', tone(face, 0.33), [0, 0.047, -d * 0.09], [width - 0.06, 0.094, d * 0.61]);
    p.box('paint', tone(face, 0.62), [0, (base + 0.094) / 2, -d * 0.09], [width, base - 0.094, d * 0.72]);
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5 - count / 2) * pitch;
      p.box(
        'paint',
        face,
        [x, (base + 0.081) / 2, d * 0.27 + 0.01],
        [pitch - 0.005, base - 0.117, 0.02],
        0.003,
      );
      p.rod(
        'brass',
        black,
        [x - 0.074, base - 0.08, d * 0.27 + 0.024],
        [x + 0.074, base - 0.08, d * 0.27 + 0.024],
        0.006,
      );
    }
    p.contact(0, -d * 0.09, width, d * 0.73, 0.43);
    return;
  }
  const stone =
    item.style === 'stone' || (item.shape === 'ellipse' && item.style !== 'glass' && item.style !== 'wood');
  const glass = item.style === 'glass';
  const surface = stone ? mix(item.color, 0xf5e8cf, 0.34) : glass ? 0x83afaf : mix(item.color, oak, 0.51);
  if (item.shape === 'ellipse') {
    const slab = p.lathe(
      glass ? 'glass' : stone ? 'stone' : 'timber',
      surface,
      [0, h, 0],
      [
        [0, -top],
        [radius * 0.95, -top],
        [radius * 0.994, -top * 0.59],
        [radius, -top * 0.17],
        [radius * 0.99, 0],
        [0, 0],
      ],
      d / w,
      72,
    );
    // Planar UVs run the grain right across the centre of the tabletop.
    const { position, uv } = slab.attributes;
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, position.getX(i) / w + 0.5, position.getZ(i) / d + 0.5);
    }
    if (glass) {
      p.lathe(
        'brass',
        0x303137,
        [0, 0, 0],
        [
          [0, 0],
          [radius * 0.7, 0.012],
          [radius * 0.7, 0.031],
          [0, 0.031],
        ],
        d / w,
      );
      for (let i = 0; i < 4; i++) {
        const x = Math.cos((i * tau) / 4) * radius * 0.665,
          z = Math.sin((i * tau) / 4) * d * 0.332;
        p.rod('brass', brass, [x, 0.018, z], [x, h - top, z], 0.012);
      }
    } else {
      p.lathe(
        'timber',
        tone(oak, 0.55),
        [0, 0, 0],
        [
          [0, 0],
          [radius * 0.63, 0],
          [radius * 0.637, 0.018],
          [radius * 0.56, h - top - 0.026],
          [radius * 0.65, h - top],
          [0, h - top],
        ],
        d / w,
        56,
      );
      for (let i = 0; i < 44; i++) {
        const x = radius * 0.62 * Math.sin((i * tau) / 44),
          z = d * 0.31 * Math.cos((i * tau) / 44);
        p.rod(
          'timber',
          tone(oak, 0.66 + p.random() * 0.19),
          [x, 0.018, z],
          [x * 0.89, h - top - 0.011, z * 0.89],
          0.014,
          0.014,
          6,
        );
      }
    }
    p.contact(0, 0, w * 0.81, d * 0.81, 0.49, true);
  } else {
    const isBench = item.label === 'bench';
    p.box(isBench ? 'linen' : stone ? 'stone' : 'timber', surface, [0, h - top * 0.5, 0], [w, top, d], 0.021);
    for (const a of edges)
      for (const b of edges) {
        const x = w * 0.4 * a,
          z = d * 0.382 * b;
        // Flat feet keep the angled ends of the legs above the floor.
        p.rod('paint', black, [x, 0, z], [x, 0.012, z], 0.019);
        p.rod('timber', tone(oak, 0.61), [x, 0.009, z], [x * 0.87, h - top, z * 0.9], 0.021, 0.039);
        p.contact(x, z, 0.165, 0.165, 0.45, true);
      }
    p.contact(0, 0, w * 0.94, d * 0.91, 0.255);
  }
  // Other tabletop items come from their own detections and support heights.
  if (item.style === 'workstation') {
    p.box('paint', 0x656963, [0, h + 0.012, 0], [0.4, 0.023, 0.265], 0.006);
    p.box('paint', 0x222529, [0, h + 0.024, -0.026], [0.35, 0.004, 0.156], 0.002);
    p.box('paint', 0x27292d, [0, h + 0.15, -0.14], [0.4, 0.26, 0.014], 0.005, [-0.13, 0, 0]);
    p.box('screen', 0x264052, [0, h + 0.15, -0.13], [0.38, 0.237, 0.004], 0.002, [-0.13, 0, 0]);
  }
}

// A compact screen directly in front of a chair can be a monitor. Keep the
// original classification, measured footprint and collision box for review.
export function workstation(item: RoomObject, objects: readonly RoomObject[]) {
  if (
    item.label !== 'tv' ||
    item.style === 'mounted' ||
    item.base ||
    item.width < 0.55 ||
    item.width > 0.95 ||
    item.height < 1.12 ||
    item.depth < 0.28
  )
    return false;
  const s = Math.sin(item.yaw),
    c = Math.cos(item.yaw);
  const nearby = (o: RoomObject) => {
    const x = o.x - item.x,
      z = o.z - item.z;
    const front = x * s + z * c;
    return front > 0 && front < 1.6 && Math.abs(c * x - s * z) < item.width / 2 + 0.16;
  };
  return (
    objects.some((o) => o.label === 'chair' && nearby(o)) &&
    !objects.some((o) => ['table', 'desk', 'sofa'].includes(o.label) && nearby(o))
  );
}

export function monitorDesk(p: Pieces, { width: w, height: h, depth: d }: RoomObject) {
  const top = 0.755,
    wood = 0x766253,
    frame = 0x2d3132;
  p.contact(0, 0, w, d, 0.23);
  p.box('timber', wood, [0, top - 0.018, 0], [w, 0.036, d], 0.005);
  for (const side of edges) {
    const x = side * (w / 2 - 0.036);
    for (const end of edges)
      p.box('paint', frame, [x, 0.36, end * (d / 2 - 0.034)], [0.032, 0.72, 0.032], 0.004);
    p.box('paint', frame, [x, 0.035, 0], [0.031, 0.031, d - 0.054]);
  }
  const z = -d * 0.23;
  const tw = Math.min(w * 0.86, 0.7, ((h - top - 0.058) * 16) / 9),
    th = (tw * 9) / 16;
  p.box('paint', frame, [0, top + 0.008, z], [0.23, 0.016, 0.12], 0.005);
  p.box('paint', frame, [0, (h - th + top) / 2, z], [0.04, h - th - top, 0.034]);
  p.box('paint', 0x181b1d, [0, h - th / 2, z], [tw, th, 0.032], 0.009);
  p.box('screen', 0x17212b, [0, h - th / 2, z + 0.017], [tw - 0.016, th - 0.02, 0.004], 0.002);
  p.box('paint', 0x20272a, [-0.04, top + 0.009, d * 0.23], [0.33, 0.018, 0.11], 0.004);
  for (let row = 0; row < 4; row++)
    p.box('paint', 0x454b4c, [-0.04, top + 0.019, d * 0.23 + 0.023 * (row - 1.5)], [0.315, 0.004, 0.017]);
  p.box('paint', 0x292e33, [0.2, top + 0.014, d * 0.22], [0.056, 0.028, 0.092], 0.013);
}

export function storage(
  p: Pieces,
  item: RoomObject,
  kitchen?: { finish: 'timber' | 'paint'; color: string },
) {
  const { width: w, depth: d, height: h, color } = item;
  const tv = item.label === 'tv',
    floating = tv && item.style === 'mounted';
  const bodyColor = kitchen ? new T.Color(kitchen.color) : mix(oak, color, 0.33);
  const finish = kitchen?.finish ?? 'timber';
  const top = tv ? h * 0.36 : h;
  const doors = Math.max(1, Math.round(w / 0.52));
  if (!floating) {
    p.contact(0, 0, w, d, 0.38);
    p.box(finish, tone(bodyColor, 0.35), [0, 0.058, 0], [w * 0.925, 0.116, d * 0.8], 0.005);
    p.box(finish, tone(bodyColor, 0.73), [0, (top + 0.056) / 2, 0], [w, top - 0.116, d * 0.955], 0.007);
    const span = w / doors;
    for (let i = 0; i < doors; i++) {
      const x = (i + 0.5) * span - w / 2;
      p.box(
        finish,
        tone(bodyColor, 0.88 + p.random() * 0.17),
        [x, (top + 0.083) / 2, 0.48 * d],
        [span - 0.006, top - 0.135, 0.029],
        0.004,
      );
      if (kitchen)
        p.box(
          'brass',
          kitchen.finish === 'paint' ? 0x8e8881 : 0xab9573,
          [x, top - 0.09, d * 0.48 + 0.022],
          [Math.min(0.18, span * 0.65), 0.012, 0.015],
          0.003,
        );
      else p.rod('brass', brass, [x, top - 0.09, d * 0.48 + 0.015], [x, top - 0.09, d * 0.48 + 0.043], 0.012);
    }
    p.box(
      kitchen && top < 1.2 ? 'stone' : finish,
      kitchen && top < 1.2 ? 0xe5ded3 : bodyColor,
      [0, top - 0.015, 0],
      [w + 0.008, 0.03, d + 0.02],
    );
  }
  if (tv) {
    const tw = w * (floating ? 1 : 0.85),
      th = Math.min(h - top - 0.033, tw * 0.5625);
    const y = h - th / 2,
      z = floating ? 0 : -d * 0.17;
    if (!floating)
      for (const side of edges) {
        const x = side * 0.355 * tw;
        p.rod('brass', black, [x, top, 0.22 * d], [x, h - th + 0.02, z], 0.01);
      }
    p.box('paint', 0x171718, [0, y, z], [tw, th, 0.055], 0.012);
    p.box('screen', 0x131922, [0, y, z + 0.027], [tw - 0.024, th - 0.024, 0.006], 0.002);
  }
}

export function framedPanel(p: Pieces, item: RoomObject) {
  const { width: w, height: h, depth: d } = item;
  const trim = Math.min(0.024, 0.045 * Math.min(w, h));
  const mirror = item.label === 'mirror';
  const rail = mirror ? 'brass' : 'timber';
  const tint = mirror ? 0x9f9283 : tone(oak, 0.38);
  // Reserve the front face for the projected photo detail.
  p.box(
    mirror ? 'screen' : 'paint',
    mirror ? 0xadbfc8 : item.color,
    [0, h / 2, -0.08 * d],
    [w - trim, h - trim, d * 0.84],
    0.001,
  );
  for (const side of edges) {
    p.box(rail, tint, [(side * (w - trim)) / 2, h / 2, 0], [trim, h, d], 0.002);
    p.box(rail, tint, [0, (h + side * (h - trim)) / 2, 0], [w - 2 * trim, trim, d], 0.002);
  }
}
