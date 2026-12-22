import * as T from 'three';
import { seeded } from '../../v001/furniture/materials';
import type { Point } from '../../../lib/navigation';
import { canvas, colorMap, instances, Model, type V } from './geometry';

const tau = 2 * Math.PI;

// Bake a small compound branch from the individual leaves in Poly Haven's
// atlas. The negative spaces let sunlight through both the color and depth pass.
export function leaves(diff: T.Texture, mask: T.Texture) {
  const sheet = canvas(1024, 1024, true);
  sheet.drawImage(mask.image as HTMLImageElement, 0, 0);
  const m = sheet.getImageData(0, 0, 1024, 1024);
  sheet.drawImage(diff.image as HTMLImageElement, 0, 0);
  const img = sheet.getImageData(0, 0, 1024, 1024);
  for (let i = 0; i < img.data.length; i += 4) img.data[i + 3] = m.data[i];
  sheet.putImageData(img, 0, 0);
  const c = canvas(768),
    rand = seeded('Newbury maple shoots');
  const tiles = [
    [10, 8, 144, 414],
    [164, 10, 185, 397],
    [365, 24, 138, 352],
    [520, 24, 155, 358],
    [698, 11, 160, 415],
  ];
  function shoot(x: number, y: number, angle: number, l: number, depth: number) {
    const dx = l * Math.sin(angle),
      dy = -l * Math.cos(angle);
    c.beginPath();
    c.strokeStyle = '#554229';
    c.lineWidth = depth * 1.8 + 1;
    c.moveTo(x, y);
    c.quadraticCurveTo(x + dx * 0.35, y + dy * 0.46, x + dx, y + dy);
    c.stroke();
    const n = depth ? 5 : 7;
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / n,
        a = angle + (i % 2 ? 1 : -1) * (0.29 + 0.98 * rand());
      const px = x + t * dx * (0.85 + 0.15 * t),
        py = y + t * dy;
      if (depth > 0) {
        shoot(px, py, a, l * (0.4 + 0.37 * rand()), depth - 1);
      } else {
        const [u, v, w, h] = tiles[Math.floor(rand() * tiles.length)];
        const size = 34 + rand() * 36;
        c.save();
        c.translate(px, py);
        c.rotate(a);
        c.scale(rand() > 0.5 ? 1 : -1, 1);
        c.drawImage(sheet.canvas, u, v, w, h, -size * 0.23, -size, size * 0.46, size);
        c.restore();
      }
    }
  }
  for (const angle of [-0.88, -0.35, 0.04, 0.52, 0.93]) shoot(384, 575, angle, 202 + rand() * 50, 2);
  return { canopy: colorMap(c), sheet: colorMap(sheet) };
}

function maple(index: number) {
  const bark = new Model(),
    crown = new Model();
  const rand = seeded('Exeter canopy ' + index);
  const branch = (a: V, b: V, w: number, r: number, faces: number) => {
    const geometry = bark.tube(0xe4dfdc, a, b, w, r, faces);
    const { uv } = geometry.attributes;
    const h = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (uv.getX(i) * Math.max(0.09, tau * w)) / 1.1, (uv.getY(i) * h) / 1.1);
  };
  const spread = (base: V, bearing: number, r: number, h: number): V => [
    base[0] + Math.sin(bearing) * r,
    base[1] + h,
    base[2] + Math.cos(bearing) * r,
  ];
  const bend: V = [rand() * 0.2 - 0.1, 2.12, rand() * 0.23 - 0.115];
  const center = spread(bend, rand() * tau, 0.28, 2.85);
  branch([0, 0, 0], [0, 0.56, 0], 0.261, 0.161, 10);
  branch([0, 0.53, 0], bend, 0.163, 0.141, 10);
  branch(bend, center, 0.141, 0.082, 8);
  const groups = 9 + index;
  for (let i = 0; i < groups; i++) {
    const f = i / groups;
    const start: V = bend.map((x, k) => x + (center[k] - x) * f) as V;
    const theta = i * 2.4 + rand() * 0.5;
    const arm = (1 - f * 0.42) * (0.62 + rand() * 0.46);
    const fork = spread(start, theta, arm, 0.95 + rand() * 0.9);
    branch(start, fork, 0.079 - f * 0.02, 0.039, 6);
    for (let j = 0; j < 3; j++) {
      const a = theta + (j - 1) * (0.58 + rand() * 0.47);
      const end = spread(fork, a, 0.62 + rand() * 0.75, 0.38 + rand() * 1.34);
      branch(fork, end, 0.041, 0.011, 5);
      for (let k = 0; k < 4; k++) {
        const t = k === 0 ? 0.45 : 0.84 + rand() * 0.31;
        const tip: V = fork.map((v, h) => v + (end[h] - v) * t) as V;
        const w = 1.22 + rand() * 1.24;
        const card = new T.PlaneGeometry(w, w * 0.94).translate(0, w * 0.166, 0);
        card
          .rotateZ((rand() - 0.5) * 1.65)
          .rotateX(0.19 + rand() * 1.35)
          .rotateY(a + rand() * 3);
        card.translate(...tip);
        const { normal } = card.attributes;
        // Soften seams across leaf cards and let each crown catch late sun.
        for (let p = 0; p < normal.count; p++) {
          const n = new T.Vector3().fromBufferAttribute(normal, p);
          n.y = Math.sign(n.y || 1) * 0.67;
          n.normalize();
          normal.setXYZ(p, n.x, n.y, n.z);
        }
        const tint = new T.Color().setScalar((0.65 + f * 0.88) * (0.68 + rand() * 0.83));
        crown.add(card, tint);
      }
    }
  }
  // Scatter individual fallen leaves around each cast-iron tree grate.
  // The longest radius stays inside the sidewalk even beside a parked car.
  const litter = new Model();
  for (let i = 0; i < 17; i++) {
    const a = rand() * tau,
      r = 0.625 + 0.098 * rand();
    const w = 0.035 + rand() * 0.041;
    const g = new T.PlaneGeometry(w, w * (1.6 + rand() * 0.67))
      .rotateX(-Math.PI / 2)
      .rotateY(rand() * tau)
      .translate(Math.cos(a) * r, 0.006 + rand() * 0.003, Math.sin(a) * r);
    const { uv } = g.attributes;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (165 + uv.getX(k) * 190) / 1024, 0.6 + 0.39 * uv.getY(k));
    litter.add(g, new T.Color().setRGB(1.4 + rand() * 1.6, 0.5 + rand() * 0.55, 0.13));
  }
  return { bark: bark.finish(), crown: crown.finish(), litter: litter.finish() };
}

export const growTrees = () => [maple(0), maple(1), maple(2)];

export function plant(
  trees: Point[],
  models: ReturnType<typeof growTrees>,
  wood: T.Material,
  foliage: T.Material,
  fallen: T.Material,
) {
  const entries = models.map((m) => ({
    bark: instances(m.bark, wood, trees.length),
    crown: instances(m.crown, foliage, trees.length),
    litter: instances(m.litter, fallen, trees.length, false),
  }));
  for (const [x, z] of trees) {
    const rand = seeded('urban trees ' + x + ':' + z);
    const variant = entries[Math.floor(rand() * models.length)];
    const yaw = rand() * tau,
      r = 0.8 + 0.36 * rand(),
      h = 0.9 + 0.27 * rand();
    const tint = new T.Color().setRGB(0.81 + rand() * 0.7, 1.05 + rand() * 0.5, 0.72 + rand() * 0.6);
    variant.bark.at(x, 0.14, z, yaw, r, h, r);
    variant.crown.at(x, 0.14, z, yaw, r, h, r, tint);
    variant.litter.at(x, 0.14, z, yaw);
  }
  return entries.flatMap((p) => [p.bark.mesh, p.crown.mesh, p.litter.mesh]);
}
