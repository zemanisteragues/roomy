'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, memo } from 'react';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TrafficSimulation } from '../../lib/v003/traffic';
import { district, type District } from '../../lib/v003/district';

type Point = [number, number, number];
export type Stroll = {
  id: string;
  speed: number;
  at: (time: number) => { x: number; z: number; yaw: number };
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
function location(path: Path, time: number) {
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

function tailor(p: People, n: number) {
  const coat = jackets[n % jackets.length],
    face = skin[n % skin.length];
  const pants = [0x29303c, 0x364e60, 0x4c433b, 0x272934][n % 4];
  const hair = [0x2a211c, 0x201d1d, 0x734630, 0x4b3025][n % 4];
  const scarf = [0xc68e50, 0x47434d, 0xd4c9ae, 0xa04b35, 0x35454d][n % 5];
  const tall = n % 3 === 0,
    slim = n % 2 === 1;
  const scale = (tall ? 1.065 : slim ? 0.947 : 1) + 0.016 * Math.sin(n);
  const body = p.joint();
  const w = (slim ? 0.167 : 0.194) + 0.016 * Math.sin(n * 0.977);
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
  return { scale, w, body, head, limbs };
}

function build() {
  const p = new People();
  const actors = Array.from({ length: 26 }, (_, i) => ({ path: null as Path | null, ...tailor(p, i) }));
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
  return { actors, mesh, shade };
}
type Crowd = ReturnType<typeof build>;

const shadow = new T.Matrix4();
function animate(
  { actors, shade }: Crowd,
  time: number,
  paths: Path[],
  camera: T.Vector3,
  ground?: (x: number, z: number) => number,
) {
  const candidates = paths
    .map((path) => {
      const { x, z } = location(path, time);
      return { path, d: (x - camera.x) ** 2 + (z - camera.z) ** 2 };
    })
    .filter((a) => a.d < 105 ** 2)
    .sort((a, b) => a.d - b.d)
    .slice(0, actors.length);
  const visible = new Map(candidates.map(({ path }) => [path.id, path]));
  // Keep the same wardrobe as long as a walker remains nearby.
  for (const a of actors) {
    if (a.path && !visible.delete(a.path.id)) a.path = null;
  }
  const newcomers = visible.values();
  let shadowIndex = 0;
  for (const [i, a] of actors.entries()) {
    if (!a.path) a.path = newcomers.next().value ?? null;
    if (!a.path) {
      for (const b of [a.body, a.head, ...a.limbs.flatMap((l) => [l.arm, l.wrist, l.thigh, l.shin, l.foot])])
        b.position.y = -250;
      continue;
    }
    const { x, z, yaw } = location(a.path, time),
      sin = Math.sin(yaw),
      cos = Math.cos(yaw),
      scale = a.scale;
    const elevation = ground?.(x, z) ?? 0;
    // Each foot samples its own support on hills. The existing flat maps
    // keep a constant sidewalk height and use zero for these corrections.
    const pavement = (u: number, v: number) =>
      ground
        ? (ground(x + scale * (u * cos + v * sin), z + scale * (v * cos - u * sin)) - elevation) / scale
        : 0;
    const grade = T.MathUtils.clamp(pavement(0, 0.5) - pavement(0, -0.5), -0.24, 0.24);
    const stride = (1.24 + 0.083 * Math.cos(i)) * scale;
    const phase = (time * a.path.speed) / stride + i * 0.39;
    const sway = 0.016 * Math.sin(TAU * phase),
      hip = 0.892 + 0.019 * Math.cos(2 * TAU * (phase - 0.226));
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
    const twist = -0.081 * Math.cos(TAU * phase);
    place(a.body, sway, hip, 0, 0.047, twist, -sway * 0.53);
    place(a.head, sway, hip + 0.593, 0.031, 0.038, 0.107 * Math.sin(time * 0.86 + i));
    patch(a.body, 0.78, 1.03);
    for (const { s, thigh, shin, foot, arm, wrist } of a.limbs) {
      // Each shoe stays fixed on the pavement through stance. A cosine swing
      // lifts the heel, then an equal-length two-link solve flexes the knee.
      const t = (phase + (s === 1 ? 0.5 : 0)) % 1;
      const swing = Math.max(0, 2 * t - 1);
      const rise = 0.088 * Math.sin(Math.PI * swing);
      const v = (stride / scale) * (t < 0.5 ? 0.25 - t : -0.25 * Math.cos(Math.PI * swing));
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
      place(foot, u, low, v, rise * 1.3 - 0.09 * swing * (1 - swing) - Math.atan(grade));
      patch(foot, 0.31, 0.46);
      const swingAngle = Math.cos(TAU * t);
      const elbow = ground ? 0.29 + 0.075 * Math.sin(i * 3.2) - 0.12 * swingAngle : 0.208;
      const angle = -(0.239 + 0.032 * Math.sin(i)) * swingAngle - (ground ? 0.15 : 0.076);
      const q = s * (a.w + 0.018) + sway;
      const armY = hip + 0.489,
        armZ = 0.021 - s * a.w * twist;
      place(arm, q, armY, armZ, -angle, 0, s * 0.086);
      place(
        wrist,
        q + s * 0.026,
        armY - 0.309 * Math.cos(angle),
        armZ + 0.309 * Math.sin(angle),
        -angle - elbow,
      );
    }
  }
  shade.count = shadowIndex;
  shade.instanceMatrix.needsUpdate = true;
}
const turn = new T.Matrix4();

function Pedestrians({
  simulation,
  ix,
  iz,
  strolls,
  ground,
}: {
  simulation: TrafficSimulation;
  ix: number;
  iz: number;
  strolls?: Stroll[];
  ground?: (x: number, z: number) => number;
}) {
  const crowd = useMemo(build, []);
  const paths = useMemo(() => strolls ?? sidewalks(ix, iz, simulation.grid), [ix, iz, simulation, strolls]);
  useFrame(({ camera }) => animate(crowd, simulation.time, paths, camera.position, ground));
  useEffect(
    () => () => {
      crowd.mesh.skeleton.dispose();
      crowd.mesh.geometry.dispose();
      crowd.mesh.material.dispose();
      crowd.shade.material.dispose();
      crowd.shade.geometry.dispose();
      crowd.shade.dispose();
    },
    [crowd],
  );
  return (
    <group name="Pedestrians" position-y={strolls ? -0.136 : 0}>
      <primitive object={crowd.mesh} />
      <primitive object={crowd.shade} />
    </group>
  );
}
export default memo(Pedestrians);
