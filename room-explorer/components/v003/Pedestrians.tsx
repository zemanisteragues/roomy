'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, memo } from 'react';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TrafficSimulation } from '../../lib/v003/traffic';
import { preferences } from '../../lib/v007/preferences';
import type { Fall } from '../../lib/v007/fall';
import { reactToCar, reactionYaw } from '../v007/pedestrianPose';
import { tailored, woven } from '../v007/people';
import { atmosphere } from '../../lib/v006/atmosphere';
import { district, type District } from '../../lib/v003/district';

type Point = [number, number, number];
type Pose = {
  x: number;
  z: number;
  yaw: number;
  moving?: boolean;
  distance?: number;
  seated?: boolean;
  fall?: Fall;
};
export type Stroll = {
  id: string;
  speed: number;
  at: (time: number) => Pose;
};
type Path =
  | Stroll
  | {
      vertical: boolean;
      side: number;
      axis: number;
      id: string;
      lane: number;
      start: number;
      end: number;
      speed: number;
      offset: number;
    };
const TAU = 2 * Math.PI;
const radius = 0.575;
// Stable world-space paths along both sidewalks of each generated block.
// The same paths survive a change of nearest intersection and keep their phase.
function sidewalks(ix: number, iz: number, grid: District) {
  const { crossX, crossZ } = grid;
  const walks: Path[] = [];
  for (let i = ix - 1; i <= ix + 1; i++)
    for (let k = iz - 2; k <= iz + 1; k++) {
      for (const vertical of [true, false])
        for (const side of [-1, 1]) {
          const axis = vertical ? crossX(i) : crossZ(k);
          const start = (vertical ? crossZ(k) : crossX(i)) + 12.5;
          const end = (vertical ? crossZ(k + 1) : crossX(i + 1)) - 12.5;
          const rental = vertical && i === 0 && k === 0 && side === 1;
          const count = vertical ? 3 : 6;
          for (let n = 0; n < count; n++) {
            const type = vertical ? 'V' : 'H';
            const lane = grid !== district ? 8.36 : rental ? 9.82 : 8.96;
            const id = [type, i, k, side, n].join(':');
            const seed = Math.sin(i * 53 + k * 137 + side * 5 + n * 93 + (vertical ? 0 : 83));
            const speed = 1.23 + seed * 0.158;
            const span = end - start + Math.PI * radius;
            const offset = ((2 * n) / count + (side === 1 ? 0.92 : 0.04) + 0.021 * seed) * span;
            walks.push({ id, vertical, side, start, end, axis, speed, offset, lane });
          }
        }
    }
  return walks;
}
function location(path: Path, time: number): Pose {
  if ('at' in path) return path.at(time);
  const { start, end, side, axis, lane, vertical } = path;
  const length = end - start,
    arc = radius * Math.PI;
  const d = (time * path.speed + path.offset) % (2 * (length + arc));
  const back = d >= length + arc;
  const t = back ? d - length - arc : d;
  const a = Math.max(0, (t - length) / radius);
  const direction = back ? -1 : 1;
  const longitudinal = (back ? end : start) + direction * (Math.min(length, t) + radius * Math.sin(a));
  const lateral = axis + side * (lane - direction * radius * Math.cos(a));
  const along = direction * Math.cos(a),
    across = direction * side * Math.sin(a);
  return vertical
    ? { x: lateral, z: longitudinal, yaw: Math.atan2(across, along) }
    : { x: longitudinal, z: lateral, yaw: Math.atan2(along, across) };
}

// All the pedestrians share one skinned mesh. Geometry for each tailored
// piece is expressed relative to its own joint in a neutral local pose.
class People {
  parts: T.BufferGeometry[] = [];
  bones: T.Bone[] = [];
  joint() {
    const bone = new T.Bone();
    this.bones.push(bone);
    return bone;
  }
  add(g: T.BufferGeometry, color: number, pos: Point, angle = 0) {
    g.rotateZ(angle).translate(...pos);
    const { position, normal } = g.attributes;
    const n = position.count;
    const t = new T.Color(color);
    const rgb = new Float32Array(n * 3),
      joints = new Uint16Array(n * 4),
      weights = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const l = 0.88 + 0.18 * normal.getY(i);
      rgb[i * 3] = t.r * l;
      rgb[i * 3 + 1] = t.g * l;
      rgb[i * 3 + 2] = t.b * l;
      joints[i * 4] = this.bones.length - 1;
      weights[i * 4] = 1;
    }
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.setAttribute('skinIndex', new T.BufferAttribute(joints, 4));
    g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
    this.parts.push(g);
  }
  oval(color: number, pos: Point, size: Point, detail = 8) {
    this.add(new T.SphereGeometry(1, detail, Math.max(4, detail - 3)).scale(...size), color, pos);
  }
  cloth(color: number, pos: Point, rings: Point[]) {
    // Ring profile given by local height and horizontal semi-axes.
    const count = 14,
      g = new T.CylinderGeometry(1, 1, 1, count, rings.length - 1);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const i = Math.round((0.5 - p.getY(j)) * (rings.length - 1));
      const [y, w, d] = rings[i];
      // Subtle cut and fold variation breaks up the cylindrical sleeve profile.
      const fold = 1 + 0.023 * Math.sin(Math.atan2(p.getX(j), p.getZ(j)) * 7 + i * 0.21);
      p.setXYZ(j, p.getX(j) * w * fold, y, p.getZ(j) * d * fold);
    }
    g.computeVertexNormals();
    this.add(g, color, pos);
  }
  box(color: number, pos: Point, size: Point, angle = 0) {
    this.add(new T.BoxGeometry(...size), color, pos, angle);
  }
}

const jackets = [
  0x36444e, 0x7b4d41, 0x55604c, 0x323b4a, 0xb19473, 0x593537, 0x22292b, 0xb28f70, 0x3a505c, 0x9f9995,
  0x3a483e, 0x6c4035, 0x916335, 0x28354e,
];
const skin = [0xd09b77, 0x8b5338, 0xd7a57e, 0xefbc97, 0xb77851];
const trim = 0x323139,
  dark = 0x282124,
  ivory = 0xefe2ce;

function tailor(p: People, n: number, living: boolean, high = false) {
  const coat = jackets[n % jackets.length],
    face = skin[n % skin.length];
  const pants = [0x29303c, 0x364e60, 0x4c433b, 0x272934][n % 4];
  const hair = [0x2a211c, 0x201d1d, 0x734630, 0x4b3025][n % 4];
  const scarf = [0xc68e50, 0x47434d, 0xd4c9ae, 0xa04b35, 0x35454d][n % 5];
  const tall = n % 3 === 0,
    slim = n % 2 === 1;
  const scale = (tall ? 1.065 : slim ? 0.947 : 1) + 0.016 * Math.sin(n);
  const w = (slim ? 0.167 : 0.194) + 0.016 * Math.sin(n * 0.977);
  const palette = { coat, face, pants, hair, scarf, w, slim };
  const { body, head, limbs } = high ? tailored(p, n, palette) : standard(p, n, palette);
  // Accessories are rigid joints in the shared skeleton. Keep the
  // material and number of draw calls constant when the weather changes.
  let canopy: T.Bone | undefined, phone: T.Bone | undefined;
  if (living) {
    canopy = p.joint();
    p.box(0x473931, [0, 0.451, 0], [0.014, 1.142, 0.014]);
    p.box(trim, [0, -0.041, 0], [0.035, 0.197, 0.032]);
    const canvas = [0x28374d, 0x2d3a36, 0xab412b, 0xd1973a, 0x453745, 0x836451][n % 6];
    p.cloth(
      canvas,
      [0, 0, 0],
      [
        [1.026, 0.028, 0.028],
        [1.005, 0.19, 0.19],
        [0.963, 0.342, 0.342],
        [0.883, 0.493, 0.493],
        [0.764, 0.591, 0.591],
        [0.756, 0.59, 0.59],
        [0.88, 0.482, 0.482],
        [0.947, 0.337, 0.337],
        [0.99, 0.19, 0.19],
        [1.013, 0.028, 0.028],
      ],
    );
    p.oval(dark, [0, 1.037, 0], [0.018, 0.032, 0.018]);
    phone = p.joint();
    p.box(0x21242b, [0, 0.036, 0.018], [0.084, 0.161, 0.016]);
    p.box(0x759aac, [0, 0.043, 0.008], [0.072, 0.126, 0.004]);
  }
  return { scale, w, body, head, limbs, canopy, phone };
}

export type CrowdActor = ReturnType<typeof tailor>;

function standard(
  p: People,
  n: number,
  { coat, face, pants, hair, scarf, w, slim }: Parameters<typeof tailored>[2],
) {
  const body = p.joint();
  p.cloth(
    pants,
    [0, 0, 0],
    [
      [0.093, w * 0.82, 0.118],
      [-0.011, w * 0.86, 0.118],
      [-0.079, w * 0.69, 0.09],
    ],
  );
  const hem = n % 4 === 2 ? -0.178 : slim ? -0.119 : -0.049;
  p.cloth(
    coat,
    [0, 0, 0],
    [
      [0.586, 0.094, 0.082],
      [0.55, w * 0.934, 0.11],
      [0.466, w * 1.03, 0.123],
      [0.423, w * 1.01, 0.127],
      [0.369, w * 0.958, 0.135],
      [0.273, w * 0.89, 0.113],
      [0.245, w * 0.87, 0.118],
      [0.235, w * 0.878, 0.119],
      [0.098, w, 0.135],
      [0.063, w * 0.973, 0.14],
      [0.045, w * 1.014, 0.143],
      [hem + 0.011, w * 1.04, 0.151],
      [hem, w * 1.027, 0.15],
    ],
  );
  p.cloth(
    face,
    [0, 0.6, 0],
    [
      [0.04, 0.057, 0.052],
      [-0.043, 0.067, 0.061],
    ],
  );
  p.box(0x3a3230, [0, 0.215, 0.137], [0.006, 0.436, 0.006]);
  for (let i = 0; i < 4; i++) p.oval(0xb19a6e, [0.003, 0.067 + 0.093 * i, 0.144], [0.009, 0.009, 0.008], 6);
  if (n % 3 === 0) {
    p.cloth(
      scarf,
      [0, 0.573, 0],
      [
        [0.037, 0.102, 0.097],
        [-0.007, 0.135, 0.131],
        [-0.084, 0.12, 0.13],
      ],
    );
    p.box(scarf, [0.065, 0.407, 0.145], [0.058, 0.245, 0.021], 0.114);
    p.box(scarf, [-0.012, 0.45, 0.17], [0.058, 0.156, 0.019], -0.26);
  } else if (n % 3 === 1) {
    p.cloth(
      ivory,
      [0, 0.551, 0],
      [
        [0.053, 0.094, 0.084],
        [0.035, 0.105, 0.105],
        [-0.037, 0.134, 0.13],
      ],
    );
    p.box(0x603727, [0, 0.35, -0.152], [0.284, 0.328, 0.14]);
    p.oval(0x78412a, [0, 0.48, -0.151], [0.143, 0.088, 0.07]);
    for (const side of [-1, 1])
      p.box(0x503a2c, [side * 0.118, 0.425, 0.098], [0.039, 0.268, 0.039], side * 0.09);
  }
  // A fitted jaw, brow and hairline in profile. The front of the head is +Z.
  const head = p.joint();
  p.cloth(
    face,
    [0, 0, 0.009],
    [
      [0.226, 0.028, 0.043],
      [0.212, 0.059, 0.078],
      [0.18, 0.077, 0.094],
      [0.132, 0.079, 0.096],
      [0.115, 0.078, 0.094],
      [0.088, 0.077, 0.097],
      [0.062, 0.07, 0.094],
      [0.031, 0.057, 0.086],
      [0.016, 0.039, 0.071],
    ],
  );
  p.oval(face, [0, 0.036, 0.081], [0.041, 0.027, 0.022]);
  p.oval(face, [0, 0.091, 0.105], [0.013, 0.022, 0.014]);
  p.oval(face, [0, 0.113, 0.1], [0.008, 0.023, 0.011]);
  p.oval(0x71382d, [0, 0.059, 0.104], [0.021, 0.002, 0.002]);
  for (const sign of [-1, 1]) {
    p.oval(face, [0.08 * sign, 0.103, 0.002], [0.009, 0.023, 0.014]);
    p.oval(0x302523, [0.031 * sign, 0.119, 0.096], [0.01, 0.003, 0.004]);
    p.box(hair, [0.032 * sign, 0.133, 0.096], [0.026, 0.004, 0.005], -0.13 * sign);
    p.oval(hair, [sign * 0.073, 0.144, -0.002], [0.014, 0.039, 0.064]);
    if (n % 4 === 1) {
      p.oval(0x302c2b, [sign * 0.036, 0.117, 0.104], [0.031, 0.017, 0.006], 10);
      p.box(trim, [sign * 0.068, 0.124, 0.048], [0.004, 0.005, 0.094]);
      p.box(trim, [0, 0.119, 0.105], [0.019, 0.004, 0.003]);
    }
  }
  p.oval(hair, [0, 0.144, -0.033], [0.086, 0.093, 0.076], 12);
  p.oval(hair, [0, 0.19, 0.006], [0.087, 0.051, 0.104], 12);
  if (n % 5 === 2) {
    p.oval(scarf, [0, 0.194, 0.005], [0.096, 0.071, 0.115], 12);
    p.cloth(
      scarf,
      [0, 0.166, 0],
      [
        [0.021, 0.099, 0.114],
        [-0.012, 0.097, 0.112],
      ],
    );
  } else if (slim) {
    p.oval(hair, [0, 0.061, -0.063], [0.099, 0.144, 0.069], 12);
    if (n % 4 === 1) p.oval(hair, [0, 0.171, -0.093], [0.058, 0.057, 0.051], 10);
  } else if (n % 3 === 1) {
    p.oval(hair, [0, 0.035, 0.057], [0.047, 0.033, 0.048], 12);
  }
  const limbs = [-1, 1].map((s) => {
    const thigh = p.joint();
    p.cloth(
      pants,
      [0, 0, 0],
      [
        [0.012, 0.088, 0.087],
        [-0.12, 0.091, 0.089],
        [-0.34, 0.073, 0.079],
        [-0.436, 0.065, 0.071],
      ],
    );
    const shin = p.joint();
    p.oval(pants, [0, 0, 0], [0.066, 0.066, 0.069], 7);
    p.cloth(
      pants,
      [0, 0, 0],
      [
        [0, 0.066, 0.071],
        [-0.102, 0.07, 0.074],
        [-0.225, 0.056, 0.062],
        [-0.307, 0.048, 0.055],
        [-0.337, 0.051, 0.057],
        [-0.353, 0.053, 0.061],
        [-0.36, 0.05, 0.057],
        [-0.396, 0.046, 0.052],
        [-0.414, 0.053, 0.058],
        [-0.42, 0.052, 0.056],
      ],
    );
    const foot = p.joint();
    p.oval(n % 3 === 1 ? 0x562e1f : dark, [0, -0.024, 0.044], [0.061, 0.056, 0.134]);
    p.oval(n % 3 === 1 ? dark : ivory, [0, -0.065, 0.054], [0.063, 0.019, 0.142]);
    p.box(0x635954, [0, 0.013, 0.071], [0.084, 0.016, 0.061]);
    const arm = p.joint();
    p.oval(coat, [0, -0.022, 0], [0.073, 0.078, 0.076]);
    p.cloth(
      coat,
      [0, 0, 0],
      [
        [0.005, 0.071, 0.076],
        [-0.19, 0.068, 0.071],
        [-0.31, 0.056, 0.061],
      ],
    );
    const wrist = p.joint();
    p.oval(coat, [0, 0.003, 0], [0.058, 0.06, 0.065]);
    p.cloth(
      coat,
      [0, 0, 0],
      [
        [0.005, 0.058, 0.063],
        [-0.128, 0.059, 0.063],
        [-0.257, 0.044, 0.054],
      ],
    );
    p.oval(face, [0, -0.303, 0], [0.027, 0.073, 0.041]);
    p.oval(face, [-s * 0.014, -0.295, 0.032], [0.013, 0.039, 0.018]);
    return { s, thigh, shin, foot, arm, wrist };
  });
  return { body, head, limbs };
}

export function buildCrowd(living: boolean, options = preferences) {
  const p = new People();
  const actors = Array.from({ length: 26 }, (_, i) => ({
    path: null as Path | null,
    pose: undefined as Pose | undefined,
    ...tailor(p, i, living),
  }));
  const mesh = new T.SkinnedMesh(
    mergeGeometries(p.parts),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 }),
  );
  mesh.add(...p.bones);
  mesh.bind(new T.Skeleton(p.bones));
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const patch = new T.PlaneGeometry(1, 1, 12, 12).rotateX(-Math.PI / 2);
  const { position } = patch.attributes;
  const rgba = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const d = position.getX(i) ** 2 + position.getZ(i) ** 2;
    rgba[i * 4 + 3] = Math.max(0, 1 - 4 * d) ** 2 * 0.384;
  }
  patch.setAttribute('color', new T.BufferAttribute(rgba, 4));
  const shade = new T.InstancedMesh(
    patch,
    new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
    actors.length * 3,
  );
  shade.frustumCulled = false;
  shade.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const standardMesh = { geometry: mesh.geometry, material: mesh.material };
  let detail: typeof standardMesh | undefined;
  let active = -1;
  const starts = [0];
  let indices: Uint32Array | undefined;
  let high = false;
  function quality() {
    const next = living && options.quality === 'High';
    if (next === high) return high;
    high = next;
    // Only the clothes and face change. Reuse all live poses, route
    // assignments and the existing GPU bone texture when switching modes.
    if (high && !detail) {
      const clothes = new People();
      for (let i = 0; i < actors.length; i++) {
        const first = clothes.parts.length;
        tailor(clothes, i, true, true);
        let end = starts[i];
        for (let j = first; j < clothes.parts.length; j++) end += clothes.parts[j].index!.count;
        starts.push(end);
      }
      detail = { geometry: mergeGeometries(clothes.parts), material: woven() };
      indices = new Uint32Array(detail.geometry.index!.array);
      detail.geometry.index!.setUsage(T.DynamicDrawUsage);
    }
    const source = high ? detail! : standardMesh;
    mesh.geometry = source.geometry;
    mesh.material = source.material;
    return high;
  }
  // Exclude unused people and distant walkers behind the camera before
  // GPU skinning and shadow draws. Repack only when membership changes.
  function visible(mask: number) {
    if (!high || !indices || mask === active) return;
    active = mask;
    const index = mesh.geometry.index!;
    let count = 0;
    for (let i = 0; i < actors.length; i++) {
      if (!(mask & (1 << i))) continue;
      index.array.set(indices.subarray(starts[i], starts[i + 1]), count);
      count += starts[i + 1] - starts[i];
    }
    mesh.geometry.setDrawRange(0, count);
    index.clearUpdateRanges();
    if (count) {
      index.addUpdateRange(0, count);
      index.needsUpdate = true;
    }
  }
  function dispose() {
    mesh.skeleton.dispose();
    standardMesh.geometry.dispose();
    standardMesh.material.dispose();
    detail?.geometry.dispose();
    detail?.material.dispose();
    shade.material.dispose();
    shade.geometry.dispose();
    shade.dispose();
  }
  return { actors, mesh, shade, quality, visible, dispose };
}
type Crowd = ReturnType<typeof buildCrowd>;

const shadow = new T.Matrix4();
export function animateCrowd(
  { actors, shade, quality, visible: show }: Crowd,
  time: number,
  paths: Path[],
  camera: T.Vector3,
  ground?: (x: number, z: number) => number,
  forward?: T.Vector3,
) {
  const high = quality();
  let mask = 0;
  const candidates = paths
    .map((path) => {
      const pose = location(path, time);
      return { path, pose, d: (pose.x - camera.x) ** 2 + (pose.z - camera.z) ** 2 };
    })
    .filter((a) => a.d < 105 ** 2)
    // Keep a reacting pedestrian in the fixed pool until they recover.
    .sort((a, b) => Number(!!b.pose.fall) - Number(!!a.pose.fall) || a.d - b.d)
    .slice(0, actors.length);
  const visible = new Map(candidates.map((entry) => [entry.path.id, entry]));
  // Keep the same wardrobe as long as a walker remains nearby.
  for (const a of actors) {
    if (!a.path) continue;
    const entry = visible.get(a.path.id);
    visible.delete(a.path.id);
    a.path = entry?.path ?? null;
    a.pose = entry?.pose;
  }
  const unused = visible.values();
  let shadowIndex = 0;
  for (const [i, a] of actors.entries()) {
    if (!a.path) {
      const entry = unused.next().value;
      a.path = entry?.path ?? null;
      a.pose = entry?.pose;
    }
    if (a.canopy) a.canopy.position.y = -250;
    if (a.phone) a.phone.position.y = -250;
    if (!a.path || !a.pose) {
      for (const b of [a.body, a.head, ...a.limbs.flatMap((l) => [l.arm, l.wrist, l.thigh, l.shin, l.foot])])
        b.position.y = -250;
      continue;
    }
    const { x, z, moving = true, distance = time * a.path.speed, seated = false, fall } = a.pose,
      yaw = fall ? reactionYaw(a.pose.yaw, fall) : a.pose.yaw,
      sin = Math.sin(yaw),
      cos = Math.cos(yaw),
      scale = a.scale;
    if (high && (fall || !forward || (x - camera.x) * forward.x + (z - camera.z) * forward.z > -12))
      mask |= 1 << i;
    const elevation = ground?.(x, z) ?? 0;
    // Each foot samples its own support on hills. The existing flat maps
    // keep a constant sidewalk height and use zero for these corrections.
    const pavement = (u: number, v: number) =>
      ground
        ? (ground(x + scale * (u * cos + v * sin), z + scale * (v * cos - u * sin)) - elevation) / scale
        : 0;
    const place = (bone: T.Bone, u: number, y: number, v: number, pitch: number, twist = 0, lean = 0) => {
      bone.position.set(
        x + scale * (u * cos + v * sin),
        elevation + 0.14 + scale * y,
        z + scale * (v * cos - u * sin),
      );
      bone.rotation.set(pitch, yaw + twist, lean, 'YXZ');
      bone.scale.setScalar(scale);
    };
    const patch = (bone: T.Bone, w: number, d: number) => {
      shadow.makeScale(w, 1, d);
      shadow.premultiply(turn.makeRotationY(yaw));
      if (ground) {
        // Tilt each contact patch to the pavement underneath the shoe.
        const { x, z } = bone.position;
        shadow.elements[1] =
          ground(x + (cos * w) / 2, z - (sin * w) / 2) - ground(x - (cos * w) / 2, z + (sin * w) / 2);
        shadow.elements[9] =
          ground(x + (sin * d) / 2, z + (cos * d) / 2) - ground(x - (sin * d) / 2, z - (cos * d) / 2);
      }
      shadow.setPosition(
        bone.position.x,
        (ground?.(bone.position.x, bone.position.z) ?? 0) + 0.148 + (shadowIndex % 3) * 0.001,
        bone.position.z,
      );
      shade.setMatrixAt(shadowIndex++, shadow);
    };
    if (fall) {
      reactToCar(a, i, fall, place, patch, pavement);
      continue;
    }
    const grade = T.MathUtils.clamp(pavement(0, 0.5) - pavement(0, -0.5), -0.24, 0.24);
    const stride = (1.24 + 0.083 * Math.cos(i)) * scale;
    const phase = moving ? distance / stride + i * 0.39 : 0.25;
    const umbrella = !!a.canopy && atmosphere.rain.value > 0.42 && i % 4 !== 3 && !seated;
    const browsing = !!a.phone && !umbrella && (seated || (!moving && i % 2 === 0) || i % 7 === 3);
    const breath = high ? Math.sin(time * (1.45 + 0.27 * Math.cos(i)) + i * 1.8) : 0;
    const sway = high && !moving ? 0.012 * Math.sin(i + time * 0.78) : 0.016 * Math.sin(TAU * phase),
      hip = seated ? 0.446 / scale + 0.083 : 0.892 + 0.019 * Math.cos(2 * TAU * (phase - 0.226));
    // Rotate the shoulders opposite the advancing leg. The head follows
    // the neck with a smaller counter-rotation, or turns to the phone.
    const twist = high
      ? moving
        ? -0.117 * Math.cos(TAU * phase - 0.22)
        : 0.036 * breath
      : -0.081 * Math.cos(TAU * phase);
    const pitch = high
      ? (seated ? 0.167 : moving ? 0.078 : 0.04) + 0.012 * breath + (browsing ? 0.049 : 0)
      : 0.047;
    const lean = high ? (moving ? 0.022 * Math.sin(TAU * phase + 0.15) : -sway * 1.6) : -sway * 0.53;
    place(a.body, sway, hip, 0, pitch, twist, lean);
    if (high) {
      const glance = Math.sin(time * 0.7 + i * 2.34);
      const gaze = browsing ? 0.26 : 0.083 * Math.sin(time * 1.12 + i) + 0.32 * glance ** 7;
      place(
        a.head,
        sway - 0.59 * lean,
        hip + 0.594 * Math.cos(pitch) + 0.004 * breath,
        0.59 * Math.sin(pitch) + 0.009,
        (browsing ? 0.46 : 0.036) + 0.018 * breath,
        gaze + 0.19 * twist,
        -lean * 0.7,
      );
    } else {
      place(a.head, sway, hip + 0.593, 0.031, browsing ? 0.42 : 0.038, 0.107 * Math.sin(time * 0.86 + i));
    }
    patch(a.body, 0.78, 1.03);
    for (const { s, thigh, shin, foot, arm, wrist } of a.limbs) {
      // Each shoe stays fixed on the pavement through stance. A cosine swing
      // lifts the heel, then an equal-length two-link solve flexes the knee.
      const t = (phase + (s === 1 ? 0.5 : 0)) % 1;
      const swing = Math.max(0, 2 * t - 1);
      const rise = moving ? 0.088 * Math.sin(Math.PI * swing) : 0;
      const v = seated
        ? 0.474
        : moving
          ? (stride / scale) * (t < 0.5 ? 0.25 - t : -0.25 * Math.cos(Math.PI * swing))
          : 0.045 * s;
      const u = s * 0.09;
      const low = 0.084 + rise + pavement(u, v),
        dy = hip - low;
      const roll = Math.asin(-sway / 0.852);
      const length = 0.426 * Math.cos(roll);
      const bend = Math.acos(Math.min(1, Math.hypot(dy, v) / (2 * length)));
      const rot = Math.atan2(v, dy);
      const thighAngle = rot + bend;
      place(thigh, u + sway, hip, 0, -thighAngle, 0, roll);
      place(
        shin,
        u + sway / 2,
        hip - length * Math.cos(thighAngle),
        length * Math.sin(thighAngle),
        bend - rot,
        0,
        roll,
      );
      const toe = high
        ? rise * (1.4 + 3 * Math.cos(Math.PI * swing))
        : rise * 1.3 - 0.09 * swing * (1 - swing);
      place(foot, u, low, v, toe - Math.atan(grade), high ? s * 0.082 : 0);
      patch(foot, 0.31, 0.46);
      const swingAngle = high
        ? moving
          ? Math.cos(TAU * t - 0.24)
          : 0.075 * Math.sin(time + i + s)
        : Math.cos(TAU * t);
      const holding = s === 1 && (umbrella || browsing);
      const elbow = holding
        ? umbrella
          ? 1.5
          : 1.93
        : seated
          ? 0.98
          : high
            ? 0.41 + 0.068 * Math.sin(i * 3.2) - 0.16 * swingAngle + 0.04 * breath
            : ground
              ? 0.29 + 0.075 * Math.sin(i * 3.2) - 0.12 * swingAngle
              : 0.208;
      const angle = holding
        ? umbrella
          ? -0.07
          : 0.25
        : seated
          ? 0.53
          : high
            ? -(0.258 + 0.035 * Math.sin(i)) * swingAngle - 0.183 - 0.023 * breath
            : -(0.239 + 0.032 * Math.sin(i)) * swingAngle - (ground ? 0.15 : 0.076);
      const q = s * (a.w + (high ? 0.006 : 0.018)) + sway - (high ? 0.49 * lean : 0);
      const armY = hip + (high ? 0.469 : 0.489) + (high ? s * a.w * lean + 0.003 * breath : 0),
        armZ = (high ? 0.486 * Math.sin(pitch) : 0.021) - s * a.w * twist;
      const inward = high ? -s * (holding ? (umbrella ? 0.16 : 0.43) : seated ? 0.27 : 0.19) : 0;
      place(arm, q, armY, armZ, -angle, 0, s * 0.086);
      place(
        wrist,
        q + s * 0.026,
        armY - 0.309 * Math.cos(angle),
        armZ + 0.309 * Math.sin(angle),
        -angle - elbow,
        inward,
      );
      if (holding) {
        const accessory = umbrella ? a.canopy : a.phone;
        const handY = armY - 0.309 * Math.cos(angle) - 0.307 * Math.cos(angle + elbow);
        const reach = 0.307 * Math.sin(angle + elbow);
        const handZ = armZ + 0.309 * Math.sin(angle) + reach * Math.cos(inward);
        const handX = q + s * 0.026 + reach * Math.sin(inward);
        if (accessory)
          place(accessory, handX, handY, handZ, umbrella ? -0.13 : 0.37, -inward * 0.5, umbrella ? 0.11 : 0);
      }
    }
  }
  if (high) show(mask);
  shade.count = shadowIndex;
  shade.instanceMatrix.needsUpdate = true;
}
const turn = new T.Matrix4();

function Pedestrians({
  simulation,
  ix,
  iz,
  strolls,
  living = false,
  ground,
}: {
  simulation: TrafficSimulation;
  ix: number;
  iz: number;
  strolls?: Stroll[];
  living?: boolean;
  ground?: (x: number, z: number) => number;
}) {
  const crowd = useMemo(() => buildCrowd(living), [living]);
  const paths = useMemo(() => strolls ?? sidewalks(ix, iz, simulation.grid), [ix, iz, simulation, strolls]);
  const forward = useMemo(() => new T.Vector3(), []);
  useFrame(({ camera }) =>
    animateCrowd(
      crowd,
      simulation.time,
      paths,
      camera.position,
      ground,
      living && preferences.quality === 'High'
        ? forward.set(0, 0, -1).applyQuaternion(camera.quaternion)
        : undefined,
    ),
  );
  useEffect(() => crowd.dispose, [crowd]);
  return (
    <group name="Pedestrians" position-y={strolls ? -0.136 : 0}>
      <primitive object={crowd.mesh} />
      <primitive object={crowd.shade} />
    </group>
  );
}
export default memo(Pedestrians);
