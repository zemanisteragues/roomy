'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Millimetres in the workshop, metres in the scene. The nose points towards -Z.
type Point = [number, number, number];
type Motion = { speed: number; steering: number };
const axle = 171,
  track = 109,
  radius = 46;
const amber = 0xffa111,
  ink = 0x15191e,
  trim = 0x30343a,
  steel = 0xb5bec1;
const corners = [
  [-track, -axle],
  [track, -axle],
  [-track, axle],
  [track, axle],
];
const range = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

// Merge the stationary parts by finish. Only the wheels move separately.
class Parts {
  private pieces: T.BufferGeometry[] = [];

  add(g: T.BufferGeometry, tint: number) {
    const piece = g.index ? g.toNonIndexed() : g;
    piece.deleteAttribute('uv');
    const c = new T.Color(tint);
    const colors = new Float32Array(piece.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    piece.setAttribute('color', new T.BufferAttribute(colors, 3));
    this.pieces.push(piece);
  }

  box(tint: number, pos: Point, size: Point, bevel = 0, rot: Point = [0, 0, 0]) {
    const shape = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new T.BoxGeometry(...size);
    this.add(
      shape.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot))).translate(...pos),
      tint,
    );
  }

  line(tint: number, thickness: number, ...points: Point[]) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    this.add(new T.TubeGeometry(curve, points.length * 2, thickness, 5), tint);
  }

  skin(tint: number, rows: Point[][]) {
    const cols = rows[0].length;
    const surface = new T.BufferGeometry();
    surface.setAttribute('position', new T.Float32BufferAttribute(rows.flat(2), 3));
    const indices: number[] = [];
    for (let row = 1; row < rows.length; row++) {
      for (let col = 1; col < cols; col++) {
        const i = (row - 1) * cols + col - 1;
        indices.push(i, i + cols, i + 1, i + 1, i + cols, i + cols + 1);
      }
    }
    surface.setIndex(indices);
    surface.computeVertexNormals();
    this.add(surface, tint);
  }

  finish() {
    return mergeGeometries(this.pieces);
  }
}

function wheel() {
  const rim = new Parts();
  const disc = (x: number, r: number, width: number, color: number) =>
    rim.add(new T.CylinderGeometry(r, r, width, 32).rotateZ(-Math.PI / 2).translate(x, 0, 0), color);
  disc(0, radius, 29, 0x17181a);
  disc(0, radius - 2, 36, 0x1e2024);
  disc(16, 32, 5, 0x73777a);
  disc(17, 29, 4, ink);
  disc(18, 23, 3, 0x5c6065);
  rim.add(new T.TorusGeometry(32, 1.9, 6, 32).rotateY(Math.PI / 2).translate(19, 0, 0), steel);
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI * i) / 5;
    rim.box(0xcdd0cd, [21, 18 * Math.cos(a), 18 * Math.sin(a)], [3, 23, 3.7], 0, [a + 0.13, 0, 0]);
    rim.box(0x363637, [18, 39 * Math.cos(a), 39 * Math.sin(a)], [1, 3, 8], 0, [a, 0, 0]);
  }
  disc(21, 10, 4, trim);
  disc(23, 5, 2, amber);
  return rim.finish();
}

function coachwork(body: Parts) {
  // Loft one side through a series of [depth, half width, crown height] sections.
  const sections = [
    [-272, 91, 93],
    [-266, 103, 102],
    [-244, 116, 118],
    [-222, 119, 123],
    [-171, 121, 128],
    [-120, 118, 130],
    [-100, 116, 130],
    [0, 116, 128],
    [100, 116, 132],
    [120, 118, 133],
    [171, 121, 137],
    [222, 119, 137],
    [238, 118, 135],
    [263, 110, 128],
    [271, 99, 122],
  ];
  const depths = new Set(sections.map((s) => s[0]));
  for (const center of [-axle, axle]) {
    for (const t of range(22)) depths.add(center + 51 * Math.cos(t * Math.PI));
    depths.add(center - 51.1).add(center + 51.1);
  }
  function profile(z: number) {
    const i = Math.max(
      1,
      sections.findIndex((s) => s[0] >= z),
    );
    const [a, wa, ha] = sections[i - 1],
      [b, wb, hb] = sections[i];
    const u = (z - a) / (b - a);
    return [T.MathUtils.lerp(wa, wb, u), T.MathUtils.lerp(ha, hb, u)];
  }
  const stations = [...depths].sort((a, b) => a - b);
  const deck = (z: number, x: number) => {
    const [w, h] = profile(z);
    return h - 4 * (x / (w - 19)) ** 2;
  };
  for (const side of [-1, 1]) {
    const shell = stations.map((z) => {
      const [w, h] = profile(z);
      const dz = Math.abs(z) - axle;
      const bottom = Math.abs(dz) > 51 ? 32 : radius + Math.sqrt(51 ** 2 - dz ** 2);
      return [
        [0, h],
        [w * 0.52, deck(z, w * 0.52)],
        [w - 19, h - 4],
        [w - 7, h - 8],
        [w - 1, h - 14],
        [w, h - 19],
        [w, bottom + 0.48 * (h - 19 - bottom)],
        [w - 4, bottom],
        [w - 28, bottom],
      ].map(([x, y]): Point => [x * side, y, z]);
    });
    body.skin(amber, shell);
    for (const end of [shell[0], shell[shell.length - 1]]) {
      body.skin(
        amber,
        end.slice(2, -1).map(([x, y, z]) => [
          [0, y, z],
          [x, y, z],
        ]),
      );
      body.skin(amber, [end.slice(0, 3), end.slice(0, 3).map(([x, , z]) => [x, end[2][1] - 1, z])]);
    }
    for (const center of [-axle, axle]) {
      // The contrasting lip rolls out over the wheel, then back into the well.
      body.skin(
        ink,
        range(28).map((t) => {
          const a = Math.PI * t;
          return [
            [59, 0],
            [57, 7],
            [52, 10],
            [50, 9],
            [50, -29],
          ].map(([r, d]): Point => {
            const z = center + Math.cos(a) * r;
            return [side * (profile(z)[0] + d), radius + Math.sin(a) * r, z];
          });
        }),
      );
    }
    body.box(ink, [side * 111, 32, 0], [18, 14, 235], 4);
    body.box(0xd7700d, [side * 120, 34, 0], [1.5, 3, 210]);
    body.line(
      0x84450d,
      0.9,
      [side * 115, 117, -102],
      [side * 116, 80, -99],
      [side * 114, 48, -91],
      [side * 113, 43, -81],
      [side * 113, 43, 63],
      [side * 114, 48, 70],
      [side * 116, 80, 81],
      [side * 116, 117, 85],
    );
    body.box(ink, [side * 117, 106, 56], [3, 6, 26], 1.5);
    body.box(steel, [side * 119, 107, 56], [3, 3, 21], 1.5);
    body.line(ink, 4, [side * 103, 134, -96], [side * 125, 143, -88]);
    body.box(ink, [side * 129, 145, -88], [27, 16, 14], 5);
    body.box(amber, [side * 129, 148, -91], [27, 12, 11], 5);
    body.box(steel, [side * 129, 145, -80], [21, 11, 2], 1);
  }
  body.box(ink, [0, 38, 0], [170, 22, 509], 7);
  body.box(ink, [0, 77, 0], [166, 64, 456], 12);
  // Offset bonnet and roof stripes with a narrow pinstripe.
  for (const [x, width] of [
    [-42, 25],
    [-22, 5],
  ]) {
    body.skin(
      ink,
      stations
        .filter((z) => z <= -100)
        .map((z) => [x - width / 2, x + width / 2].map((u): Point => [u, deck(z, u) + 1, z])),
    );
    body.box(ink, [x, 205, 56], [width, 1, 206]);
  }
}

function cabin(body: Parts, glass: Parts) {
  // Intersect the lower edge of the glass with the deck to avoid a visible gap.
  function pane(t: number, u: number, rear: boolean): Point {
    const w = 106 - 16 * t;
    const z = rear ? 250 - 88 * t - 15 * u * u : -130 + 73 * t + 14 * u * u;
    return [u * w, T.MathUtils.lerp(rear ? 130 : 126, 197, t) - 6 * u * u, z];
  }
  for (const rear of [false, true]) {
    const row = (t: number) => range(12).map((u) => pane(t, 2 * u - 1, rear));
    glass.skin(0x25313d, range(5).map(row));
    body.line(ink, 3, ...row(0.08));
    body.line(ink, 3, ...row(0.97));
  }
  for (const side of [-1, 1]) {
    const between = (t: number, u: number, inset = 0): Point => {
      const [x, y0, z0] = pane(t, side, false),
        [, y1, z1] = pane(t, side, true);
      return [x + side * inset, T.MathUtils.lerp(y0, y1, u), T.MathUtils.lerp(z0, z1, u)];
    };
    glass.skin(
      0x1c2936,
      range(6).map((t) => range(6).map((u) => between(t, u))),
    );
    for (const [a, b] of [
      [0, 0.045],
      [0.49, 0.53],
      [0.88, 1],
    ]) {
      body.skin(
        ink,
        range(6).map((t) => [between(t, a, 1), between(t, b, 1)]),
      );
    }
    for (const u of [0, 1]) body.line(ink, 4, ...range(5).map((t) => between(t, u)));
    body.line(ink, 3, ...range(8).map((u) => between(0.12, u)));
  }
  body.box(ink, [0, 192, 55], [188, 12, 221], 6);
  body.box(amber, [0, 198, 56], [188, 13, 218], 6);
  body.box(ink, [0, 198, 169], [201, 8, 42], 3, [-0.09, 0, 0]);
  body.box(amber, [0, 202, 173], [202, 5, 31], 2, [-0.09, 0, 0]);
  body.box(ink, [0, 208, 118], [9, 13, 29], 4, [-0.3, 0, 0]);
  body.line(ink, 2.6, [-15, 139, 243], [14, 144, 235], [70, 145, 227]);
  body.line(ink, 1.8, [2, 141, 240], [42, 144, 234], [78, 145, 225]);
  body.line(ink, 1.9, [-78, 129, -119], [-33, 133, -126], [9, 131, -127]);
  body.line(ink, 1.9, [15, 132, -126], [42, 132, -124], [80, 127, -120]);
}

function bumpers(body: Parts, lamps: Parts) {
  body.box(ink, [0, 90, 270], [204, 34, 11], 5);
  body.box(ink, [0, 38, 267], [208, 23, 22], 6);
  body.box(ink, [0, 37, -269], [207, 13, 20], 4);
  body.box(ink, [0, 64, -273], [124, 45, 9], 4);
  for (let y = 51; y <= 78; y += 7) body.box(trim, [0, y, -278], [108, 2, 1]);
  for (const s of [-1, 1]) {
    body.box(ink, [s * 79, 88, -269], [50, 25, 14], 7, [0, -s * 0.18, 0]);
    lamps.box(0xfff8e3, [s * 79, 93, -276], [39, 6, 3], 1.5, [0, -s * 0.18, 0]);
    lamps.box(0xffe2bb, [s * 94, 87, -273], [6, 12, 3], 1.5, [0, -s * 0.18, 0]);
    body.box(0x681212, [s * 73, 93, 275], [55, 21, 5], 2);
    lamps.box(0xff3123, [s * 71, 99, 278], [48, 4, 2], 1);
    lamps.box(0xff3326, [s * 92, 93, 278], [6, 14, 2], 1);
    lamps.box(0xff4830, [s * 79, 87, 278], [30, 4, 2], 1);
    lamps.box(0xffba68, [s * 58, 91, 278], [14, 3, 2], 1);
    body.box(0x921f16, [s * 88, 51, 273], [28, 5, 4], 2);
    for (const x of [24, 43]) body.box(trim, [s * x, 30, 270], [4, 13, 22]);
    for (const [r, z, c] of [
      [9, 273, steel],
      [6.8, 275, 0x0a0b0c],
    ]) {
      body.add(new T.CylinderGeometry(r, r, 12, 20).rotateX(Math.PI / 2).translate(s * 68, 34, z), c);
    }
  }
  lamps.box(0xfa281f, [0, 196, 190], [64, 3, 2]);
  body.box(steel, [0, 94, 276], [10, 10, 2], 1, [0, 0, Math.PI / 4]);
  body.box(ink, [0, 94, 278], [6, 6, 2], 0, [0, 0, Math.PI / 4]);
  body.box(ink, [0, 61, 271], [57, 23, 6], 2);
  body.box(0xebe6d6, [0, 61, 275], [50, 18, 2]);
  // Stencilled rally number on the registration plate.
  for (const x of [-9, -1]) body.box(ink, [x, 61, 277], [2, 12, 1]);
  for (const y of [56, 66]) body.box(ink, [-5, y, 277], [8, 2, 1]);
  body.box(ink, [7, 66, 277], [10, 2, 1]);
  body.box(ink, [8, 61, 277], [2, 12, 1], 0, [0, 0, -0.48]);
}

function contactShadow() {
  const points: number[] = [],
    colors: number[] = [],
    faces: number[] = [];
  function patch(x: number, z: number, width: number, depth: number, opacity: number) {
    for (const r of [0, 0.55, 0.83, 1]) {
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI) / 12;
        points.push(x + width * r * Math.cos(a), 1.5, z + depth * r * Math.sin(a));
        colors.push(0, 0, 0, opacity * (1 - T.MathUtils.smoothstep(r, 0.3, 1)));
        if (r > 0) {
          const j = points.length / 3 - 1,
            k = i === 23 ? j - 23 : j + 1;
          faces.push(j - 24, k - 24, j, j, k - 24, k);
        }
      }
    }
  }
  patch(0, 0, 194, 372, 0.58);
  for (const [x, z] of corners) patch(x, z, 39, 69, 0.79);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  g.setIndex(faces);
  return g;
}

// A small reflection probe for the glass, independent of a room's panorama.
function reflections() {
  const faces = Array.from({ length: 6 }, (_, face) => {
    const bytes = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const u = x / 32 - 1,
          v = y / 32 - 1;
        const h = (face === 2 ? 1 : face === 3 ? -1 : -v) / Math.hypot(1, u, v);
        const sky = 8 + 65 * Math.max(h, 0);
        const strip = Math.abs(h - 0.48) < 0.045 && x % 21 > 2 ? 126 : 0;
        bytes.set([sky + strip, sky * 1.23 + strip, sky * 1.55 + strip, 255], 4 * (y * 64 + x));
      }
    return new T.DataTexture(bytes, 64, 64);
  });
  const map = new T.CubeTexture(faces);
  map.needsUpdate = true;
  return map;
}

function createCar() {
  const body = new Parts(),
    glass = new Parts(),
    lamps = new Parts();
  coachwork(body);
  cabin(body, glass);
  bumpers(body, lamps);
  return {
    body: body.finish(),
    glass: glass.finish(),
    lamps: lamps.finish(),
    tire: wheel(),
    shadow: contactShadow(),
    probe: reflections(),
  };
}

export default function Car({ motion }: { motion: Motion }) {
  const model = useMemo(createCar, []);
  const chassis = useRef<T.Group>(null);
  const wheels = useRef<(T.Mesh | null)[]>([]);
  useEffect(() => () => Object.values(model).forEach((resource) => resource.dispose()), [model]);
  useFrame((_, dt) => {
    const roll = T.MathUtils.clamp(-(motion.speed ** 2) * motion.steering * 0.012, -0.02, 0.02);
    if (chassis.current)
      chassis.current.rotation.z = T.MathUtils.damp(chassis.current.rotation.z, roll, 7, dt);
    wheels.current.forEach((wheel, i) => {
      if (!wheel) return;
      wheel.rotation.x -= (motion.speed * dt) / (radius / 1000);
      if (i < 2 && wheel.parent) wheel.parent.rotation.y = motion.steering;
    });
  });
  return (
    <group scale={0.001}>
      <mesh geometry={model.shadow}>
        <meshBasicMaterial vertexColors transparent depthWrite={false} />
      </mesh>
      <group ref={chassis}>
        <mesh geometry={model.body}>
          <meshPhongMaterial vertexColors side={T.DoubleSide} specular={0x474441} shininess={65} />
        </mesh>
        <mesh geometry={model.glass}>
          <meshPhongMaterial
            vertexColors
            side={T.DoubleSide}
            envMap={model.probe}
            combine={T.AddOperation}
            reflectivity={0.4}
            shininess={96}
          />
        </mesh>
        <mesh geometry={model.lamps}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
      </group>
      {corners.map(([x, z], i) => (
        <group key={i} position={[x, radius, z]}>
          <mesh
            geometry={model.tire}
            scale-x={Math.sign(x)}
            ref={(wheel) => {
              wheels.current[i] = wheel;
            }}
          >
            <meshPhongMaterial vertexColors shininess={24} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
