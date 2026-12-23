import * as T from 'three';
import type { RoomObject } from '../../../lib/v001/types';
import { Pieces, clamp, edges, mix, tone, type Tint, type Vec } from './geometry';

const oak = 0x70503a,
  trim = 0x34302c;

function piping(
  parts: Pieces,
  tint: Tint,
  pos: Vec,
  size: Vec,
  r: number,
  back = false,
  rot: Vec = [0, 0, 0],
) {
  // A welt follows the rounded edge where the cushion top meets the side boxing.
  if (parts.realistic) r = Math.min(r, 0.47 * Math.min(...size));
  const halfW = size[0] / 2 - r;
  const halfH = (back ? size[1] : size[2]) / 2 - r;
  const above = (back ? size[2] : size[1]) / 2 - r;
  const corner = (parts.realistic ? 0.76 : 0.84) * r;
  const points: T.Vector3[] = [];
  for (let i = 0; i < 4; i++) {
    const cx = i === 0 || i === 3 ? halfW : -halfW,
      cy = i < 2 ? halfH : -halfH;
    for (let j = 0; j < 5; j++) {
      const angle = (Math.PI * (i + j / 4)) / 2;
      const x = cx + corner * Math.cos(angle),
        y = cy + corner * Math.sin(angle);
      const h = above + r * (parts.realistic ? 0.68 : 0.69);
      points.push(back ? new T.Vector3(x, y, h) : new T.Vector3(x, h, y));
    }
    // Constrain the spline on straight runs so the bead stays on the fabric.
    const end = points[points.length - 1];
    const along = i % 2 === 0 ? 'x' : back ? 'y' : 'z';
    const half = i % 2 === 0 ? halfW : halfH;
    const steps = Math.max(2, Math.ceil((2 * half) / 0.045));
    for (let j = 1; j < steps; j++) {
      const point = end.clone();
      point[along] *= 1 - (2 * j) / steps;
      points.push(point);
    }
  }
  const path = new T.CatmullRomCurve3(points, true);
  const g = new T.TubeGeometry(path, 76, 0.0031, 5, true);
  parts.add('linen', tint, g, pos, rot);
}

// Front and rear cloth panels stitched at the perimeter. Compress the centre
// of each edge and gather the cloth near the seam instead of scaling a cube.
function pillow(parts: Pieces, pos: Vec, w: number, h: number, rot: Vec, tint: Tint, stripe = false) {
  const segments = 18;
  const phase = parts.random() * 6;
  const point = (x: number, y: number, side: number): Vec => {
    const u = 1 - x * x,
      v = 1 - y * y;
    const puff = Math.max(0, u * v) ** 0.58;
    const crease =
      0.026 *
      (Math.sin(x * 20 + phase + y * 5) * Math.exp(-v * 5) +
        Math.cos(y * 17 + phase - x * 6) * Math.exp(-u * 5));
    const shaping = 0.013 * Math.sin(y * 4 + phase) * v + 0.022 * x * y;
    return [
      w * (x * (0.5 - 0.034 * v) + 0.013 * v * Math.sin(y * 7 + phase)),
      h * (y * (0.5 - 0.045 * u) + 0.009 * Math.cos(phase * 2 + 4 * x) + shaping),
      w * (side * puff * (0.21 + crease) + 0.038 * x * x + 0.021 * Math.cos(phase + y * 3) * u),
    ];
  };
  for (const side of edges) {
    const g = new T.PlaneGeometry(2, 2, segments, segments);
    const { position: p, uv } = g.attributes;
    const rgb = new Float32Array(p.count * 3),
      c = new T.Color(tint);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i);
      p.setXYZ(i, ...point(x, y * side, side));
      const light = clamp(0.92 + y * side * 0.22 - 0.11 * Math.abs(x), 0.46, 1);
      rgb[i * 3] = c.r * light;
      rgb[i * 3 + 1] = c.g * light;
      rgb[i * 3 + 2] = c.b * light;
      uv.setXY(i, x * 0.74 * w + 0.02 * Math.cos(y * 4 + phase), y);
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.computeVertexNormals();
    parts.add(stripe ? 'pinstripe' : 'linen', tint, g, pos, rot);
  }
  const border: T.Vector3[] = [];
  for (let edge = 0; edge < 4; edge++)
    for (let i = 0; i < segments; i++) {
      const q = (i * 2) / segments - 1;
      const [x, y] = [
        [q, -1],
        [1, q],
        [-q, 1],
        [-1, -q],
      ][edge];
      border.push(new T.Vector3(...point(x, y, 1)));
    }
  parts.add(
    'linen',
    tone(tint, 0.74),
    new T.TubeGeometry(new T.CatmullRomCurve3(border, true), 100, 0.003, 5, true),
    pos,
    rot,
  );
}

export function sofa(parts: Pieces, item: RoomObject) {
  const { width: w, height: h, depth: d } = item;
  const curved = parts.radius > 0;
  const base = new T.Color(item.color);
  const cool = base.b > base.r;
  const textile = parts.realistic
    ? mix(base, 0x9c9e9a, 0.08)
    : mix(base, cool ? 0xc3cdd5 : 0xeadcc8, curved ? 0.31 : 0.1);
  const warm = new T.Color(0xa7613c);
  const arm = curved ? 0 : Math.min(0.14 * d, w * 0.154);
  const seatWidth = parts.realistic ? clamp(d * 0.87, 0.47, 0.78) : 0.78;
  const count = Math.max(1, Math.round((w - 2 * arm) / (curved ? 0.92 : seatWidth)));
  const pitch = (w - 2 * arm) / count;
  const seatY = h * 0.472;
  const pillows = curved ? Math.max(1, Math.round(w / 0.71)) : Math.min(2, count);
  const cushion = Math.min(
    curved ? h * 0.5 : h * 0.452,
    d * (parts.realistic ? 0.55 : 0.474),
    (w - 2 * arm) * 0.69,
  );
  const cushionZ = curved ? -0.205 * d : -0.006 * d;
  const cushionXs = Array.from({ length: pillows }, (_, i) =>
    curved ? w * ((i + 0.5) / pillows - 0.5) : (i % 2 === 0 ? -1 : 1) * (w * 0.5 - arm - cushion * 0.61),
  );
  parts.contact(0, 0, w * 0.97, d * 0.98, 0.49);
  if (curved) {
    parts.box('timber', tone(oak, 0.5), [0, 0.101 * h, 0], [w * 0.99, 0.201 * h, d * 0.91], 0.015);
  } else {
    for (const side of edges)
      for (const end of edges) {
        const px = side * (w * 0.48 - 0.036),
          pz = end * d * 0.423;
        parts.rod('timber', trim, [px, 0, pz], [px, 0.13 * h, pz], 0.021, 0.031);
        parts.contact(px, pz, 0.16, 0.16, 0.5, true);
      }
  }
  parts.box('timber', tone(oak, 0.71), [0, 0.142 * h, 0], [w, 0.066 * h, d], 0.011);
  parts.box('linen', tone(textile, 0.73), [0, 0.241 * h, 0], [w, 0.161 * h, d], 0.031);
  parts.box(
    'linen',
    tone(textile, 0.8),
    [0, 0.57 * h, -d * 0.423],
    [w, (curved ? 0.84 : 0.68) * h, 0.155 * d],
    0.045,
  );
  for (const side of edges)
    if (arm) {
      const px = (w - arm) * 0.5 * side;
      parts.box('linen', tone(textile, 0.95), [px, 0.466 * h, d * 0.062], [arm, 0.467 * h, 0.89 * d], 0.042);
    }
  for (let i = 0; i < count; i++) {
    const px = (i - (count - 1) * 0.5) * pitch;
    const hue = tone(textile, 0.94 + 0.09 * parts.random());
    const seat: Vec = [pitch - 0.011, 0.174 * h, d * 0.87];
    const seatPos: Vec = [px, seatY - 0.087 * h, d * 0.077];
    const round = Math.min(0.046, seat[1] * 0.33);
    const seatPanel = parts.box('linen', hue, seatPos, seat, round);
    // Soften the contact at the backrest, outer arms and under loose cushions.
    const { position, color } = seatPanel.attributes;
    for (let k = 0; k < position.count; k++) {
      const x = position.getX(k),
        z = position.getZ(k);
      const behind = clamp((z / d + (curved ? 0.33 : 0.13)) / 0.26, 0, 1);
      const beside = arm ? clamp((w * 0.5 - arm - Math.abs(x)) / 0.155, 0, 1) : 1;
      let light = 0.46 + 0.54 * Math.sqrt(behind * beside);
      for (const cx of cushionXs) {
        const distance =
          ((x - cx) / (cushion * 0.51)) ** 2 + ((z - cushionZ - 0.055) / (cushion * 0.31)) ** 2;
        light *= 1 - 0.55 * Math.exp(-distance);
      }
      color.setXYZ(k, color.getX(k) * light, color.getY(k) * light, color.getZ(k) * light);
    }
    piping(parts, tone(hue, parts.realistic ? 0.57 : 0.72), seatPos, seat, round);
    parts.box('linen', tone(hue, 0.61), [px, 0.316 * h, d * 0.505], [seat[0], 0.014 * h, 0.018], 0.006);
    if (!curved) {
      const pos: Vec = [px, 0.717 * h, -d * 0.243];
      const size: Vec = [pitch - 0.012, 0.553 * h, 0.216 * d];
      const rot: Vec = [-0.155 + parts.random() * 0.025, 0, 0.009 * (parts.random() - 0.5)];
      const rest = parts.box('linen', hue, pos, size, 0.064, rot);
      if (parts.realistic) {
        // Bake the soft shadow at the base and where cushions press together.
        const { position, color } = rest.attributes;
        for (let k = 0; k < position.count; k++) {
          const edge = pitch / 2 - Math.abs(position.getX(k) - px);
          const y = (position.getY(k) - seatY) / size[1];
          const shade = (0.48 + 0.52 * clamp(y * 3, 0, 1)) * (1 - 0.4 * Math.exp(-Math.max(edge, 0) * 38));
          color.setXYZ(k, color.getX(k) * shade, color.getY(k) * shade, color.getZ(k) * shade);
        }
      }
      piping(parts, tone(hue, parts.realistic ? 0.57 : 0.74), pos, size, 0.064, true, rot);
    }
  }
  for (let i = 0; i < pillows; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const tint = curved
      ? [0x95644b, 0xcc9e78, 0x80563e, 0x654336, 0xb7805d][i % 5]
      : side > 0
        ? 0xe6ded1
        : cool
          ? 0x234758
          : warm;
    const angle = curved
      ? (parts.random() - 0.5) * 0.24
      : side * (parts.realistic ? 0.17 + parts.random() * 0.18 : 0.12);
    const linen = mix(textile, side === -1 ? 0xe6dfd1 : 0x91b6bb, 0.72);
    pillow(
      parts,
      [cushionXs[i], seatY + cushion * (curved ? 0.4 : 0.43), cushionZ],
      cushion,
      cushion * (curved ? 0.93 : 1),
      [-0.38, -side * (curved ? 0.03 : 0.31), angle],
      parts.realistic && !curved ? linen : tint,
      !curved && i === 1,
    );
  }
}

export function chair(parts: Pieces, item: RoomObject) {
  if (item.width > 0.72 || item.style === 'lounge') return sofa(parts, item);
  const { width: w, height: h, depth: d, color } = item;
  const stool = item.style === 'stool';
  const y = stool ? h - 0.046 : 0.51 * h;
  for (const a of edges)
    for (const b of edges) {
      parts.rod(
        'timber',
        oak,
        [w * a * 0.43, 0, d * b * 0.445],
        [w * a * 0.315, y, d * b * 0.31],
        0.014,
        0.025,
      );
      parts.contact(w * a * 0.43, d * b * 0.445, 0.115, 0.115, 0.37, true);
    }
  parts.contact(0, 0, w, d, 0.26);
  parts.box('timber', tone(oak, 0.6), [0, y - 0.058, 0], [w * 0.9, 0.061, d * 0.86], 0.028);
  parts.box('linen', color, [0, y, 0], [w, 0.092, d * 0.99], 0.042);
  if (stool) {
    for (const a of edges) {
      parts.rod('timber', oak, [a * w * 0.4, 0.2, -d * 0.4], [a * w * 0.4, 0.2, d * 0.4], 0.013, 0.013);
      parts.rod('timber', oak, [-w * 0.4, 0.2, a * d * 0.4], [w * 0.4, 0.2, a * d * 0.4], 0.013, 0.013);
    }
    return;
  }
  // An upholstered wooden shell curls around the shoulders.
  const back = parts.box('linen', color, [0, 0, 0], [w, h * 0.53, 0.065], 0.03);
  const p = back.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i);
    const u = (2 * x) / w,
      v = (2 * y) / (h * 0.53);
    p.setXYZ(i, x * (0.9 + 0.1 * (1 - v * v)), y - 0.035 * u * u, p.getZ(i) + 0.13 * u * u - 0.105 * y);
  }
  back.computeVertexNormals();
  back.translate(0, 0.743 * h, -0.386 * d);
}

export function bed(parts: Pieces, item: RoomObject) {
  const { width: w, height: h, depth: d, color } = item;
  const white = 0xf3eee3;
  parts.contact(0, 0, w, d, 0.45);
  parts.box('timber', oak, [0, h * 0.155, 0], [w, h * 0.31, d], 0.035);
  parts.box('linen', color, [0, h * 0.5, -0.464 * d], [w, h, 0.075 * d], 0.06);
  parts.box('linen', white, [0, h * 0.363, 0.027 * d], [w, h * 0.185, 0.936 * d], 0.045);
  parts.box('linen', tone(white, 0.88), [0, h * 0.47, 0.15 * d], [w * 1.019, 0.135 * h, 0.716 * d], 0.062);
  parts.box('linen', color, [0, h * 0.542, 0.38 * d], [w * 1.022, 0.052 * h, 0.215 * d], 0.024);
  for (const side of edges)
    pillow(
      parts,
      [side * w * 0.236, h * 0.553, -d * 0.293],
      w * 0.4,
      h * 0.48,
      [-1.1, 0, 0.075 * side],
      white,
    );
}
