'use client';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as T from 'three';
import { Parts, dark, steel, trim, steps } from '../v003/vehicles/panels';
import type { Journey } from '../../lib/v005/journey';
import type { City } from '../../lib/v006/city';
import { aspect, walkLight, type SignalPost } from '../../lib/v007/traffic';

function build(city: City) {
  const root = new T.Group();
  root.name = 'Boston signal system';
  const outer = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.48,
    metalness: 0.43,
    side: T.DoubleSide,
  });
  const inner = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const limit = 165;
  const meshes: T.InstancedMesh[] = [];
  function batch(parts: Parts, lit = false) {
    const m = new T.InstancedMesh(parts.merge(), lit ? inner : outer, limit);
    m.count = 0;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.receiveShadow = !lit;
    meshes.push(m);
    root.add(m);
    return m;
  }
  const post = new Parts();
  const green = 0x354443;
  post.rod(green, [0, -0.24, 0], [0, 0.51, 0], 0.162, 0.143, 12);
  post.rod(green, [0, 0.5, 0], [0, 3.01, 0], 0.095, 0.08);
  for (const y of [0.27, 0.48, 1.38, 2.65, 2.99]) post.rod(trim, [0, y, 0], [0, y + 0.043, 0], 0.111);
  post.box(0xdfa638, [0, 1.12, 0.12], [0.147, 0.246, 0.11]);
  post.rod(steel, [0, 1.09, 0.166], [0, 1.09, 0.19], 0.044);
  post.box(dark, [0, 2.4, 0.25], [0.46, 0.5, 0.224]);
  post.box(0x070b0f, [0, 2.4, 0.366], [0.421, 0.421, 0.022]);
  post.box(green, [0, 2.658, 0.297], [0.51, 0.042, 0.407]);
  const poles = batch(post);

  // Pedestrian heads show an actual palm or walking person rather than
  // changing the entire black box from red to green.
  const wait = new Parts(),
    walk = new Parts();
  const red = 0xff5420,
    white = 0xe1fffd;
  wait.box(red, [0, 2.36, 0.39], [0.17, 0.135, 0.016]);
  for (let i = 0; i < 4; i++) {
    const h = [0.094, 0.13, 0.144, 0.113][i];
    wait.box(red, [(i - 1.5) * 0.047, 2.42 + h / 2, 0.39], [0.034, h, 0.016]);
  }
  wait.box(red, [0.1, 2.377, 0.39], [0.044, 0.122, 0.016], [0, 0, -0.61]);
  walk.rod(white, [0.02, 2.535, 0.391], [0.02, 2.535, 0.414], 0.036, 0.036, 10);
  const line = (u: number, v: number, x: number, y: number, w = 0.018) =>
    walk.rod(white, [u, v, 0.4], [x, y, 0.4], w);
  line(0.014, 2.491, -0.014, 2.37, 0.028);
  line(-0.014, 2.37, -0.094, 2.233);
  line(-0.014, 2.37, 0.078, 2.31);
  line(0.078, 2.31, 0.078, 2.231);
  line(0.01, 2.457, 0.098, 2.382);
  line(0.01, 2.457, -0.09, 2.424);
  line(-0.09, 2.424, -0.09, 2.35);
  const palms = batch(wait, true),
    walkers = batch(walk, true);

  const mast = new Parts();
  mast.rod(green, [0, 3, 0], [0, 6.28, 0], 0.081, 0.075, 10);
  mast.rod(green, [0, 6.16, 0], [-4.83, 6.16, 0], 0.091, 0.064, 10);
  mast.rod(green, [0, 5.33, 0], [-2.02, 6.16, 0], 0.037);
  mast.rod(green, [-3.7, 6.17, 0], [-3.7, 5.79, 0], 0.049);
  const colors = [0xff2711, 0xffb914, 0x21ffae];
  for (const [x, y] of [
    [-3.7, 5.14],
    [-0.36, 3.82],
  ]) {
    mast.box(dark, [x, y, 0], [0.553, 1.41, 0.186]);
    mast.box(0xe4ac30, [x, y, 0.096], [0.52, 1.367, 0.021]);
    mast.box(0x0d1214, [x, y, 0.114], [0.465, 1.301, 0.025]);
    for (let i = 0; i < 3; i++) {
      const h = y + (1 - i) * 0.41;
      mast.rod([0x481912, 0x432910, 0x13352b][i], [x, h, 0.13], [x, h, 0.162], 0.165, 0.165, 16);
      mast.strip(
        dark,
        steps(10).map((t) =>
          [0.12, 0.33].map((d) => [x + 0.182 * Math.cos(t * Math.PI), h + 0.182 * Math.sin(t * Math.PI), d]),
        ),
      );
    }
  }
  const masts = batch(mast);
  const lamps = colors.map((color, i) => {
    const lens = new Parts();
    for (const [x, y] of [
      [-3.7, 5.14],
      [-0.36, 3.82],
    ]) {
      const h = y + (1 - i) * 0.41;
      lens.rod(color, [x, h, 0.166], [x, h, 0.18], 0.153, 0.153, 16);
    }
    return batch(lens, true);
  });
  const signs = city.posts ?? [];
  const visible: SignalPost[] = [];
  const mx = new T.Matrix4();
  let lastX = Infinity,
    lastZ = Infinity,
    stamp = -1;
  function update(x: number, z: number, t: number) {
    // Stream static hardware infrequently and batch all posts by material.
    // Lenses only switch when the simulation clock crosses a half-second.
    if ((x - lastX) ** 2 + (z - lastZ) ** 2 > 35 ** 2) {
      lastX = x;
      lastZ = z;
      stamp = -1;
      visible.length = 0;
      for (const post of signs) if ((x - post.x) ** 2 + (z - post.z) ** 2 < 178 ** 2) visible.push(post);
      if (visible.length > limit) {
        const d = (a: SignalPost) => (a.x - x) ** 2 + (a.z - z) ** 2;
        visible.sort((a, b) => d(a) - d(b));
        visible.length = limit;
      }
    }
    if (stamp === Math.floor(t * 2)) return;
    stamp = Math.floor(t * 2);
    for (const m of meshes) m.count = 0;
    for (const post of visible) {
      const { x, z, arm, side } = post;
      const y = (city.pavement ?? city.ground)(x, z);
      const yaw = Math.atan2(arm.dx, arm.dz);
      mx.makeRotationY(yaw - (side * Math.PI) / 2).setPosition(x, y, z);
      poles.setMatrixAt(poles.count++, mx);
      const face = walkLight(arm, t) ? walkers : palms;
      face.setMatrixAt(face.count++, mx);
      if (side < 0 || !arm.incoming) continue;
      mx.makeRotationY(yaw).setPosition(x, y, z);
      masts.setMatrixAt(masts.count++, mx);
      const light = aspect(arm, t);
      const active = lamps[light === 'red' ? 0 : light === 'amber' ? 1 : 2];
      active.setMatrixAt(active.count++, mx);
    }
    for (const m of meshes) {
      m.visible = m.count > 0;
      if (m.visible) {
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0, m.count * 16);
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }
  return {
    root,
    update,
    dispose: () => {
      for (const m of meshes) {
        m.geometry.dispose();
        m.dispose();
      }
      outer.dispose();
      inner.dispose();
    },
  };
}

export default function Activity({ city, j }: { city: City; j: Journey }) {
  const hardware = useMemo(() => build(city), [city]);
  useEffect(() => hardware.dispose, [hardware]);
  useFrame(({ camera }) => hardware.update(camera.position.x, camera.position.z, j.traffic.time));
  return <primitive object={hardware.root} />;
}
