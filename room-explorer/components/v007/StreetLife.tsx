'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useEffect } from 'react';
import * as T from 'three';
import type { City } from '../../lib/v006/city';
import type { Journey } from '../../lib/v005/journey';
import { Model } from '../v003/streets/geometry';

const iron = 0x272d31,
  metal = 0x9aabad,
  cream = 0xf1dfc4;
function coffeeCart() {
  const m = new Model(),
    teal = 0x155750,
    brass = 0xb89054;
  const oval = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
    m.add(new T.SphereGeometry(1, 12, 8).scale(w, h, d).translate(x, y, z), color);
  };
  // Two-tone umbrella with a hem, individual ribs and a brass finial.
  m.tube(brass, [-0.49, 0.83, 0.05], [-0.49, 2.52, 0.05], 0.026);
  oval(brass, -0.49, 2.51, 0.05, 0.057, 0.062, 0.057);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      color = i % 2 ? 0xc45034 : cream;
    m.add(
      new T.CylinderGeometry(0.04, 1.23, 0.344, 4, 1, true, a, Math.PI / 6).translate(-0.49, 2.29, 0.05),
      color,
    );
    m.add(
      new T.CylinderGeometry(1.23, 1.22, 0.129, 4, 1, true, a, Math.PI / 6).translate(-0.49, 2.057, 0.05),
      color,
    );
    m.tube(
      iron,
      [-0.49, 2.291, 0.05],
      [-0.49 + 1.194 * Math.sin(a), 2.114, 0.05 + 1.194 * Math.cos(a)],
      0.009,
    );
  }
  m.box(teal, [0, 0.587, 0.115], [1.76, 0.688, 0.691]);
  m.box(brass, [0, 0.285, 0.115], [1.786, 0.046, 0.699]);
  m.box(metal, [0, 0.93, 0.115], [1.844, 0.096, 0.751]);
  for (const side of [-1, 1]) {
    for (const z of [-0.09, 0.324]) {
      m.tube(iron, [0.765 * side, 0.155, z], [0.897 * side, 0.155, z], 0.164, 0.164, 16);
      m.add(
        new T.CylinderGeometry(0.113, 0.113, 0.152, 16)
          .rotateZ(Math.PI / 2)
          .translate(0.836 * side, 0.155, z),
        metal,
      );
    }
    for (let n = 0; n < 4; n++) m.box(brass, [side * (0.45 + 0.1 * n), 0.604, 0.472], [0.025, 0.44, 0.025]);
  }
  // Coffee cup emblem, enamel frame and steam lines.
  m.box(cream, [0, 0.597, 0.48], [0.649, 0.448, 0.032]);
  m.box(teal, [0, 0.555, 0.507], [0.213, 0.128, 0.033]);
  m.box(teal, [0, 0.465, 0.507], [0.306, 0.029, 0.033]);
  m.add(new T.TorusGeometry(0.046, 0.013, 5, 12).translate(0.121, 0.562, 0.51), teal);
  for (const x of [-0.046, 0.025]) m.tube(teal, [x, 0.655, 0.51], [x + 0.026, 0.741, 0.51], 0.012);
  // Thermos, tap, paper cups and a shallow produce tray.
  m.add(new T.CylinderGeometry(0.131, 0.138, 0.303, 14).translate(-0.694, 1.142, 0.18), metal);
  m.add(new T.CylinderGeometry(0.142, 0.142, 0.04, 14).translate(-0.694, 1.306, 0.18), iron);
  m.tube(iron, [-0.695, 1.078, 0.29], [-0.695, 1.078, 0.376], 0.022);
  for (const x of [-0.279, -0.174]) {
    m.add(new T.CylinderGeometry(0.048, 0.036, 0.152, 10).translate(x, 1.06, 0.21), cream);
    m.add(new T.CylinderGeometry(0.046, 0.041, 0.051, 10).translate(x, 1.05, 0.21), brass);
  }
  m.box(0x7a4632, [0.5, 1.013, 0.115], [0.596, 0.066, 0.358]);
  for (let i = 0; i < 12; i++)
    oval(
      i % 3 ? 0xbc4029 : 0xd5a044,
      0.293 + (i % 4) * 0.134,
      1.082,
      -0.003 + Math.floor(i / 4) * 0.113,
      0.064,
      0.061,
      0.062,
    );
  // The vendor leans into the counter, one hand resting beside the cups.
  const skin = 0xb88055,
    navy = 0x25374a;
  for (const s of [-1, 1]) {
    m.tube(navy, [0.07 + 0.126 * s, 0.046, -0.53], [0.07 + 0.09 * s, 0.924, -0.46], 0.073, 0.101);
    m.box(iron, [0.07 + 0.126 * s, 0.055, -0.475], [0.153, 0.127, 0.277]);
    m.tube(cream, [0.07 + 0.179 * s, 1.38, -0.45], [0.07 + 0.25 * s, 1.107, -0.323], 0.081, 0.069);
    m.tube(skin, [0.07 + 0.25 * s, 1.107, -0.323], [0.038 + 0.181 * s, 1.04, -0.02], 0.063, 0.046);
    oval(skin, 0.038 + 0.181 * s, 1.031, -0.017, 0.054, 0.046, 0.081);
  }
  oval(cream, 0.071, 1.19, -0.463, 0.231, 0.327, 0.151);
  m.box(teal, [0.07, 1.076, -0.336], [0.356, 0.54, 0.068]);
  m.tube(skin, [0.07, 1.433, -0.434], [0.07, 1.589, -0.405], 0.076);
  oval(skin, 0.07, 1.605, -0.373, 0.115, 0.151, 0.131);
  oval(iron, 0.07, 1.634, -0.443, 0.125, 0.141, 0.115);
  oval(teal, 0.07, 1.715, -0.393, 0.13, 0.093, 0.146);
  m.box(teal, [0.07, 1.719, -0.239], [0.211, 0.018, 0.134]);
  for (const s of [-1, 1]) oval(iron, 0.07 + 0.046 * s, 1.621, -0.252, 0.011, 0.009, 0.009);
  oval(skin, 0.07, 1.598, -0.24, 0.019, 0.028, 0.019);
  return m.finish();
}

function roadworks() {
  const m = new Model(),
    orange = 0xe46820;
  // Striped sawhorses enclose the pipes and stacked boards on both sides.
  for (const s of [-1, 1]) {
    const z = 0.8 * s;
    for (const x of [-0.859, 0.859]) {
      m.box(iron, [x, 0.047, z], [0.204, 0.116, 0.423]);
      m.box(metal, [x, 0.526, z], [0.081, 0.978, 0.084]);
    }
    for (const y of [0.402, 0.796]) {
      m.box(cream, [0, y, z], [2.148, 0.193, 0.074]);
      for (let i = -5; i <= 5; i++)
        m.add(new T.BoxGeometry(0.093, 0.206, 0.078).rotateZ(-0.42).translate(i * 0.193, y, z), orange);
    }
    m.add(new T.CylinderGeometry(0.074, 0.074, 0.09, 10).translate(0.859 * s, 1.052, z), orange);
    for (const end of [-1, 1]) {
      const x = end * 1.391;
      m.box(iron, [x, 0.035, z], [0.405, 0.091, 0.405]);
      m.add(new T.CylinderGeometry(0.035, 0.171, 0.602, 12).translate(x, 0.376, z), orange);
      m.add(new T.CylinderGeometry(0.061, 0.086, 0.095, 12).translate(x, 0.519, z), cream);
      m.add(new T.CylinderGeometry(0.109, 0.129, 0.083, 12).translate(x, 0.318, z), cream);
    }
    for (let k = 0; k < 3; k++)
      m.box(k === 1 ? 0xcda075 : 0xa47147, [0, 0.079 + k * 0.137, 0.243 + 0.183 * s], [2.004, 0.133, 0.174]);
    m.tube(0x68747c, [-1.08, 0.21, -0.328 + 0.18 * s], [1.08, 0.21, -0.328 + 0.18 * s], 0.174, 0.174, 14);
  }
  m.tube(0x657785, [-1.04, 0.504, -0.326], [1.07, 0.504, -0.326], 0.173, 0.173, 14);
  return m.finish();
}

export function streetBatches(city: City) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.73,
    metalness: 0.16,
    side: T.DoubleSide,
  });
  const group = new T.Group();
  group.name = 'Coffee carts and street works';
  const batches = (
    [
      ['cart', coffeeCart],
      ['works', roadworks],
    ] as const
  ).map(([kind, build]) => {
    const sites = city.installations?.filter((site) => site.kind === kind) ?? [];
    const mesh = new T.InstancedMesh(build(), material, sites.length);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    const placements = sites.map((site) => {
      // Fit the footprint to the pavement plane, keeping posts upright.
      const matrix = new T.Matrix4().makeRotationY(site.yaw).setPosition(site.x, site.y, site.z);
      matrix.elements[1] = site.gradeX;
      matrix.elements[9] = site.gradeZ;
      return { site, matrix };
    });
    return { mesh, placements };
  });
  let lastX = Infinity,
    lastZ = Infinity;
  function update(x: number, z: number) {
    if ((x - lastX) ** 2 + (z - lastZ) ** 2 < 64) return;
    lastX = x;
    lastZ = z;
    for (const { placements, mesh } of batches) {
      mesh.count = 0;
      for (const { site, matrix } of placements) {
        if ((x - site.x) ** 2 + (z - site.z) ** 2 > 136 ** 2) continue;
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
  }
  function dispose() {
    for (const { mesh } of batches) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    material.dispose();
  }
  return { group, update, dispose };
}

export default function StreetLife({ city, j }: { city: City; j: Journey }) {
  const view = useMemo(() => streetBatches(city), [city]);
  useFrame(() => {
    if (!j.inside && !j.visit) view.update(...j.pos);
  });
  useEffect(() => view.dispose, [view]);
  return <primitive object={view.group} dispose={null} />;
}
