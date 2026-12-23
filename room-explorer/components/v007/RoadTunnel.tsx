'use client';

import { useEffect, useMemo } from 'react';
import * as T from 'three';
import type { City } from '../../lib/v006/city';
import type { Tunnel } from '../../lib/v007/roads';
import { Model, canvas, colorMap } from '../v003/streets/geometry';

export function tunnelLining(t: Tunnel, ground: City['ground']) {
  const shell = new Model(),
    lamps = new Model();
  const { portal, exit, half, frame } = t;
  // Sweep each profile along the cut. Consecutive segments share their
  // end coordinates, including the sill and coping on steep approaches.
  type V = [number, number, number];
  const wallHeight = (d: number) =>
    Math.max(0.12, Math.min(5.25, 5.25 * Math.min((d - 16) / 76, (226 - d) / 68)));
  function sweep(
    side: number,
    k: number,
    w: number,
    lo: (d: number) => number,
    hi: (d: number) => number,
    color: number,
  ) {
    const vertices: number[] = [],
      indices: number[] = [],
      uv: number[] = [];
    function quad(a: V, b: V, c: V, d: V) {
      const i = vertices.length / 3;
      vertices.push(...a, ...b, ...c, ...d);
      indices.push(i, i + 1, i + 2, i + 2, i + 3, i);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    }
    function profile(d: number): V[] {
      const { x, z, nx, nz } = frame(d);
      const floor = ground(x, z);
      const p = (shift: number, dy: number): V => [
        x + nx * (side * k + shift),
        floor + dy,
        z + nz * (side * k + shift),
      ];
      return [p(-w, lo(d)), p(w, lo(d)), p(w, hi(d)), p(-w, hi(d))];
    }
    let previous = profile(18);
    quad(previous[0], previous[1], previous[2], previous[3]);
    for (let d = 20; d <= 226; d += 2) {
      const next = profile(d);
      for (let i = 0; i < 4; i++) quad(previous[i], next[i], next[(i + 1) % 4], previous[(i + 1) % 4]);
      previous = next;
    }
    quad(previous[3], previous[2], previous[1], previous[0]);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    shell.add(g, color);
  }
  for (const side of [-1, 1]) {
    sweep(side, half, 0.26, () => -0.3, wallHeight, 0x9b968e);
    sweep(
      side,
      half,
      0.318,
      (d) => wallHeight(d) - 0.13,
      (d) => wallHeight(d) + 0.07,
      0xbfb5a8,
    );
    sweep(
      side,
      half - 0.26,
      0.19,
      () => -0.08,
      () => 0.53,
      0x66625d,
    );
  }
  for (let d = 18; d < 226; d += 2) {
    const { x, z, nx, nz } = frame(d + 1);
    const y = ground(x, z),
      yaw = Math.atan2(-nz, nx);
    const covered = d >= portal && d < exit;
    for (const side of [-1, 1]) {
      const k = half * side;
      const a = x + k * nx,
        b = z + k * nz;
      if (!covered && d % 6 === 0) {
        const h = wallHeight(d + 1);
        shell.box(
          0x77746e,
          [a - 0.257 * side * nx, y + h * 0.5, b - 0.257 * side * nz],
          [0.024, h - 0.15, 0.037],
          yaw,
        );
      }
      if (covered) {
        shell.box(0xcdc7b3, [a - nx * 0.28 * side, y + 1.96, b - nz * 0.28 * side], [0.068, 2.64, 2.04], yaw);
        shell.box(0x347477, [a - nx * 0.3 * side, y + 1.33, b - nz * 0.3 * side], [0.079, 0.36, 2.04], yaw);
        if (d % 4 === 0)
          lamps.box(
            0xffcf5d,
            [a - nx * 0.47 * side, y + 0.44, b - nz * 0.47 * side],
            [0.058, 0.13, 0.34],
            yaw,
          );
        if (d % 6 === 0)
          lamps.box(0xfff9d9, [x + nx * side * 3, y + 4.99, z + nz * side * 3], [0.27, 0.12, 1.91], yaw);
      }
    }
    if (covered) {
      shell.box(0x666763, [x, y + 5.42, z], [10.65, 0.79, 2.05], yaw);
      shell.box(0x4a5840, [x, y + 5.92, z], [10.48, 0.37, 2.05], yaw);
      for (const k of [-3, 3]) shell.box(0x424343, [x + k * nx, y + 5, z + k * nz], [0.43, 0.11, 2.05], yaw);
      if (d % 10 === 0) shell.box(0x343837, [x, y + 4.96, z], [9.5, 0.2, 0.24], yaw);
    }
  }
  for (const d of [portal, exit]) {
    const { x, z, nx, nz } = frame(d);
    const y = ground(x, z),
      yaw = Math.atan2(-nz, nx);
    shell.box(0xb9b3a4, [x, y + 5.7, z], [11.3, 1.73, 1.25], yaw);
    for (const k of [-4.95, 4.95]) {
      const a = x + nx * k,
        b = z + nz * k;
      shell.box(0xa9a392, [a, y + 2.42, b], [0.84, 5.62, 1.16], yaw);
      for (let i = 0; i < 7; i++)
        shell.box(i % 2 ? 0x363838 : 0xf8ad2e, [a, y + 0.22 + i * 0.34, b], [0.85, 0.34, 1.18], yaw);
    }
  }
  return { shell: shell.finish(), lamps: lamps.finish() };
}

function build(city: City, t: Tunnel) {
  const root = new T.Group();
  root.name = 'I-93 South cut and cover';
  const c = canvas(1024, 160);
  c.fillStyle = '#224d41';
  c.fillRect(0, 0, c.canvas.width, 160);
  c.fillStyle = '#f4f1d6';
  c.textAlign = 'center';
  c.font = 'bold 77px sans-serif';
  c.fillText('I-93    •    4.5 m clearance', 512, 108);
  const sign = colorMap(c);
  const panel = new T.PlaneGeometry(7.75, 1.21);
  const printed = new T.MeshLambertMaterial({ map: sign, emissiveMap: sign, emissive: 0x44443e });
  for (const [d, side] of [
    [t.portal, 1],
    [t.exit, -1],
  ]) {
    const { x, z, nx, nz } = t.frame(d);
    const text = new T.Mesh(panel, printed);
    text.position.set(x - side * nz * 0.636, city.ground(x, z) + 5.73, z + side * nx * 0.636);
    text.rotation.y = Math.atan2(-nz * side, nx * side);
    root.add(text);
  }
  const { shell, lamps } = tunnelLining(t, city.ground);
  const jacket = new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x171510, side: T.DoubleSide });
  const light = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const body = new T.Mesh(shell, jacket);
  body.receiveShadow = body.castShadow = true;
  root.add(body, new T.Mesh(lamps, light));
  return {
    root,
    dispose() {
      for (const resource of [shell, lamps, panel, printed, sign, jacket, light]) resource.dispose();
    },
  };
}
export default function RoadTunnel({ city, tunnel }: { city: City; tunnel: Tunnel }) {
  const { root, dispose } = useMemo(() => build(city, tunnel), [city, tunnel]);
  useEffect(() => dispose, [dispose]);
  return <primitive object={root} dispose={null} />;
}
