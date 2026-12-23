'use client';

import { useEffect, useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { Parts, trim, dark, steel, sides, pi, paintMaterial, type V } from '../v003/vehicles/panels';
import type { Journey } from '../../lib/v005/journey';
import { isCity } from '../../lib/v006/isCity';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { preferences } from '../../lib/v007/preferences';
import { garage, transmission, vehicles } from '../../lib/v007/vehicle';

const mirrorBudget = {
  portrait: { width: 384, hz: 9 },
  Low: { width: 256, hz: 6 },
  Medium: { width: 512, hz: 12 },
  High: { width: 768, hz: 18 },
};

function instruments() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 214;
  const ctx = canvas.getContext('2d')!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  let last = '';
  function draw(speed: number) {
    const { vehicle } = garage();
    const { gear, rpm } = transmission(speed, vehicle);
    const kph = Math.round(Math.abs(speed) * 3.6),
      revs = Math.round(rpm / 100);
    const key = vehicle + ':' + gear + ':' + kph + ':' + revs;
    if (key === last) return;
    last = key;
    ctx.fillStyle = '#091018';
    ctx.fillRect(0, 0, 640, 214);
    ctx.fillStyle = '#ffcf81';
    ctx.textAlign = 'center';
    ctx.font = '600 21px system-ui';
    ctx.fillText(vehicles[vehicle].name.toUpperCase(), 316, 33);
    ctx.fillStyle = '#f3f7fc';
    ctx.font = 'bold 104px system-ui';
    ctx.fillText(String(kph), 316, 133);
    ctx.font = 'bold 24px system-ui';
    ctx.fillStyle = '#b1c2ce';
    ctx.fillText('km/h', 316, 165);
    ctx.font = 'bold 56px system-ui';
    ctx.fillStyle = '#fef9eb';
    ctx.fillText(gear === -1 ? 'R' : gear === 0 ? 'N' : 'D' + gear, 134, 112);
    ctx.font = 'bold 29px monospace';
    ctx.fillText(String(revs * 100), 506, 102);
    ctx.font = 'bold 19px system-ui';
    ctx.fillStyle = '#abb8c6';
    ctx.fillText('RPM', 506, 133);
    for (let i = 0; i < 56; i++) {
      ctx.fillStyle = i > revs * 0.834 ? '#233243' : i > 43 ? '#fe5c3d' : '#f6c17d';
      ctx.fillRect(42 + i * 10, 188, 7, 9);
    }
    map.needsUpdate = true;
  }
  return { map, draw };
}

// Draw only the streets around the player and the existing suggested
// route. No map requests or per-frame route searches in the cockpit.
function navigator() {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 246;
  const ctx = canvas.getContext('2d')!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = T.LinearFilter;
  let age = 1;
  const screen = new T.Mesh(new T.PlaneGeometry(0.249, 0.126), new T.MeshBasicMaterial({ map }));
  screen.position.set(0.243, -0.282, -0.526);
  screen.rotation.x = -0.12;
  function draw(j: Journey, dt: number) {
    age += dt;
    if (age < 0.21 || !isCity(j.campus)) return;
    age = 0;
    const [x, z] = j.pos;
    ctx.fillStyle = '#11262f';
    ctx.fillRect(0, 0, 480, 246);
    ctx.save();
    ctx.translate(240, 153);
    ctx.rotate(-j.yaw);
    ctx.translate(-x, -z);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const street of j.campus.nearStreets(x, z, 309)) {
      ctx.lineWidth = Math.max(3, j.campus.roadWidth(street.name) * 0.89);
      ctx.strokeStyle = '#486069';
      ctx.beginPath();
      for (const [px, pz] of street.path) ctx.lineTo(px, pz);
      ctx.stroke();
    }
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#ffbf73';
    ctx.beginPath();
    for (const [px, pz] of j.preview) ctx.lineTo(px, pz);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#142d35';
    ctx.fillRect(0, 0, 480, 46);
    ctx.fillStyle = '#d7ebed';
    ctx.font = '600 24px system-ui';
    ctx.fillText(j.street, 13, 32, 453);
    ctx.fillStyle = '#fafcfa';
    ctx.beginPath();
    ctx.moveTo(240, 124);
    ctx.lineTo(222, 174);
    ctx.lineTo(240, 164);
    ctx.lineTo(258, 174);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#162329';
    ctx.lineWidth = 3;
    ctx.stroke();
    map.needsUpdate = true;
  }
  return {
    draw,
    screen,
    dispose() {
      map.dispose();
      screen.material.dispose();
    },
  };
}

function dashboard() {
  const root = new T.Group(),
    rim = new T.Group();
  root.name = 'Cockpit';
  const dash = new Parts(),
    wheel = new Parts(),
    leather = 0x14171c,
    satin = 0x696d71;
  const cluster = instruments();
  dash.box(leather, [0, -0.545, -0.824], [4, 0.5, 0.47], [0.04, 0, 0], 0.065);
  dash.box(0x333137, [0, -0.446, -0.62], [4, 0.19, 0.117], [0.035, 0, 0], 0.024);
  dash.box(satin, [0, -0.373, -0.555], [4, 0.008, 0.009]);
  dash.box(0x15171c, [0, -0.396, -0.543], [4, 0.035, 0.024]);
  // A recessed central screen and two climate vents.

  const nav = navigator();
  root.add(nav.screen);
  for (const s of sides) {
    const x = 0.278 + s * 0.202;
    dash.box(dark, [x, -0.33, -0.588], [0.054, 0.126, 0.028], [0, 0, 0], 0.008);
    for (let i = 0; i < 7; i++) dash.box(satin, [x, -0.375 + i * 0.015, -0.571], [0.046, 0.004, 0.01]);
  }
  dash.box(trim, [0.243, -0.282, -0.55], [0.274, 0.148, 0.038], [-0.12, 0, 0], 0.014);
  dash.box(dark, [0.278, -0.437, -0.505], [0.326, 0.043, 0.036], [0, 0, 0], 0.01);
  for (const s of sides) {
    const x = 0.278 + s * 0.133;
    dash.rod(satin, [x, -0.437, -0.511], [x, -0.437, -0.477], 0.016, 0.016, 16);
  }
  for (let k = 0; k < 6; k++)
    dash.box(k === 3 ? 0x9c3739 : 0x717780, [0.199 + k * 0.031, -0.437, -0.486], [0.016, 0.004, 0.006]);
  // Separate the wheel and its spoke trim from the stationary cluster.
  const circle = (a: number): V => [0.146 * Math.sin(a), 0.146 * Math.cos(a), 0];
  for (let k = 0; k < 96; k++) {
    const a = (k * pi) / 48;
    wheel.rod(k === 0 || k === 95 ? 0xc59246 : leather, circle(a), circle(a + pi / 48), 0.015, 0.015, 12);
  }
  wheel.rod(dark, [0, 0, -0.038], [0, 0, 0.026], 0.063, 0.054, 40);
  for (const s of sides) {
    wheel.box(trim, [s * 0.087, 0, -0.01], [0.11, 0.036, 0.029], [0, 0, 0.035 * s], 0.009);
    wheel.box(satin, [s * 0.087, -0.014, 0.005], [0.09, 0.005, 0.005]);
    for (let i = 0; i < 3; i++)
      wheel.box(steel, [s * (0.07 + i * 0.013), 0.005, 0.006], [0.008, 0.004, 0.003]);
    wheel.rod(satin, [s * 0.018, -0.04, 0], [s * 0.03, -0.139, 0], 0.008);
    wheel.rod(steel, [0, -0.011, 0.03], [s * 0.017, 0.014, 0.03], 0.004);
  }
  const bin = new Parts();
  bin.box(leather, [0, 0, 0], [0.338, 0.129, 0.09], [0, 0, 0], 0.024);
  bin.box(satin, [0, 0.052, 0.014], [0.286, 0.006, 0.065]);
  const clusterGroup = new T.Group();
  const interior = paintMaterial();
  const leatherDash = new T.Mesh(dash.merge(), interior);
  const hub = new T.Mesh(wheel.merge(), interior);
  const bezel = new T.Mesh(bin.merge(), interior);
  const screen = new T.Mesh(new T.PlaneGeometry(0.29, 0.096), new T.MeshBasicMaterial({ map: cluster.map }));
  screen.position.z = 0.046;
  clusterGroup.add(bezel, screen);
  clusterGroup.rotation.x = -0.18;
  const wheelGroup = new T.Group();
  wheelGroup.rotation.x = -0.24;
  rim.add(hub);
  wheelGroup.add(rim);
  root.add(leatherDash, wheelGroup, clusterGroup);

  // A single low-frequency rear draw supplies all three horizontally
  // flipped mirrors. The outer two windows show the sides of that view.
  const back = new T.PerspectiveCamera(42, 3.2, 0.25, 1250);
  const target = new T.WebGLRenderTarget(512, 160);
  target.texture.name = 'Rear view';
  const mirrorMat = new T.MeshBasicMaterial({ map: target.texture });
  const bezelMat = new T.MeshBasicMaterial({ color: 0x10141b });
  const mirrors = [0, -1, 1].map((s) => {
    const group = new T.Group();
    const border = new T.Mesh(new RoundedBoxGeometry(1.07, 1.145, 0.08, 2, 0.039), bezelMat);
    const glass = new T.PlaneGeometry(1, 1);
    const uv = glass.attributes.uv;
    for (let i = 0; i < 4; i++) {
      const mid = s === 0 ? 0.5 : s < 0 ? 0.819 : 0.181;
      uv.setXY(
        i,
        mid + (0.5 - uv.getX(i)) * (s ? 0.36 : 0.74),
        0.51 + (uv.getY(i) - 0.5) * (s ? 0.68 : 0.61),
      );
    }
    const reflection = new T.Mesh(glass, mirrorMat);
    reflection.position.z = 0.041;
    const mount = new T.Mesh(new T.BoxGeometry(0.078, 4.5, 0.023), bezelMat);
    mount.position.set(s * -0.25, s ? -2.4 : 2.52, -0.05);
    mount.rotation.z = s ? -0.22 * s : 0;
    group.add(border, reflection, mount);
    root.add(group);
    return group;
  });
  const pillars = sides.map((s) => {
    const mesh = new T.Mesh(new T.BoxGeometry(0.052, 2.08, 0.075), interior);
    mesh.geometry.setAttribute(
      'finish',
      new T.Float32BufferAttribute(
        new Float32Array(mesh.geometry.attributes.position.count * 3).fill(0.19),
        3,
      ),
    );

    root.add(mesh);
    return mesh;
  });
  function arrange(fov: number, aspect: number) {
    const edge = Math.tan((fov * pi) / 360) * aspect;
    const x = aspect < 0.8 ? -0.039 : -Math.min(0.334, edge * 0.28);
    clusterGroup.position.set(0.695 * x, aspect < 0.8 ? -0.23 : -0.244, -0.693);
    wheelGroup.position.set(0.485 * x, aspect < 0.8 ? -0.31 : -0.267, aspect < 0.8 ? -0.49 : -0.462);
    const scale = Math.min(1, edge * 1.64);
    wheelGroup.scale.setScalar(scale);
    clusterGroup.scale.setScalar(scale * 0.79);
    for (let i = 0; i < mirrors.length; i++) {
      const m = mirrors[i],
        half = edge * 0.81;
      const width = i ? Math.min(0.206, 0.26 * half) : Math.min(0.39, 0.73 * half);
      m.scale.set(width, width / (i ? 1.86 : 3.84), 0.28);
      m.position.set(i ? sides[i - 1] * (half - width * 0.54) : half * 0.49, i ? -0.137 : 0.386, -0.81);
      if (i) {
        const pillar = pillars[i - 1];
        pillar.position.set(sides[i - 1] * edge * 0.877, 0.031, -0.893);
        pillar.rotation.z = sides[i - 1] * Math.min(0.31, edge * 0.262);
        pillar.scale.x = Math.min(1, edge);
      }
    }
  }
  return {
    root,
    back,
    target,
    rim,
    cluster,
    nav,
    mirrors,
    arrange,
    dispose() {
      root.traverse((node) => {
        if (node instanceof T.Mesh) node.geometry.dispose();
      });
      nav.dispose();
      target.dispose();
      for (const m of [interior, screen.material, mirrorMat, bezelMat, cluster.map]) m.dispose();
    },
  };
}

export default function Cockpit({ j, paused }: { j: Journey; paused: RefObject<boolean> }) {
  const cabin = useMemo(dashboard, []);
  useEffect(() => cabin.dispose, [cabin]);
  const timer = useMemo(() => ({ seconds: 0 }), []);
  useFrame(({ gl, scene, camera }, dt) => {
    const { view, mirrors } = garage();
    const { root, back, cluster, rim, target } = cabin;
    root.visible = false;
    if (!j.driving || j.immersion || view !== 'Cockpit') {
      timer.seconds = 1;
      return;
    }
    const eye = camera as T.PerspectiveCamera;
    root.position.copy(eye.position);
    root.quaternion.copy(eye.quaternion);
    cabin.arrange(eye.fov, eye.aspect);
    for (const m of cabin.mirrors) m.visible = mirrors;
    cluster.draw(j.speed);
    cabin.nav.draw(j, dt);
    rim.rotation.z = j.steer * 3.55;
    timer.seconds += dt;
    const level = preferences.quality;
    const { width, hz } = mirrorBudget[level === 'Medium' && eye.aspect < 0.8 ? 'portrait' : level];
    if (mirrors && timer.seconds >= 1 / hz && !paused.current) {
      if (target.width !== width) target.setSize(width, width / 3.2);
      timer.seconds = 0;
      back.position.copy(eye.position);
      back.rotation.set(-0.048, -j.yaw + pi, 0, 'YXZ');
      const previous = gl.getRenderTarget(),
        shadows = gl.shadowMap.needsUpdate;
      try {
        gl.shadowMap.needsUpdate = false;
        gl.setRenderTarget(target);
        gl.render(scene, back);
      } finally {
        gl.setRenderTarget(previous);
        gl.shadowMap.needsUpdate = shadows;
      }
    }
    root.visible = true;
  }, 0.5);
  return <primitive object={cabin.root} dispose={null} />;
}
