'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, memo } from 'react';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TrafficSimulation } from '../../lib/v002/traffic';

type Point = [number, number, number];
type Path = {
  vertical: boolean;
  side: number;
  sign: number;
  start: number;
  end: number;
  speed: number;
  offset: number;
};
const TAU = 2 * Math.PI;
const radius = 0.575;
const walks: Path[] = [];

// Follow both sides of a narrow loop with a continuous turn at either end.
// Split the east sidewalk of Exeter to leave the building approach unobstructed.
for (const vertical of [true, false])
  for (const side of [-1, 1])
    for (const sign of [-1, 1]) {
      const door = vertical && side === 1 && sign === 1;
      const end = door ? 20 : vertical ? 81 : 94;
      const speed = 1.22 + side * 0.082 + sign * 0.061 + (vertical ? 0.11 : 0);
      const start = 12.6;
      const loop = 2 * (end - start) + TAU * radius;
      const path = { vertical, side, sign, start, end, speed };
      walks.push({ ...path, offset: door ? 2 : loop - (sign === side ? 6 : 11) });
      if (door) walks.push({ ...path, start: 28, end: 81, offset: 5 });
      else if (vertical || sign === 1) walks.push({ ...path, offset: sign === 1 ? 15 : 29 });
    }
function location(path: Path, time: number) {
  const { start, end, side, sign, vertical } = path;
  const length = end - start,
    arc = radius * Math.PI;
  const d = (time * path.speed + path.offset) % (2 * (length + arc));
  const back = d >= length + arc;
  const t = back ? d - length - arc : d;
  const a = Math.max(0, (t - length) / radius);
  const direction = back ? -1 : 1;
  const longitudinal =
    sign * ((back ? end : start) + direction * (Math.min(length, t) + radius * Math.sin(a)));
  // Keep the guided approach to the lobby clear of the loop nearest the doors.
  const lane = end === 20 ? 9.87 : 8.925;
  const lateral = side * (lane - direction * radius * Math.cos(a));
  const along = direction * sign * Math.cos(a),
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
    const count = 12,
      g = new T.CylinderGeometry(1, 1, 1, count, rings.length - 1);
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const i = Math.round((0.5 - p.getY(j)) * (rings.length - 1));
      const [y, w, d] = rings[i];
      p.setXYZ(j, p.getX(j) * w, y, p.getZ(j) * d);
    }
    g.computeVertexNormals();
    this.add(g, color, pos);
  }
  box(color: number, pos: Point, size: Point, angle = 0) {
    this.add(new T.BoxGeometry(...size), color, pos, angle);
  }
}

const jackets = [
  0x284354, 0xbf6342, 0x6b7656, 0x304450, 0xd7ad70, 0x7c3434, 0x273533, 0xb78057, 0x385565, 0xada394,
  0x4d624e, 0x9a4b38, 0xd89436, 0x35445e,
];
const skin = [0xd09b77, 0x8b5338, 0xd7a57e, 0xefbc97, 0xb77851];
const dark = 0x282124,
  ivory = 0xefe2ce;

function tailor(p: People, n: number) {
  const coat = jackets[n % jackets.length],
    face = skin[n % skin.length];
  const pants = [0x29303c, 0x364e60, 0x4c433b, 0x272934][n % 4];
  const hair = [0x2a211c, 0x201d1d, 0x734630, 0x4b3025][n % 4];
  const scarf = [0xc68e50, 0x47434d, 0xd4c9ae, 0xa04b35, 0x35454d][n % 5];
  const tall = n % 3 === 0,
    slim = n % 2 === 1;
  const scale = tall ? 1.054 : slim ? 0.937 : 1;
  const body = p.joint();
  const w = slim ? 0.177 : 0.203;
  p.cloth(
    pants,
    [0, 0, 0],
    [
      [0.093, w * 0.82, 0.118],
      [-0.011, w * 0.86, 0.118],
      [-0.079, w * 0.69, 0.09],
    ],
  );
  const hem = slim ? -0.109 : -0.039;
  p.cloth(
    coat,
    [0, 0, 0],
    [
      [0.586, 0.094, 0.082],
      [0.55, w * 0.934, 0.11],
      [0.461, w, 0.138],
      [0.25, w * 0.863, 0.129],
      [0.06, w * 0.968, 0.14],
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
  p.box(0x3a3230, [0, 0.215, 0.137], [0.012, 0.436, 0.012]);
  for (let i = 0; i < 4; i++) p.oval(0xb19a6e, [0.003, 0.067 + 0.093 * i, 0.144], [0.009, 0.009, 0.008], 6);
  if (n % 3 !== 1) {
    p.cloth(
      scarf,
      [0, 0.573, 0],
      [
        [0.037, 0.102, 0.097],
        [-0.007, 0.135, 0.131],
        [-0.084, 0.12, 0.13],
      ],
    );
    p.box(scarf, [0.065, 0.407, 0.145], [0.084, 0.267, 0.026], 0.114);
    p.box(scarf, [-0.012, 0.45, 0.17], [0.083, 0.193, 0.021], -0.26);
  } else {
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
  const head = p.joint();
  p.oval(face, [0, 0.114, 0.013], [0.089, 0.126, 0.101], 12);
  p.oval(face, [0, 0.066, 0.051], [0.072, 0.071, 0.066]);
  p.oval(face, [0, 0.089, 0.117], [0.015, 0.023, 0.016], 6);
  p.oval(0x803f33, [0, 0.048, 0.115], [0.019, 0.004, 0.004], 6);
  for (const side of [-1, 1]) {
    p.oval(face, [0.088 * side, 0.102, 0.002], [0.012, 0.025, 0.014], 6);
    p.oval(dark, [0.034 * side, 0.113, 0.109], [0.009, 0.004, 0.005], 6);
    p.box(hair, [0.033 * side, 0.131, 0.106], [0.036, 0.006, 0.006], side * 0.06);
  }
  p.oval(hair, [0, 0.144, -0.026], [0.096, 0.105, 0.091], 10);
  p.oval(hair, [0, 0.195, 0.009], [0.097, 0.067, 0.112], 10);
  if (n % 3 === 2) {
    p.oval(scarf, [0, 0.198, 0.003], [0.109, 0.087, 0.12]);
    p.cloth(
      scarf,
      [0, 0.181, 0],
      [
        [0.027, 0.109, 0.122],
        [-0.018, 0.107, 0.126],
      ],
    );
  } else if (slim) {
    p.oval(hair, [0, 0.062, -0.071], [0.102, 0.132, 0.071]);
    if (n % 4 === 1) p.oval(hair, [0, 0.189, -0.098], [0.068, 0.066, 0.061]);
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
        [-0.36, 0.052, 0.058],
        [-0.429, 0.059, 0.063],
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
    p.oval(face, [0, -0.301, 0], [0.035, 0.073, 0.044]);
    return { s, thigh, shin, foot, arm, wrist };
  });
  return { scale, w, body, head, limbs };
}

function build() {
  const p = new People();
  const actors = walks.map((path, i) => ({ path, ...tailor(p, i) }));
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
function animate({ actors, shade }: Crowd, time: number) {
  let shadowIndex = 0;
  for (const [i, a] of actors.entries()) {
    const { x, z, yaw } = location(a.path, time),
      sin = Math.sin(yaw),
      cos = Math.cos(yaw),
      scale = a.scale;
    const stride = 1.285 * scale;
    const phase = (time * a.path.speed) / stride + i * 0.39;
    const sway = 0.024 * Math.sin(TAU * phase),
      hip = 0.892 + 0.019 * Math.cos(2 * TAU * (phase - 0.226));
    const place = (bone: T.Bone, u: number, y: number, v: number, pitch: number, twist = 0, lean = 0) => {
      bone.position.set(x + scale * (u * cos + v * sin), 0.14 + scale * y, z + scale * (v * cos - u * sin));
      bone.rotation.set(pitch, yaw + twist, lean, 'YXZ');
      bone.scale.setScalar(scale);
    };
    const patch = (bone: T.Bone, w: number, d: number) => {
      shadow.makeScale(w, 1, d);
      shadow.premultiply(turn.makeRotationY(yaw));
      shadow.setPosition(bone.position.x, 0.148 + (shadowIndex % 3) * 0.001, bone.position.z);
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
      const rise = 0.124 * Math.sin(Math.PI * swing);
      const v = (stride / scale) * (t < 0.5 ? 0.25 - t : -0.25 * Math.cos(Math.PI * swing));
      const low = 0.084 + rise,
        dy = hip - low;
      const roll = Math.asin(-sway / 0.852);
      const length = 0.426 * Math.cos(roll);
      const bend = Math.acos(Math.min(1, Math.hypot(dy, v) / (2 * length)));
      const rot = Math.atan2(v, dy);
      const thighAngle = rot + bend;
      const u = s * 0.09;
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
      place(foot, u, low, v, rise * 1.3 - 0.09 * swing * (1 - swing));
      patch(foot, 0.31, 0.46);
      const angle = -0.29 * Math.cos(TAU * t) - 0.053;
      const q = s * (a.w + 0.018) + sway;
      const armY = hip + 0.489,
        armZ = 0.021 - s * a.w * twist;
      place(arm, q, armY, armZ, -angle, 0, s * 0.086);
      place(
        wrist,
        q + s * 0.026,
        armY - 0.309 * Math.cos(angle),
        armZ + 0.309 * Math.sin(angle),
        -angle - 0.208,
      );
    }
  }
  shade.instanceMatrix.needsUpdate = true;
}
const turn = new T.Matrix4();

function Pedestrians({ simulation }: { simulation: TrafficSimulation }) {
  const crowd = useMemo(build, []);
  useFrame(() => animate(crowd, simulation.time));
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
    <group name="Back Bay pedestrians">
      <primitive object={crowd.mesh} />
      <primitive object={crowd.shade} />
    </group>
  );
}
export default memo(Pedestrians);
