import type { Plan } from '../../lib/v001/types';
import * as T from 'three';
import type { RoomFinish } from '../../lib/v007/interiors';
import { seeded } from './furniture/materials';

type Surface = 'boards' | 'brick' | 'rug' | 'plaster' | 'paving';

// Tile joins, grain and edge occlusion are in world units. A single albedo
// map per surface avoids a separate draw call for every board or brick.
export function surface(kind: Surface, width: number, depth: number, base: string, realistic = false) {
  const rng = seeded(kind + base);
  const canvas = document.createElement('canvas');
  const size = kind === 'plaster' ? 768 : 1536;
  const w = (canvas.width = realistic ? Math.min(size, Math.round((size * width) / depth)) : size);
  const h = (canvas.height = Math.round((w * depth) / width));
  const ctx = canvas.getContext('2d')!;
  const colour = new T.Color(base);
  const painted = (brightness: number) => colour.clone().multiplyScalar(brightness).getStyle();
  ctx.fillStyle = painted(0.5);
  ctx.fillRect(0, 0, w, h);
  if (kind === 'brick' || kind === 'boards' || kind === 'paving') {
    const brick = kind === 'brick',
      board = kind === 'boards';
    const rows = Math.round(depth / (brick ? 0.105 : board ? 0.196 : 0.64));
    const rw = (w * (brick ? 0.32 : board ? 1.93 : 0.64)) / width,
      rh = h / rows;
    if (brick) {
      ctx.fillStyle = '#aa8e79';
      ctx.fillRect(0, 0, w, h);
    }
    for (let j = 0; j < rows; j++) {
      const shift = board ? rng() : brick ? (j % 2) * 0.5 : 0;
      for (let i = -1; i < w / rw; i++) {
        const x = (i + shift) * rw,
          y = j * rh,
          d = brick ? 1.65 : 0.85;
        ctx.fillStyle = painted(0.78 + (board ? 0.34 : 0.43) * rng());
        ctx.fillRect(x, y, rw - d, rh - d);
        ctx.fillStyle = '#ffedc647';
        ctx.fillRect(x, y + 0.4, rw - d, 0.85);
        if (!board) continue;
        const knot = x + rw * rng(),
          centre = y + rh * rng(),
          amp = 1 + rng() * 4;
        for (let k = 0; k < rh * 1.8; k++) {
          const yy = y + rh * rng();
          ctx.beginPath();
          ctx.strokeStyle =
            rng() < 0.5
              ? 'rgba(42,21,8,' + (0.06 + rng() * 0.16) + ')'
              : 'rgba(255,231,204,' + (0.04 + rng() * 0.14) + ')';
          ctx.lineWidth = 0.24 + rng() * 0.95;
          for (let a = 0; a <= 64; a++) {
            const xx = x + ((rw - d) * a) / 64;
            const bend =
              amp * Math.sin((xx - x) * 0.024 + yy * 0.06) +
              Math.sign(yy - centre) * Math.exp(-(((xx - knot) / 33) ** 2)) * 5;
            ctx.lineTo(xx, Math.max(y, Math.min(y + rh - 1, yy + bend + rng() * 0.92)));
          }
          ctx.stroke();
        }
      }
    }
  } else {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    if (kind === 'rug') {
      for (const [inset, thickness] of [
        [0.018, 0.016],
        [0.055, 0.004],
        [0.065, 0.004],
        [0.125, 0.009],
        [0.14, 0.003],
      ]) {
        const d = (w * inset) / width;
        ctx.lineWidth = (w * thickness) / width;
        ctx.strokeStyle = '#f0e6d08c';
        ctx.strokeRect(d, d, w - 2 * d, h - 2 * d);
      }
      ctx.strokeStyle = '#f0e6d024';
      ctx.lineWidth = 3;
      for (let i = -h; i < w + h; i += 36) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h * 0.5, h);
        ctx.moveTo(i, 0);
        ctx.lineTo(i - h * 0.5, h);
        ctx.stroke();
      }
    }
  }
  if (kind !== 'rug') {
    for (let i = 0; i < 4; i++) {
      const vertical = i % 2 === 1,
        length = vertical ? h : w;
      const reach = realistic ? 0.34 / (vertical ? depth : width) : 0.12;
      const origin = i < 2 ? 0 : length,
        end = origin + (i < 2 ? 1 : -1) * length * reach;
      const gradient = vertical
        ? ctx.createLinearGradient(0, origin, 0, end)
        : ctx.createLinearGradient(origin, 0, end, 0);
      gradient.addColorStop(0, realistic ? '#3a373351' : '#29191385');
      gradient.addColorStop(0.18, realistic ? '#3a373322' : '#2919132c');
      gradient.addColorStop(1, '#29191300');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    }
  }
  const pixels = ctx.getImageData(0, 0, w, h),
    arr = pixels.data;
  const intensity = kind === 'rug' ? 59 : kind === 'brick' ? 32 : kind === 'plaster' ? 8 : 14;
  for (let i = 0; i < arr.length; i += 4) {
    const noise = (rng() - 0.5) * intensity;
    arr[i] += noise;
    arr[i + 1] += noise;
    arr[i + 2] += noise;
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new T.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

// Profile shadows are baked once at architectural scale. They share the
// wall UVs, so window reveals and moving doorways always stay clear.
function millwork(c: CanvasRenderingContext2D, width: number, height: number, finish: RoomFinish) {
  const { treatment, accent } = finish;
  const random = seeded(treatment + accent);
  if (treatment === 'panel') {
    const top = height - Math.min(1.16, height * 0.39);
    c.fillStyle = accent;
    c.globalAlpha = 0.95;
    c.fillRect(0, top, width, height - top);
    c.globalAlpha = 1;
    const count = Math.max(1, Math.round(width / 0.84));
    const pitch = width / count;
    for (let i = 0; i < count; i++) {
      for (const [offset, line, shade] of [
        [0, 0.024, '#14100e59'],
        [0.01, 0.018, '#ffefdb42'],
        [0.023, 0.008, '#18100e54'],
      ] as const) {
        c.strokeStyle = shade;
        c.lineWidth = line;
        c.strokeRect(
          i * pitch + 0.064 + offset,
          top + 0.119 + offset,
          pitch - 0.128 - offset * 2,
          height - top - 0.305 - offset * 2,
        );
      }
    }
    const rail = c.createLinearGradient(0, top - 0.03, 0, top + 0.091);
    rail.addColorStop(0, '#241c1710');
    rail.addColorStop(0.24, '#241c174c');
    rail.addColorStop(0.27, '#fffff5af');
    rail.addColorStop(0.39, '#ffffff22');
    rail.addColorStop(0.5, '#1816158c');
    rail.addColorStop(0.64, '#ffffff30');
    rail.addColorStop(1, '#21191500');
    c.fillStyle = rail;
    c.fillRect(0, top - 0.03, width, 0.121);
  } else if (treatment === 'slats' || treatment === 'boards') {
    const count = Math.max(1, Math.round(width / (treatment === 'slats' ? 0.065 : 0.174)));
    const pitch = width / count;
    const gap = treatment === 'slats' ? 0.17 : 0.045;
    for (let i = 0; i < count; i++) {
      const x = i * pitch;
      const relief = c.createLinearGradient(x, 0, x + pitch, 0);
      relief.addColorStop(0, '#120f0bb0');
      relief.addColorStop(gap, '#0a050465');
      relief.addColorStop(gap + 0.05, '#ffffff45');
      relief.addColorStop(gap + 0.1, '#ffffff05');
      relief.addColorStop(0.91, '#100e0909');
      relief.addColorStop(1, '#100e0968');
      c.fillStyle = random() > 0.5 ? '#fffff707' : '#1d100912';
      c.fillRect(x, 0, pitch, height);
      c.fillStyle = relief;
      c.fillRect(x, 0, pitch, height);
    }
  }
}

// Resolve wall-space contact once from the oriented furniture bounds. Keep
// the edges of the swatch aligned with the openings cut out by Architecture.
export function plaster(plan: Plan, length: number, x: number, z: number, side: number, finish: RoomFinish) {
  const height = plan.height;
  const feature = side === finish.side;
  const paint = feature && finish.treatment !== 'panel' ? finish.accent : finish.paint;
  const tex = surface(
    feature && finish.treatment === 'brick' ? 'brick' : 'plaster',
    length,
    height,
    paint,
    true,
  );
  const c = tex.image.getContext('2d')!;
  c.scale(c.canvas.width / length, c.canvas.height / height);
  if (feature) millwork(c, length, height, finish);
  const along = (px: number, pz: number) => length / 2 + [px - x, pz - z, x - px, z - pz][side];
  const distance = (px: number, pz: number) => [pz - z, x - px, z - pz, px - x][side];
  function wash(u: number, v: number, rx: number, ry: number, color: string) {
    c.save();
    c.translate(u, v);
    c.scale(rx, ry);
    const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, color);
    shade.addColorStop(1, color.slice(0, 7) + '00');
    c.fillStyle = shade;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  for (const o of plan.windows) {
    // Cool bounce fades on walls perpendicular to a nearby window.
    if (Math.abs(side - o.side) % 2 !== 1) continue;
    const closeness = distance(o.x, o.z) - o.width / 2;
    if (closeness > 2.8) continue;
    wash(along(o.x, o.z), height - o.bottom - o.height / 2, 3.5 - closeness, 2.2, '#e2efff52');
  }
  for (const o of plan.objects) {
    if (!o.solid || o.base || o.arc) continue;
    const a = o.yaw + (side * Math.PI) / 2;
    const cos = Math.abs(Math.cos(a)),
      sin = Math.abs(Math.sin(a));
    const gap = distance(o.x, o.z) - (sin * o.width + cos * o.depth) / 2;
    if (gap > 0.48) continue;
    const span = (cos * o.width + sin * o.depth) * 0.8;
    c.globalAlpha = T.MathUtils.clamp(1 - gap * 2, 0.1, 1);
    wash(along(o.x, o.z), height - o.height * 0.36, span + 0.27, o.height * 0.9 + 0.3, '#493e347a');
  }
  return tex;
}
