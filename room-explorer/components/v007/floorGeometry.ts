import * as T from 'three';
import { seeded } from '../v001/furniture/materials';

export type FloorFinish = {
  material: 'oak' | 'walnut' | 'parquet' | 'tile';
  rug: 'woven' | 'border' | 'stripe';
  tint: string;
};

// Floor-local XY maps to world X,-Z. Keep a second UV set for room-scale
// occlusion, independent of each plank's orientation and grain.
export function floorGeometry(w: number, d: number, kind: FloorFinish['material']) {
  if (kind === 'oak' || kind === 'walnut') {
    const plane = new T.PlaneGeometry(w, d);
    const uv = plane.getAttribute('uv');
    plane.setAttribute('uv1', uv.clone());
    // The 1.7 m scan contains eight courses. Run them down the longest
    // axis and give light strip flooring a narrower face than dark planks.
    const across = kind === 'oak' ? 1.16 : 1.7;
    for (let i = 0; i < uv.count; i++) {
      const x = w * uv.getX(i),
        y = d * uv.getY(i);
      if (w >= d) uv.setXY(i, x / 1.7, y / across);
      else uv.setXY(i, y / 1.7, -x / across);
    }
    return plane;
  }

  // Form the joints in one indexed mesh. Each piece has a bevel with
  // darkened edges. Clip the courses at the room perimeter before beveling.
  const stone = kind === 'tile';
  const pos: number[] = [],
    color: number[] = [],
    uv: number[] = [],
    ao: number[] = [],
    indices: number[] = [];
  const random = seeded(kind);
  const pitch = stone ? 0.61 : 0.15;
  const cols = Math.ceil(w / pitch),
    rows = Math.ceil(d / pitch);
  const left = (w - pitch * cols) / 2,
    bottom = (d - pitch * rows) / 2;
  function lay(i: number, j: number, vertical: boolean) {
    const x = left + i * pitch,
      y = bottom + j * pitch;
    const l = Math.max(0, x),
      b = Math.max(0, y);
    const r = Math.min(w, x + pitch * (stone || vertical ? 1 : 4));
    const t = Math.min(d, y + pitch * (stone || !vertical ? 1 : 4));
    if (r - l < 1e-6 || t - b < 1e-6) return;
    const inset = Math.min(stone ? 0.0038 : 0.0019, (r - l) / 3, (t - b) / 3);
    const value = 1 + (random() - 0.5) * (stone ? 0.09 : 0.29);
    // Sample clear stretches of the scanned boards so a parquet finger
    // never contains a second seam. Alternate the grain by rotating UVs.
    const [u0, v0] = stone
      ? [random(), random()]
      : [
          [0.08, 0.125],
          [0.38, 0.25],
          [0.05, 0.375],
          [0.48, 0.5],
          [0.04, 0.625],
          [0.38, 0.75],
          [0.12, 0.875],
        ][Math.floor(random() * 7)];
    const origin = u0 + random() * 0.13;
    const first = pos.length / 3;
    for (const edge of [0, inset]) {
      for (const [a, c] of [
        [l + edge, b + edge],
        [r - edge, b + edge],
        [r - edge, t - edge],
        [l + edge, t - edge],
      ]) {
        pos.push(a - w / 2, c - d / 2, edge * 0.36);
        ao.push(a / w, c / d);
        const brightness = edge ? value : 0.39;
        color.push(brightness, brightness, brightness);
        const u = (a - x) / pitch,
          v = (c - y) / pitch;
        if (stone) uv.push(origin + u * 0.81, v0 + v * 0.81);
        else uv.push(origin + 0.088 * (vertical ? v : u), v0 + 0.092 * (vertical ? 0.5 - u : v - 0.5));
      }
    }
    for (let k = 0; k < 4; k++) {
      const p = first + k,
        q = first + ((k + 1) % 4);
      indices.push(p, q, q + 4, p, q + 4, p + 4);
    }
    indices.push(first + 4, first + 5, first + 6, first + 4, first + 6, first + 7);
  }
  if (stone) {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) lay(i, j, false);
  } else {
    // Herringbone. Each diagonal of eight cells alternates a four-cell
    // horizontal board and a vertical board pointing away from its tail.
    for (let j = -3; j < rows; j++) {
      for (let i = -3; i <= cols; i++) {
        if ((i - j) % 8 !== 0) continue;
        lay(i, j, false);
        lay(i - 1, j, true);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('uv1', new T.Float32BufferAttribute(ao, 2));
  geometry.computeVertexNormals();
  return geometry;
}
