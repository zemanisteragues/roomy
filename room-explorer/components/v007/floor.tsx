import { useEffect, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import * as T from 'three';
import type { Plan } from '../../lib/v001/types';
import { material, seeded } from '../v001/furniture/materials';
import { floorGeometry, type FloorFinish } from './floorGeometry';

export type { FloorFinish } from './floorGeometry';

// The three maps share the scale of the scanned planks. A separate, low
// resolution occlusion texture stays anchored to the full floor plan.
const maps = ['diff', 'arm', 'nor_gl'].map((m) => '/v007/interior/laminate_floor_02_' + m + '_1k.jpg');
type Patch = { x: number; z: number; w: number; d: number };

function rugPosition(plan: Plan, floor: Patch): Patch {
  // Place a compact runner across the foot of a bed or fit the main rug
  // to the seating area. A quarter turn preserves the weave direction.
  const anchor = ['sofa', 'bed', 'table']
    .map((label) => plan.objects.find((o) => o.label === label))
    .find(Boolean);
  const bed = anchor?.label === 'bed';
  const alongZ = Math.abs(Math.sin(anchor?.yaw ?? 0)) > Math.SQRT1_2;
  const length = bed ? Math.min(anchor.width + 1.18, 2.95) : 3.55;
  const breadth = bed ? 1.34 : 2.47;
  const w = Math.min(floor.w * 0.76, alongZ ? breadth : length);
  const d = Math.min(floor.d * 0.76, alongZ ? length : breadth);
  const reach = bed ? anchor.depth * 0.5 + 0.43 : anchor?.label === 'sofa' ? 0.85 : 0;
  const x = anchor ? anchor.x + Math.sin(anchor.yaw) * reach : floor.x;
  const z = anchor ? anchor.z + Math.cos(anchor.yaw) * reach : floor.z;
  return {
    w,
    d,
    x: floor.x + T.MathUtils.clamp(x - floor.x, (w - floor.w) * 0.39, (floor.w - w) * 0.39),
    z: floor.z + T.MathUtils.clamp(z - floor.z, (d - floor.d) * 0.39, (floor.d - d) * 0.39),
  };
}

function canvasFor({ w, d }: Patch, limit: number) {
  const canvas = document.createElement('canvas');
  const ppm = limit / Math.max(w, d);
  canvas.width = Math.round(w * ppm);
  canvas.height = Math.round(d * ppm);
  return canvas.getContext('2d')!;
}

function occlusion(plan: Plan, patch: Patch, floor: boolean) {
  const c = canvasFor(patch, 512);
  const { x, z, w, d } = patch;
  const left = x - w / 2,
    top = z - d / 2;
  c.scale(c.canvas.width / w, c.canvas.height / d);
  c.translate(-left, -top);
  c.fillStyle = 'white';
  c.fillRect(left, top, w, d);
  // Static indirect light falloff. Foot and leg shadows remain on the models.
  if (floor) {
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = x - (dx * w) / 2,
        b = z - (dz * d) / 2;
      const fade = c.createLinearGradient(a, b, a + 0.37 * dx, b + 0.37 * dz);
      fade.addColorStop(0, '#000000b0');
      fade.addColorStop(0.12, '#00000050');
      fade.addColorStop(1, '#00000000');
      c.fillStyle = fade;
      c.fillRect(left, top, w, d);
    }
  }
  for (const o of plan.objects) {
    if (!o.solid || o.base || o.style === 'mounted' || o.arc) continue;
    c.save();
    c.translate(o.x, o.z);
    c.rotate(-o.yaw);
    c.scale(0.75 * o.width + 0.28, 0.75 * o.depth + 0.28);
    const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    const solid = o.label === 'sofa' || o.label === 'bed' || o.label === 'cabinet';
    shade.addColorStop(0, solid ? '#000000b8' : '#00000074');
    shade.addColorStop(0.5, solid ? '#00000075' : '#00000037');
    shade.addColorStop(1, '#00000000');
    c.fillStyle = shade;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  const map = new T.CanvasTexture(c.canvas);
  if (floor) map.channel = 1;
  return map;
}

function wool(rug: Patch, color: string, pattern: FloorFinish['rug']) {
  const c = canvasFor(rug, 1024);
  const { width, height } = c.canvas;
  const base = new T.Color(color).lerp(new T.Color('#a89e90'), 0.32);
  c.fillStyle = base.getStyle();
  c.fillRect(0, 0, width, height);
  // Dye the warp first, then layer fibre noise across the whole weave.
  const ink = base.clone().multiplyScalar(0.19).getStyle();
  const ecru = '#efe5d3';
  c.save();
  if (pattern === 'stripe') {
    const length = Math.max(width, height);
    if (width < height) {
      c.translate(width, 0);
      c.rotate(Math.PI / 2);
    }
    for (const [offset, size] of [
      [0.025, 0.007],
      [0.046, 0.033],
      [0.095, 0.009],
      [0.116, 0.004],
      [0.14, 0.004],
      [0.242, 0.003],
    ]) {
      for (const start of [offset, 1 - offset - size]) {
        c.fillStyle = ink;
        c.fillRect(start * length, 0, size * length, length);
        c.fillStyle = ecru;
        c.fillRect((start + size / 2) * length, 0, 2, length);
      }
    }
  } else if (pattern === 'border') {
    const unit = Math.min(width, height) / 100;
    for (const [offset, size] of [
      [3, 1.1],
      [9, 8],
      [15, 0.6],
      [17, 0.25],
    ]) {
      const p = unit * offset;
      c.strokeStyle = ink;
      c.lineWidth = unit * size;
      c.strokeRect(p, p, width - 2 * p, height - 2 * p);
    }
    c.strokeStyle = ecru;
    c.lineWidth = unit * 0.47;
    for (const edge of [width, height, width, height]) {
      const count = Math.max(2, Math.round((edge - 18 * unit) / (8 * unit)));
      const gap = (edge - 18 * unit) / count;
      c.beginPath();
      for (let i = 0; i < count; i++) {
        const x = 9 * unit + (i + 0.5) * gap;
        c.moveTo(x - gap / 2, 9 * unit);
        c.lineTo(x, 6.7 * unit);
        c.lineTo(x + gap / 2, 9 * unit);
        c.lineTo(x, 11.3 * unit);
        c.closePath();
      }
      c.stroke();
      c.translate(edge, 0);
      c.rotate(Math.PI / 2);
    }
  }
  c.restore();
  // Fine, irregular rows of weft over larger variations in pile direction.
  const random = seeded(color);
  const patch = document.createElement('canvas');
  const stamp = patch.getContext('2d')!;
  for (const n of [13, 55, 176, width]) {
    patch.width = n;
    patch.height = n === width ? height : Math.ceil(n * 0.8);
    const pixels = stamp.createImageData(patch.width, patch.height);
    const noise = pixels.data;
    for (let y = 0; y < patch.height; y++) {
      const thread = n === width && y % 2 ? 18 : 0;
      for (let x = 0; x < n; x++) {
        const i = (x + y * n) * 4;
        const value = random() > 0.5 ? 252 : 34;
        noise[i] = noise[i + 1] = noise[i + 2] = value;
        noise[i + 3] = n === width ? 34 + thread + random() * 28 : 32;
      }
    }
    stamp.putImageData(pixels, 0, 0);
    c.drawImage(patch, 0, 0, width, height);
  }
  for (const [inset, size] of pattern === 'woven'
    ? [
        [1, 3],
        [7, 2],
        [15, 1],
        [29, 4],
        [38, 2],
      ]
    : [
        [1, 4],
        [8, 2],
      ]) {
    c.strokeStyle = '#f3eddb7a';
    c.lineWidth = size;
    c.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  }
  const map = new T.CanvasTexture(c.canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// Undo the measured midtone of each albedo map in linear light before
// applying the finish. A direct tint would multiply dark timber twice.
function albedo(tint: string, stone: boolean) {
  const mean = new T.Color(stone ? '#ededed' : '#9b8063');
  const target = new T.Color(tint);
  return target.setRGB(target.r / mean.r, target.g / mean.g, target.b / mean.b);
}

export default function Floor({ plan, finish }: { plan: Plan; finish: FloorFinish }) {
  const [wood, arm, normal] = useLoader(T.TextureLoader, maps);
  const stone = finish.material === 'tile';
  const { floor, carpet, geometry, boards, roughness, normals, ao, rug, woolAO } = useMemo(() => {
    const [[l, t], , [r, b]] = plan.boundary;
    const floor = { x: (l + r) / 2, z: (t + b) / 2, w: r - l, d: b - t };
    const repeat = (source: T.Texture) => {
      const tex = source.clone();
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.anisotropy = 8;
      return tex;
    };
    const source = stone ? (material('stone') as T.MeshStandardMaterial).map! : wood;
    const boards = repeat(source);
    boards.colorSpace = T.SRGBColorSpace;
    const carpet = rugPosition(plan, floor);
    return {
      floor,
      carpet,
      geometry: floorGeometry(floor.w, floor.d, finish.material),
      boards,
      roughness: stone ? null : repeat(arm),
      normals: stone ? null : repeat(normal),
      ao: occlusion(plan, floor, true),
      rug: plan.rug ? wool(carpet, plan.rug, finish.rug) : null,
      woolAO: plan.rug ? occlusion(plan, carpet, false) : null,
    };
  }, [plan, wood, arm, normal, stone, finish.material, finish.rug]);
  useEffect(
    () => () => {
      geometry.dispose();
      for (const map of [boards, roughness, normals, ao, rug, woolAO]) map?.dispose();
    },
    [geometry, boards, roughness, normals, ao, rug, woolAO],
  );
  return (
    <>
      <mesh geometry={geometry} rotation-x={-Math.PI / 2} position={[floor.x, 0, floor.z]} receiveShadow>
        <meshStandardMaterial
          key={finish.material}
          vertexColors={geometry.hasAttribute('color')}
          color={albedo(finish.tint, stone)}
          map={boards}
          normalMap={normals}
          normalScale={[0.58, 0.58]}
          bumpMap={stone ? boards : null}
          bumpScale={0.0006}
          roughnessMap={roughness}
          roughness={stone ? 0.49 : 0.96}
          aoMap={ao}
        />
      </mesh>
      {rug && (
        <mesh rotation-x={-Math.PI / 2} position={[carpet.x, 0.006, carpet.z]} receiveShadow>
          <planeGeometry args={[carpet.w, carpet.d]} />
          <meshStandardMaterial map={rug} bumpMap={rug} bumpScale={0.0016} roughness={1} aoMap={woolAO} />
        </mesh>
      )}
    </>
  );
}
