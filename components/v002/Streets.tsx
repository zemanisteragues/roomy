'use client';
import { memo, useMemo, useEffect } from 'react';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from '../v001/furniture/materials';
import { hydrants, lamps, trees, parking, groundLevel } from '../../lib/v002/site';
import { ParkedCar } from './Traffic';

const turn = Math.PI / 2;
const asphalt = '#535760';
function tile(type: 'stone' | 'road') {
  const size = 1024,
    stone = type === 'stone',
    r = seeded(type);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  c.fillStyle = stone ? '#645d54' : asphalt;
  c.fillRect(0, 0, size, size);
  if (stone) {
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        const x = i * 128,
          y = j * 128,
          k = Math.round(r() * 15);
        c.fillStyle = 'rgb(' + (180 + k) + ',' + (172 + k) + ',' + (159 + k) + ')';
        c.fillRect(x, y, 127, 127);
        c.fillStyle = '#ffffff5e';
        c.fillRect(x, y, 127, 1);
        c.fillRect(x, y, 1, 127);
        c.strokeStyle = '#5c44301a';
        c.strokeRect(x + 4, y + 4, 118, 118);
      }
  }
  for (let i = 0; i < 1900; i++) {
    c.fillStyle = r() < 0.5 ? '#07061004' : '#eadccb08';
    c.beginPath();
    c.arc(r() * size, r() * size, r() ** 4 * 114, 0, Math.PI * 2);
    c.fill();
  }
  const data = c.getImageData(0, 0, size, size);
  for (let i = 0; i < data.data.length; i += 4) {
    const grain = (r() - 0.5) * (stone ? 22 : 49) + (r() < 0.03 ? 52 : 0);
    for (let k = 0; k < 3; k++) data.data[i + k] += grain;
  }
  c.putImageData(data, 0, 0);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

type V = [number, number, number];
class Batch {
  pieces: T.BufferGeometry[] = [];
  add(g: T.BufferGeometry, colour: string, x: number, y: number, z: number) {
    const c = new T.Color(colour),
      p = g.attributes.position;
    const rgb = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.toArray(rgb, i * 3);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    this.pieces.push(g.translate(x, y, z));
  }
  box(color: string, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    this.add(new T.BoxGeometry(w, h, d).rotateY(yaw), color, x, y, z);
  }
  pole(color: string, a: V, b: V, r: number, t = r, n = 9) {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a));
    const g = new T.CylinderGeometry(t, r, v.length(), n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()));
    this.add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  finish() {
    return mergeGeometries(this.pieces);
  }
}

function streetDetails() {
  const b = new Batch(),
    white = '#e2dfce',
    random = seeded('crossing');
  for (const vertical of [true, false])
    for (const dir of [-1, 1]) {
      const paint = (x: number, z: number, w: number, h: number, tint = white, yaw = 0, y = 0.006) => {
        b.box(
          tint,
          vertical ? x : z,
          y,
          vertical ? z : x,
          vertical ? w : h,
          0.006,
          vertical ? h : w,
          vertical ? yaw : -yaw,
        );
      };
      // Stripe the crossings and taper the granite curb into each curb cut.
      for (let j = -5.25; j < 6; j += 1.06) paint(j, dir * 8, 0.53, 2.78);
      for (const side of [-1, 1]) {
        paint(3.23 * side, dir * 65, 0.086, 106);
        paint(5.83 * side, dir * 65, 0.32, 110, '#777570');
        for (let i = 0; i < 65; i++)
          b.box(
            '#aaa499',
            vertical ? 6.075 * side : (10.8 + i * 1.91) * dir,
            0.076,
            vertical ? (10.8 + i * 1.91) * dir : 6.075 * side,
            vertical ? 0.185 : 1.905,
            0.143,
            vertical ? 1.905 : 0.185,
          );
        // Small metal utility grates and amber detectable warning strips.
        for (let j = 0; j < 6; j++)
          paint(5.8 * side, dir * (16 + j * 0.085), 0.31, 0.049, '#282a28', 0, 0.013);
        for (let dz = -1; dz < 1; dz += 0.092)
          b.box(
            '#b57439',
            vertical ? 7.06 * side : dir * (8 + dz),
            0.13,
            vertical ? dir * (8 + dz) : 7.06 * side,
            vertical ? 0.16 : 0.078,
            0.011,
            vertical ? 0.078 : 0.16,
          );
      }
      if ((vertical && dir === -1) || (!vertical && dir === 1)) paint(0, dir * 10.13, 6.25, 0.36);
      for (const dist of [17, 42]) {
        const tip = dir * dist,
          sign = vertical ? 1 : -1;
        paint(0, tip, 0.23, 3.56);
        for (const s of [-1, 1]) paint(0.39 * s, tip + sign, 0.22, 1.77, white, -0.49 * s * sign);
      }
      for (const dist of [22, 55]) {
        const x = vertical ? -1.44 : dir * dist,
          z = vertical ? dir * dist : 1.38;
        b.pole('#353536', [x, 0, z], [x, 0.011, z], 0.365, 0.365, 32);
        b.pole('#646159', [x, 0.011, z], [x, 0.014, z], 0.327, 0.327, 32);
        for (let i = -4; i <= 4; i++)
          b.box('#353536', x, 0.017, z + i * 0.058, Math.sqrt(0.094 - (i * 0.058) ** 2) * 1.92, 0.005, 0.018);
      }
    }
  const dark = '#243034';
  for (const [x, z] of lamps) {
    const pole = (a: number, t: number, r: number, top = r, color = dark) =>
      b.pole(color, [x, a, z], [x, t, z], r, top, 12);
    pole(0.12, 0.29, 0.2, 0.18);
    pole(0.29, 1.14, 0.154, 0.105);
    pole(1.14, 4.41, 0.087, 0.055);
    for (const y of [0.31, 0.87, 1.13, 4.24]) pole(y, y + 0.062, y > 2 ? 0.105 : 0.151);
    pole(4.31, 4.48, 0.11, 0.213);
    pole(4.48, 4.54, 0.23, 0.204);
    pole(4.54, 5.08, 0.176, 0.242, '#fef2cc');
    pole(5.08, 5.13, 0.295, 0.285);
    pole(5.13, 5.31, 0.28, 0.043);
    pole(5.31, 5.43, 0.064, 0.015);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      b.pole(
        dark,
        [x + 0.179 * Math.sin(a), 4.52, z + 0.179 * Math.cos(a)],
        [x + 0.25 * Math.sin(a), 5.1, z + 0.25 * Math.cos(a)],
        0.014,
      );
    }
  }
  for (const [x, z] of hydrants) {
    const red = '#b23f30';
    b.pole(red, [x, 0.13, z], [x, 0.78, z], 0.118, 0.116, 12);
    b.pole('#302b26', [x, 0.79, z], [x, 0.87, z], 0.147, 0.095);
    b.pole('#b05d39', [x, 0.87, z], [x, 0.93, z], 0.048);
    b.pole(red, [x - 0.18, 0.61, z], [x + 0.18, 0.61, z], 0.075);
    for (const i of [-1, 1]) b.pole('#c4ad82', [x + 0.18 * i, 0.61, z], [x + 0.195 * i, 0.61, z], 0.092);
  }
  for (const [x, z] of trees) {
    b.box('#65533c', x, 0.143, z, 1.16, 0.009, 1.16);
    for (let i = -6; i <= 6; i++) b.box('#393e38', x + i * 0.09, 0.154, z, 0.055, 0.01, 1.16);
    b.pole('#664d39', [x, 0.14, z], [x, 3.46, z], 0.185, 0.102);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4,
        l = 1.1 + random() * 0.6;
      const elbow: V = [x + 0.58 * Math.sin(a), 3.45 + random(), z + 0.58 * Math.cos(a)];
      b.pole('#594533', [x, 2.23 + random() * 0.96, z], elbow, 0.086, 0.057, 6);
      for (const d of [-0.52, 0.52])
        b.pole(
          '#66513d',
          elbow,
          [x + l * Math.sin(a + d), 4.2 + random() * 1.48, z + l * Math.cos(a + d)],
          0.056,
          0.017,
          5,
        );
    }
  }
  return b.finish();
}

function canopy() {
  const rng = seeded('maples');
  const canvas = document.createElement('canvas');
  const side = (canvas.width = canvas.height = 256);
  const c = canvas.getContext('2d')!;
  for (let i = 0; i < 845; i++) {
    const a = rng() * Math.PI * 2,
      r = 115 * Math.sqrt(rng());
    const v = Math.round((0.55 + 0.45 * rng()) * 255);
    c.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
    c.beginPath();
    c.ellipse(
      128 + r * Math.sin(a),
      128 + r * Math.cos(a),
      3 + rng() * 4,
      1.8 + rng() * 2,
      a,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  const map = new T.CanvasTexture(canvas);
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshStandardMaterial({ map, alphaTest: 0.46, side: T.DoubleSide, roughness: 1 }),
    trees.length * 72,
  );
  const tmp = new T.Object3D();
  let id = 0;
  for (const [x, z] of trees) {
    const tint = ['#667941', '#799343', '#587638', '#9b9a43', '#627e39'][Math.floor(rng() * 5)];
    const y = 5.55 + rng() * 0.64;
    for (let i = 0; i < 72; i++) {
      const a = rng() * Math.PI * 2,
        k = 2 * rng() - 1,
        d = Math.sqrt(1 - k * k) * (1.2 + rng() * 0.72);
      tmp.position.set(x + d * Math.cos(a), y + k * 1.83, z + d * Math.sin(a));
      tmp.rotation.set(rng() * 2.5, rng() * 6.28, rng() * 3);
      tmp.scale.setScalar(1.5 + rng() * 1.03);
      tmp.updateMatrix();
      mesh.setMatrixAt(id, tmp.matrix);
      mesh.setColorAt(id++, new T.Color(tint).multiplyScalar(0.95 + k * 0.37 + rng() * 0.42));
    }
  }
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function signTexture(text: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#105344';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#eeeede';
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, 502, 102);
  ctx.font = 'bold 67px Arial';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(text, 256, 80);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function Streets() {
  const { details, stone, tar, walks, leaves, signs } = useMemo(() => {
    const stone = tile('stone'),
      tar = tile('road');
    tar.repeat.set(32, 32);
    const bs = [];
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        for (const flip of [true, false]) {
          const w = flip ? 5.2 : 112,
            d = flip ? 117.2 : 5.2;
          const g = new T.PlaneGeometry(w, d, flip ? 26 : 112, flip ? 117 : 26).rotateX(-turn);
          g.translate(sx * (flip ? 8.6 : 67.2), 0, sz * (flip ? 64.6 : 8.6));
          const { position, uv } = g.attributes;
          for (let i = 0; i < position.count; i++) {
            const x = position.getX(i),
              z = position.getZ(i);
            position.setY(i, Math.max(0.001, groundLevel(x, z)));
            uv.setXY(i, x / 11, z / 11);
          }
          g.computeVertexNormals();
          bs.push(g);
        }
    return {
      details: streetDetails(),
      stone,
      tar,
      walks: mergeGeometries(bs),
      leaves: canopy(),
      signs: [signTexture('Newbury St'), signTexture('Exeter St')],
    };
  }, []);
  useEffect(
    () => () => {
      tar.dispose();
      stone.dispose();
      signs.forEach((m) => m.dispose());
      leaves.geometry.dispose();
      leaves.material.map?.dispose();
      leaves.material.dispose();
      leaves.dispose();
    },
    [tar, stone, leaves, signs],
  );
  return (
    <group>
      <mesh rotation-x={-turn} receiveShadow>
        <planeGeometry args={[330, 330]} />
        <meshStandardMaterial map={tar} roughness={0.93} />
      </mesh>
      <mesh geometry={walks} receiveShadow>
        <meshStandardMaterial map={stone} bumpMap={stone} bumpScale={0.002} />
      </mesh>
      <mesh geometry={details} receiveShadow castShadow>
        <meshStandardMaterial vertexColors />
      </mesh>
      <primitive object={leaves} />
      {[-1, 1].map((i) => (
        <group key={i} position={[i * 7.05, 0, -i * 10.3]}>
          <mesh position-y={1.94} castShadow>
            <cylinderGeometry args={[0.045, 0.058, 3.88, 10]} />
            <meshStandardMaterial color="#363c3b" />
          </mesh>
          {signs.map((m, j) => (
            <mesh key={j} rotation-y={j * turn} position-y={3.64 - j * 0.43} castShadow>
              <boxGeometry args={[1.86, 0.405, 0.043]} />
              <meshStandardMaterial map={m} />
            </mesh>
          ))}
        </group>
      ))}
      {parking.map(({ x, z, yaw, variant }, i) => (
        <group key={i} position={[x, 0.008, z]} rotation-y={yaw}>
          <ParkedCar variant={variant} />
        </group>
      ))}
    </group>
  );
}
export default memo(Streets);
