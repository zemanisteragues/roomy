import * as T from 'three';
import { seeded } from '../../v001/furniture/materials';

// The three interiors are enclosed. Bake their indirect pools of light into
// the finish maps so the moving outdoor simulation doesn't need extra lights.
type Context = CanvasRenderingContext2D;
export function painted(w: number, h: number, draw: (c: Context, w: number, h: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  draw(c, w, h);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function vignette(c: Context, w: number, h: number, ends: number) {
  for (const vertical of [false, true]) {
    const g = c.createLinearGradient(0, 0, vertical ? 0 : w, vertical ? h : 0);
    g.addColorStop(0, '#27170e93');
    g.addColorStop(ends * 0.5, '#492b1722');
    g.addColorStop(ends, '#5e311000');
    g.addColorStop(1 - ends, '#331f0f00');
    g.addColorStop(1 - ends * 0.5, '#35211327');
    g.addColorStop(1, '#251407ae');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
}

function pool(c: Context, x: number, y: number, w: number, h: number, rgb: string) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, rgb);
  g.addColorStop(1, rgb.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

function grain(c: Context, w: number, h: number, amount: number) {
  const rng = seeded('limestone');
  const image = c.getImageData(0, 0, w, h);
  for (let i = 0; i < image.data.length; i += 4) {
    const delta = (rng() - 0.5) * amount;
    for (let j = 0; j < 3; j++) image.data[i + j] += delta;
  }
  c.putImageData(image, 0, 0);
}

function limestone(c: Context, w: number, h: number) {
  const rng = seeded('travertine');
  c.fillStyle = '#e4d5bc';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 500; i++) {
    const y = rng() * (h + w * 0.35),
      thickness = rng() ** 3 * 19;
    c.strokeStyle = i % 3 === 0 ? '#7753300c' : '#fffcf61c';
    c.lineWidth = 0.4 + thickness;
    c.beginPath();
    for (let x = 0; x <= w; x += 5)
      c.lineTo(
        x,
        y - 0.32 * x + Math.sin(x * 0.013 + y * 0.032) * 11 + 4 * Math.sin(x * 0.03 + y * 0.11) + rng() * 5,
      );
    c.stroke();
  }
}

function floor(c: Context, w: number, h: number) {
  limestone(c, w, h);
  const r = seeded('tiles');
  for (let x = 0; x < w; x += w / 10)
    for (let y = 0; y < h; y += h / 10) {
      c.fillStyle = r() > 0.5 ? '#1e0d0009' : '#fff9e91c';
      c.fillRect(x, y, w / 10, h / 10);
      c.strokeStyle = '#54351754';
      c.lineWidth = 0.85;
      c.strokeRect(x, y, w / 10, h / 10);
    }
  for (const x of [0.1, 0.31, 0.69, 0.9]) {
    c.fillStyle = '#433931';
    c.fillRect(x * w - 6, 0, 12, h);
    c.fillStyle = '#b79151';
    c.fillRect(x * w - 1.6, 0, 3.2, h);
  }
  for (const x of [0.1, 0.9]) {
    for (const y of [0.13, 0.5, 0.87]) pool(c, w * x, h * y, w * 0.21, h * 0.23, '#1a0d068c');
    for (const y of [0.28, 0.71]) pool(c, w * x, h * y, w * 0.15, h * 0.18, '#fff1c896');
  }
  for (const y of [0.18, 0.5, 0.84]) pool(c, w * 0.5, h * y, w * 0.26, h * 0.12, '#fff8dcca');
  vignette(c, w, h, 0.1);
  grain(c, w, h, 12);
}
function wood(c: Context, w: number, h: number) {
  const rng = seeded('oak');
  c.fillStyle = '#97613d';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < w * 4; i++) {
    const x = rng() * w;
    c.strokeStyle = i % 4 === 0 ? '#ffe4b523' : '#300e0016';
    c.lineWidth = 0.17 + rng() ** 5 * 5;
    c.beginPath();
    for (let y = 0; y <= h; y += 8)
      c.lineTo(x + Math.sin(y * 0.008 + x * 0.041) * 3 + Math.sin(y * 0.016 + x * 0.094) * 1.3 + rng(), y);
    c.stroke();
  }
  pool(c, w * 0.49, 0, w * 0.65, h * 0.79, '#ffddb253');
  vignette(c, w, h, 0.12);
  grain(c, w, h, 12);
}
function brass(c: Context, w: number, h: number) {
  const rng = seeded('metal');
  const g = c.createLinearGradient(0, 0, w, h * 0.025);
  const shades = [
    '#68513b',
    '#b39769',
    '#e4cda4',
    '#bfa77b',
    '#806144',
    '#7f6549',
    '#d6bf92',
    '#f5dba8',
    '#b09265',
    '#97754d',
  ];
  shades.forEach((s, i) => g.addColorStop(i / (shades.length - 1), s));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < h * 2; i++) {
    c.fillStyle = i % 2 === 0 ? '#41270d16' : '#fff9df20';
    c.fillRect(w * (rng() - 0.6), h * rng(), w, 0.68);
  }
  vignette(c, w, h, 0.09);
  grain(c, w, h, 10);
}

function runner(c: Context, w: number, h: number) {
  c.fillStyle = '#324242';
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < h; i += 49)
    for (let j = -13; j < w; j += 49) {
      c.save();
      c.translate(j, i);
      c.rotate(Math.PI / 4);
      c.strokeStyle = '#e1c89445';
      c.lineWidth = 2;
      c.strokeRect(-17, -17, 34, 34);
      c.restore();
    }
  for (const x of [10, 23, 35, 45]) {
    c.strokeStyle = '#c49e70';
    c.lineWidth = x === 23 ? 10 : 2;
    c.strokeRect(x, x, w - 2 * x, h - 2 * x);
  }
  vignette(c, w, h, 0.14);
  grain(c, w, h, 37);
}

function artwork(c: Context, w: number, h: number) {
  c.fillStyle = '#f4e5cb';
  c.fillRect(0, 0, w, h);
  c.save();
  c.beginPath();
  c.rect(w * 0.09, h * 0.07, w * 0.82, h * 0.86);
  c.clip();
  c.fillStyle = '#e7ceb0';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#b35035';
  c.beginPath();
  c.arc(w * 0.67, h * 0.32, w * 0.24, 0, Math.PI * 2);
  c.fill();
  for (let i = 0; i < 4; i++) {
    c.fillStyle = ['#b47c4c', '#606b60', '#334c47', '#172e2d'][i];
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 3)
      c.lineTo(x, h * (0.43 + 0.126 * i + 0.076 * Math.sin((x / w) * 5 + i * 2)));
    c.lineTo(w, h);
    c.fill();
  }
  c.strokeStyle = '#ffe5a7';
  c.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    c.beginPath();
    c.arc(w * 0.22, h * 0.79, w * (0.19 + i * 0.046), -Math.PI, 0);
    c.stroke();
  }
  c.restore();
  grain(c, w, h, 18);
}

export type Finish = 'paint' | 'stone' | 'wood' | 'brass' | 'tile' | 'runner' | 'halo' | 'glass' | 'print';
export function createFinishes() {
  const mat = (map?: T.Texture) => new T.MeshBasicMaterial({ vertexColors: true, map: map || null });
  const stone = painted(512, 768, (c, w, h) => {
    limestone(c, w, h);
    pool(c, w * 0.5, 0, w * 0.6, h * 0.75, '#fff8e7c9');
    vignette(c, w, h, 0.14);
    grain(c, w, h, 12);
  });
  const halo = mat(painted(128, 128, (c, w, h) => pool(c, w / 2, h / 2, w / 2, h / 2, '#ffcc7e75')));
  halo.transparent = true;
  halo.depthWrite = false;
  halo.blending = T.AdditiveBlending;
  const glass = mat();
  glass.transparent = true;
  glass.opacity = 0.2;
  glass.depthWrite = false;
  glass.side = T.DoubleSide;
  return {
    stone: mat(stone),
    wood: mat(painted(384, 768, wood)),
    brass: mat(painted(384, 512, brass)),
    tile: mat(painted(1024, 1024, floor)),
    runner: mat(painted(512, 768, runner)),
    halo,
    glass,
    print: mat(painted(384, 512, artwork)),
    paint: mat(),
  } satisfies Record<Finish, T.MeshBasicMaterial>;
}
