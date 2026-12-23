import { useEffect, useMemo } from 'react';
import type { Plan } from '../../lib/v001/types';
import type { Portal } from '../../lib/v007/suite';
import { footprint } from '../../lib/v001/motion';
import { Color } from 'three';
import { Pieces, tone } from '../v001/furniture/geometry';
import { material } from '../v001/furniture/materials';

type Opening = { side: number; center: number; width: number; top: number };
export type Recess = Opening & {
  finish: 'paint' | 'timber';
  color: string;
  sink: number;
  compact: boolean;
};

// A dining table often hides the base units from the camera. Only illustrate
// a continuation of an observed wall cabinet in an explicitly named kitchen.
// Recess the entire run behind the wall so it takes no walkable floor area.
export function kitchenWall(plan: Plan, name: string, doors: Portal[]): Recess | undefined {
  if (!/\bkitchen(?:ette)?\b/i.test(name) || plan.objects.some((o) => o.label === 'counter')) return;
  const [[l, t], , [r, b]] = plan.boundary;
  const origin = (t + b) / 2;
  const relative = (side: number, x: number, z: number) =>
    [
      [x, z - t],
      [z - origin, r - x],
      [-x, b - z],
      [origin - z, x - l],
    ][side];
  const units = plan.objects.filter((o) => o.label === 'cabinet');
  const dining = plan.objects.some((o) => o.label === 'table');
  const facing = (yaw: number) => (Math.round((-yaw * 2) / Math.PI) + 4) % 4;
  // A studio may have no dining table. Two aligned cabinet detections
  // near the same wall also provide evidence for a fitted kitchen.
  const anchor = units.find((unit) => {
    const side = facing(unit.yaw);
    if (plan.windows.some((o) => o.side === side)) return false;
    const [x, depth] = relative(side, unit.x, unit.z);
    if (depth > unit.depth / 2 + 0.24) return false;
    return (
      dining ||
      units.some((other) => {
        if (unit === other || facing(other.yaw) !== side) return false;
        const [u, v] = relative(side, other.x, other.z);
        return (
          Math.abs(x - u) > 0.25 &&
          Math.abs(x - u) < (unit.width + other.width) / 2 + 0.3 &&
          v <= other.depth / 2 + 0.5
        );
      })
    );
  });
  if (!anchor) return;
  const side = facing(anchor.yaw);
  const local = (x: number, z: number) => relative(side, x, z);
  const half = (side % 2 ? b - t : r - l) / 2 - 0.1;
  const top = Math.min(2.48, plan.height - 0.15);
  if (top < 2.05) return;
  const spans: number[][] = [];
  for (const o of plan.objects) {
    if (o.style === 'pendant' && plan.height - o.height >= top) continue;
    const points = footprint(o).map(([x, z]) => local(x, z));
    if (points.every(([, depth]) => depth > 0.16)) continue;
    const xs = points.map(([u]) => u);
    spans.push([Math.min(...xs) - 0.055, Math.max(...xs) + 0.055]);
  }
  for (const door of doors) {
    const [x, depth] = local(door.x, door.z);
    if (depth < 0.2) spans.push([x - 0.64, x + 0.64]);
  }
  spans.push([half, half]);
  let left = -half;
  let best: Opening | undefined;
  for (const [start, end] of spans.sort((a, b) => a[0] - b[0])) {
    const width = Math.min(3.4, start - left);
    if (width > 1.55 && width > (best?.width ?? 0)) best = { side, center: (start + left) / 2, width, top };
    left = Math.max(left, end);
  }
  if (!best) return;
  // The detector gives us cabinet colour and position, not appliance
  // annotations. Continue the sampled finish toward the open bay, putting
  // the sink beside the existing storage and the range at the opposite end.
  const sample = new Color(anchor.color ?? '#998470');
  const wood = sample.r > sample.g && sample.r > sample.b * 1.4 && sample.g < 0.48;
  const color = sample.lerp(new Color(wood ? 0xb9a48e : 0xfffcf6), wood ? 0.36 : 0.49);
  const [storage] = local(anchor.x, anchor.z);
  return {
    ...best,
    color: '#' + color.getHexString(),
    finish: wood ? 'timber' : 'paint',
    sink: (storage < best.center ? -1 : 1) * best.width * 0.22,
    compact: !dining,
  };
}

const steel = 0xc7c5c0;

function range(p: Pieces, x: number, width: number, compact: boolean) {
  // Fit the oven, hob and extractor in one bay. With no dining table,
  // conserve counter space by mounting the microwave above the stove.
  p.box('brass', steel, [x, 0.49, -0.037], [width, 0.765, 0.09]);
  p.box('screen', 0x181a1d, [x, 0.433, 0.01], [width - 0.046, 0.485, 0.012]);
  p.box('brass', steel, [x, 0.697, 0.021], [width - 0.058, 0.028, 0.039]);
  for (const u of [-0.38, -0.24, 0.24, 0.38]) {
    const px = x + u * width;
    p.rod('brass', steel, [px, 0.8, 0.008], [px, 0.8, 0.03], 0.025);
  }
  p.box('screen', 0x13161b, [x, 0.8, 0.01], [width * 0.29, 0.08, 0.008]);
  p.box('screen', 0x242421, [x, 0.928, -0.292], [width, 0.014, 0.485]);
  for (const u of [-1, 1]) {
    for (const z of [-0.407, -0.176]) {
      const px = x + u * width * 0.244;
      p.rod('paint', 0x595950, [px, 0.935, z], [px, 0.943, z], 0.094, 0.094, 24);
      p.rod('paint', 0x222226, [px, 0.943, z], [px, 0.95, z], 0.084, 0.084, 24);
    }
  }
  if (compact) {
    p.box('brass', steel, [x, 1.72, -0.217], [width, 0.34, 0.36]);
    p.box('screen', 0x111b24, [x, 1.72, -0.034], [width - 0.018, 0.263, 0.013]);
    const handle = x + width / 2 - 0.108;
    p.box('brass', steel, [handle, 1.72, -0.018], [0.018, 0.25, 0.031]);
    p.box('paint', 0x75b3cc, [handle + 0.051, 1.807, -0.026], [0.049, 0.013, 0.006]);
    for (let i = 0; i < 5; i++)
      p.box('paint', 0x626366, [handle + 0.051, 1.758 - i * 0.028, -0.026], [0.055, 0.005, 0.005], 0);
  } else {
    p.box('brass', steel, [x, 1.58, -0.316], [width, 0.061, 0.493]);
  }
}

function basin(p: Pieces, sink: number, double: boolean) {
  const width = double ? 0.76 : 0.5;
  p.box('brass', steel, [sink, 0.924, -0.312], [width, 0.008, 0.35]);
  p.box('paint', 0x504f4a, [sink, 0.929, -0.312], [width - 0.03, 0.006, 0.32]);
  if (double) p.box('brass', steel, [sink, 0.934, -0.312], [0.014, 0.008, 0.32]);
  p.rod('brass', steel, [sink, 0.92, -0.54], [sink, 1.135, -0.54], 0.016);
  const bend = (t: number): [number, number, number] => [
    sink,
    1.135 + 0.095 * Math.sin((t * Math.PI) / 12),
    -0.445 - 0.095 * Math.cos((t * Math.PI) / 12),
  ];
  for (let i = 0; i < 12; i++) p.rod('brass', steel, bend(i), bend(i + 1), 0.012);
}

export function joinery({ width: w, top: h, sink, compact, finish, color }: Recess) {
  const p = new Pieces('wall cabinets', 0, true);
  // A stone counter, full-height returns, inset drawer fronts and a warm
  // under-cabinet light. The backing closes the opening at grazing angles.
  p.box(finish, tone(color, 0.73), [0, h - 0.005, -0.3], [w + 0.02, 0.038, 0.624]);
  p.box('paint', 0x38322c, [0, 0.05, -0.295], [w, 0.1, 0.572]);
  p.box('paint', 0x302b27, [0, h / 2, -0.625], [w + 0.04, h + 0.02, 0.04]);
  for (const x of [-w / 2, w / 2]) p.box(finish, color, [x, h / 2, -0.302], [0.039, h + 0.026, 0.626]);
  p.box('paint', 0x49423a, [0, 0.46, -0.33], [w, 0.92, 0.52]);
  p.box('stone', 0xede7da, [0, 0.9, -0.28], [w, 0.042, 0.625]);
  p.box('stone', 0xe6ded0, [0, 1.24, -0.594], [w, 0.664, 0.018]);
  p.box('paint', 0x4f4134, [0, (h + 1.55) / 2, -0.45], [w, h - 1.535, 0.334]);
  p.box('bulb', 0xffefca, [0, 1.545, -0.31], [w - 0.09, 0.012, 0.022]);
  const stove = -sink;
  const bay = Math.min(0.74, w * 0.31);
  range(p, stove, bay - 0.008, compact);
  basin(p, sink, compact && w > 2.42);
  // Split each side of the stove into complete cabinet fronts. The two
  // layouts share an opening and clearance constraints but different hardware.
  const upper = (x: number, width: number, bottom: number) => {
    p.box(finish, color, [x, (h + bottom) / 2, -0.235], [width - 0.006, h - bottom - 0.009, 0.11], 0.003);
  };
  upper(stove, bay, compact ? 1.895 : 1.615);
  for (const [from, to] of [
    [-w / 2 + 0.021, stove - bay / 2],
    [stove + bay / 2, w / 2 - 0.021],
  ]) {
    const count = Math.max(1, Math.round((to - from) / (compact ? 0.43 : 0.56)));
    const span = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const x = from + (i + 0.5) * span;
      const shelf = !compact && sink >= x - span / 2 && sink < x + span / 2;
      if (shelf) {
        p.box('paint', 0xfff6dc, [x, 1.55, -0.25], [span, 0.024, 0.27]);
        for (const k of [-1, 0, 1]) {
          const px = x + k * span * 0.292,
            y = 1.712 + k * 0.032;
          const r = Math.min(0.054, span * 0.12);
          p.rod(
            'paint',
            [0x4a5a57, 0xe4ddcc, 0xa78b6e][k + 1],
            [px, 1.562, -0.185],
            [px, y, -0.185],
            r,
            r,
            20,
          );
          p.rod('timber', 0x775943, [px, y, -0.185], [px, y + 0.018, -0.185], r + 0.004, r + 0.004, 20);
        }
      }
      upper(x, span, shelf ? 1.881 : 1.55);
      for (const [y, rise] of compact
        ? [[0.49, 0.756]]
        : [
            [0.4, 0.57],
            [0.785, 0.169],
          ]) {
        p.box(finish, tone(color, compact ? 0.91 : 0.79), [x, y, -0.031], [span - 0.008, rise, 0.086], 0.005);
        p.box(
          'brass',
          compact ? steel : 0xbca47b,
          [x, y + rise / 2 - 0.039, 0.019],
          [Math.min(0.158, span * 0.7), 0.012, 0.016],
          0.003,
        );
      }
    }
  }
  return p.finish();
}

export function Kitchen({ recess }: { recess: Recess }) {
  const layers = useMemo(() => joinery(recess), [recess]);
  useEffect(() => () => layers.forEach((l) => l.geometry.dispose()), [layers]);
  return (
    <group name="Illustrative fitted kitchen" position={[recess.center, 0, 0]} dispose={null}>
      {layers.map(({ geometry, finish }) => (
        <mesh key={finish} geometry={geometry} material={material(finish, true)} receiveShadow castShadow />
      ))}
      <pointLight
        color={recess.compact ? '#fff1d3' : '#ffdfab'}
        intensity={0.85}
        decay={1.35}
        distance={1.65}
        position={[0, 1.415, -0.33]}
      />
    </group>
  );
}
