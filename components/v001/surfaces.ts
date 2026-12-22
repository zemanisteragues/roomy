import * as T from 'three';
import { seeded } from './furniture/materials';

type Surface = 'boards' | 'brick' | 'rug' | 'plaster' | 'paving';

// Tile joins, grain and edge occlusion are in world units. A single albedo
// map per surface avoids a separate draw call for every board or brick.
export function surface(kind: Surface, width: number, depth: number, base: string) {
  const rng = seeded(kind + base);
  const canvas = document.createElement('canvas');
  const w = (canvas.width = kind === 'plaster' ? 768 : 1536);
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
      const origin = i < 2 ? 0 : length,
        end = origin + (i < 2 ? 1 : -1) * length * 0.12;
      const gradient = vertical
        ? ctx.createLinearGradient(0, origin, 0, end)
        : ctx.createLinearGradient(origin, 0, end, 0);
      gradient.addColorStop(0, '#29191385');
      gradient.addColorStop(0.18, '#2919132c');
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
