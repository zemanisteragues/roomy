'use client';
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { vehicle, vehicles, type TrafficCar, type TrafficSimulation } from '../../lib/v002/traffic';

type V = [number, number, number];
const pi = Math.PI,
  sides = [-1, 1],
  dark = 0x161b20,
  trim = 0x293139,
  steel = 0xa5acb1;
const lerp = T.MathUtils.lerp;
const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

// Merge details into one draw per finish. Normals stay smooth within each panel.
class Parts {
  pieces: T.BufferGeometry[] = [];
  add(color: number, g: T.BufferGeometry) {
    const p = g.index ? g.toNonIndexed() : g;
    const tint = new T.Color(color),
      n = p.attributes.position.count;
    const rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) tint.toArray(rgb, i * 3);
    p.deleteAttribute('uv');
    p.setAttribute('color', new T.BufferAttribute(rgb, 3));
    this.pieces.push(p);
  }
  box(c: number, pos: V, size: V, rot: V = [0, 0, 0], bevel = 0) {
    const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new T.BoxGeometry(...size);
    this.add(c, g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot))).translate(...pos));
  }
  rod(c: number, from: V, to: V, r: number, r2 = r, n = 8) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to),
      v = b.clone().sub(a);
    const g = new T.CylinderGeometry(r2, r, v.length(), n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()));
    this.add(c, g.translate(...a.lerp(b, 0.5).toArray()));
  }
  strip(c: number, rows: V[][]) {
    const n = rows[0].length;
    const faces: number[] = [];
    for (let i = 1; i < rows.length; i++)
      for (let j = 1; j < n; j++) {
        const k = i * n + j;
        faces.push(k - 1, k, k - n, k - n, k - n - 1, k - 1);
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(rows.flat(2), 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    this.add(c, g);
  }
  transform(x: number, y: number, z: number, yaw: number) {
    this.pieces.forEach((g) => g.rotateY(yaw).translate(x, y, z));
  }
  merge() {
    return mergeGeometries(this.pieces);
  }
}

// Shared miniature environment for sunlit bodywork and shaded window glass.
// It does not change the scene's lighting or depend on external image servers.
function reflectionProbe() {
  const faces = Array.from({ length: 6 }, (_, face) => {
    const texels = new Uint8Array(64 * 64 * 4);
    for (let row = 0; row < 64; row++)
      for (let col = 0; col < 64; col++) {
        const y = face === 2 ? 1 : face === 3 ? -1 : 1 - row / 32;
        const skyline = 0.13 + 0.29 * Math.sin(Math.floor(col / 9) + face) ** 2;
        const sky = y > skyline,
          light = sky ? 183 - 89 * y : y < 0 ? 32 : col % 4 > 1 && row % 3 === 0 ? 94 : 54;
        texels.set([light, light * (sky ? 1.21 : 1), light * (sky ? 1.38 : 1.11), 255], (row * 64 + col) * 4);
      }
    return new T.DataTexture(texels, 64, 64);
  });
  const map = new T.CubeTexture(faces);
  map.colorSpace = T.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}
const probe = reflectionProbe();
const bodyMaterial = new T.MeshPhongMaterial({
  side: T.DoubleSide,
  vertexColors: true,
  specular: 0x555452,
  shininess: 78,
  envMap: probe,
  combine: T.AddOperation,
  reflectivity: 0.085,
});
const glassMaterial = new T.MeshPhongMaterial({
  side: T.DoubleSide,
  vertexColors: true,
  shininess: 94,
  envMap: probe,
  combine: T.AddOperation,
  reflectivity: 0.5,
});
const lampMaterial = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true });
const rimMaterial = new T.MeshPhongMaterial({ vertexColors: true, specular: 0x3c4045, shininess: 53 });
const shadowMaterial = new T.MeshBasicMaterial({
  side: T.DoubleSide,
  vertexColors: true,
  transparent: true,
  depthWrite: false,
});
const signalMaterial = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.62,
  side: T.DoubleSide,
});

function contact(w: number, l: number, track: number, axle: number) {
  const patches: T.BufferGeometry[] = [];
  const shade = (x: number, z: number, a: number, b: number, strength: number) => {
    const p = new T.PlaneGeometry(a * 2, b * 2, 12, 12).rotateX(-pi / 2);
    const v = p.attributes.position,
      rgba = new Float32Array(v.count * 4);
    for (let i = 0; i < v.count; i++) {
      const r = Math.sqrt(Math.sqrt((v.getX(i) / a) ** 4 + (v.getZ(i) / b) ** 4));
      rgba[i * 4 + 3] = strength * (1 - T.MathUtils.smoothstep(r, 0.42, 1));
    }
    p.setAttribute('color', new T.BufferAttribute(rgba, 4));
    patches.push(p.translate(x, 0.022, z));
  };
  shade(0, 0, w * 1.48, l * 1.25, 0.69);
  for (const side of sides) for (const end of sides) shade(side * track, end * axle, 0.245, 0.45, 0.86);
  return mergeGeometries(patches);
}

function wheels(track: number, r: number) {
  const p = new Parts();
  for (const side of sides) {
    const x = side * track;
    const disc = (distance: number, radius: number, depth: number, color: number) => {
      p.add(
        color,
        new T.CylinderGeometry(radius, radius, depth, 24)
          .rotateZ(pi / 2)
          .translate(x + side * distance, 0, 0),
      );
    };
    disc(0, r, 0.188, 0x15171a);
    disc(0, r * 0.93, 0.211, 0x202327);
    disc(0.108, r * 0.687, 0.015, steel);
    disc(0.117, r * 0.61, 0.01, dark);
    disc(0.124, r * 0.419, 0.009, 0x5a5959);
    for (let spoke = 0; spoke < 7; spoke++) {
      const a = (spoke * 2 * pi) / 7;
      p.box(
        0xc9ccd0,
        [x + side * 0.13, r * 0.3 * Math.cos(a), r * 0.3 * Math.sin(a)],
        [0.021, r * 0.601, 0.043],
        [a + 0.11, 0, 0],
      );
    }
    disc(0.132, 0.064, 0.016, steel);
    disc(0.143, 0.031, 0.009, dark);
  }
  return p.merge();
}

function buildModel(variant: number) {
  const spec = vehicle(variant);
  const van = spec.body === 'van',
    suv = spec.body === 'suv',
    taxi = spec.body === 'taxi';
  const w = spec.width / 2,
    l = spec.length / 2,
    paint = spec.color;
  const r = van ? 0.36 : suv ? 0.352 : 0.326,
    axle = l * 0.607,
    track = w - 0.116,
    arch = r + 0.046;
  const belt = van ? 1.094 : suv ? 1.007 : 0.914,
    roof = van ? 2.21 : suv ? 1.69 : 1.445;
  const body = new Parts(),
    glass = new Parts(),
    lights = new Parts(),
    brakes = new Parts();
  const edge = (z: number) => w - 0.174 * Math.max(0, (Math.abs(z / l) - 0.84) / 0.16) ** 2;
  const crown = (z: number) => belt + (0.063 * z) / l - 0.12 * Math.max(0, (-z / l - 0.58) / 0.42) ** 2;
  // Wheel arches are cut out of the flank at the actual tyre stations.
  const stations = steps(22).map((t) => l * (2 * t - 1));
  for (const a of [axle, -axle]) {
    stations.push(a - arch - 0.002, a + arch + 0.002, ...steps(14).map((t) => a + Math.cos(t * pi) * arch));
  }
  stations.sort((a, b) => a - b);
  for (const s of sides) {
    const flank = stations.map((z) => {
      const width = edge(z),
        y = crown(z),
        dz = Math.abs(z) - axle;
      const bottom = Math.abs(dz) < arch + 0.00001 ? r + Math.sqrt(Math.max(0, arch ** 2 - dz ** 2)) : 0.177;
      return [
        [0, y],
        [width * 0.76, y - 0.011],
        [width * 0.91, y - 0.03],
        [width - 0.016, y - 0.078],
        [width, y - 0.114],
        [width - 0.009, lerp(bottom, y - 0.114, 0.64)],
        [width - 0.027, bottom],
        [width - 0.24, bottom],
      ].map(([x, h]): V => [s * x, h, z]);
    });
    body.strip(paint, flank);
    for (const row of [flank[0], flank.at(-1)!]) {
      body.strip(
        paint,
        row.slice(0, -1).map((point) => [point, [0, point[1], point[2]]]),
      );
    }
    for (const a of [axle, -axle]) {
      body.strip(
        suv || van ? trim : paint,
        steps(14).map((t) =>
          [arch - 0.007, arch + 0.028].map((radius) => [
            s * (w - 0.004),
            r + Math.sin(pi * t) * radius,
            a + Math.cos(pi * t) * radius,
          ]),
        ),
      );
    }
    body.box(trim, [s * (w - 0.041), 0.179, 0], [0.04, 0.084, 2 * (axle - arch)]);
    body.box(suv ? steel : paint, [s * (w - 0.024), 0.226, 0], [0.027, 0.019, 2 * (axle - arch)]);
  }
  body.box(dark, [0, 0.388, 0], [w * 1.51, 0.383, l * 1.94]);

  // Sweep the cabin in from the waist to the roof. Windscreens, door glass
  // and pillars share the same perimeter so their joins stay watertight.
  const baseF = van ? -0.705 : -0.493,
    topF = van ? -0.43 : -0.159,
    baseB = van ? 0.965 : suv ? 0.938 : 0.805,
    topB = van ? 0.951 : suv ? 0.833 : 0.478;
  const pane = (u: number, t: number, back: boolean): V => {
    const z = l * lerp(back ? baseB : baseF, back ? topB : topF, t) + (back ? -1 : 1) * 0.071 * u ** 2;
    const y = lerp(crown(z) - 0.045, roof - 0.05, t) - 0.018 * u ** 2;
    return [w * u * lerp(0.937, van ? 0.895 : 0.798, t), y, z];
  };
  const side = (s: number, t: number, f: number, offset = 0): V => {
    const a = pane(s, t, false),
      b = pane(s, t, true);
    return [a[0] + s * offset, lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
  };
  for (const rear of [false, true]) {
    const row = (t: number) => steps(8).map((u) => pane(u * 2 - 1, t, rear));
    if (van && rear) body.strip(paint, [row(0), row(1)]);
    else {
      glass.strip(0x122031, steps(4).map(row));
      body.strip(dark, [row(0.023), row(0.07)]);
    }
    const top = row(1);
    body.strip(paint, [top, top.map(([x, , z]) => [x, roof - 0.019, z])]);
  }
  const roofF = topF * l,
    roofB = topB * l;
  body.box(
    paint,
    [0, roof - 0.044, (roofF + roofB) / 2],
    [w * (van ? 1.813 : 1.634), 0.098, roofB - roofF + 0.019],
    [0, 0, 0],
    0.035,
  );
  for (const s of sides) {
    const panel = (color: number, from: number, to: number, offset: number, group: Parts) => {
      group.strip(
        color,
        steps(4).map((t) => [side(s, t, from, offset), side(s, t, to, offset)]),
      );
    };
    panel(0x142334, 0, 1, 0, glass);
    panel(paint, 0, 0.035, 0.006, body);
    panel(dark, 0.035, 0.05, 0.006, body);
    panel(dark, 0.482, 0.523, 0.006, body);
    panel(paint, van ? 0.368 : 0.879, 1, 0.009, body);
    if (van) {
      body.strip(
        0x277f79,
        [0.42, 0.53].map((t) => [side(s, t, 0.38, 0.016), side(s, t, 0.996, 0.016)]),
      );
      body.strip(
        0xd9aa58,
        [0.35, 0.39].map((t) => [side(s, t, 0.38, 0.016), side(s, t, 0.996, 0.016)]),
      );
    }
    if (suv)
      body.box(
        trim,
        [s * w * 0.696, roof + 0.043, (roofF + roofB) / 2],
        [0.044, 0.066, roofB - roofF - 0.19],
        [0, 0, 0],
        0.02,
      );
    body.strip(
      steel,
      [0.046, 0.092].map((t) => [side(s, t, 0, 0.013), side(s, t, 1, 0.013)]),
    );
    for (const fraction of van ? [0.32] : [0.45, 0.83]) {
      const z = side(s, 0, fraction)[2];
      body.box(steel, [s * (w + 0.002), crown(z) - 0.151, z], [0.033, 0.034, 0.173], [0, 0, 0], 0.012);
      if (Math.abs(z) < axle - arch - 0.2) {
        body.rod(
          trim,
          [s * (w - 0.019), 0.232, z + 0.114],
          [s * w, crown(z) - 0.103, z + 0.114],
          0.005,
          0.005,
          4,
        );
      }
    }
    const mz = side(s, 0, 0.115)[2];
    body.rod(trim, [s * w * 0.87, belt + 0.02, mz - 0.07], [s * (w + 0.074), belt + 0.112, mz], 0.034);
    body.box(paint, [s * (w + 0.082), belt + 0.122, mz], [0.196, 0.119, 0.114], [0, 0, 0], 0.042);
    glass.box(0x4e5c71, [s * (w + 0.082), belt + 0.123, mz + 0.059], [0.152, 0.081, 0.008]);
    if (taxi) {
      for (let j = 0; j < 23; j++) {
        const z = (j - 11) * 0.083;
        body.box(dark, [s * (w - 0.006), 0.586 + (j % 2) * 0.05, z], [0.016, 0.05, 0.083]);
      }
    }
  }

  // Front and rear fascia, grille, daytime lamps and brake lights.
  for (const sign of sides) {
    body.box(trim, [0, 0.212, sign * (l - 0.008)], [w * 1.72, 0.106, 0.095], [0, 0, 0], 0.035);
    body.box(0xecebe3, [0, 0.447, sign * (l + 0.042)], [0.322, 0.156, 0.022]);
    for (let i = 0; i < 6; i++)
      body.box(
        i === 2 ? 0x983538 : 0x4a5870,
        [(i - 2.5) * 0.039, 0.444, sign * (l + 0.054)],
        [0.023, 0.053, 0.002],
      );
  }
  body.box(dark, [0, 0.485, -l - 0.009], [w * 1.035, 0.357, 0.057], [0, 0, 0], 0.026);
  for (let i = 0; i < 6; i++) body.box(0x525860, [0, 0.35 + i * 0.053, -l - 0.038], [w * 0.95, 0.012, 0.008]);
  body.box(steel, [0, 0.618, -l - 0.051], [0.091, 0.041, 0.023]);
  for (const s of sides) {
    const fx = s * w * 0.68,
      fy = crown(-l) - 0.119,
      by = crown(l) - 0.18;
    body.box(trim, [fx, fy, -l + 0.024], [0.365, 0.153, 0.136], [0, -s * 0.239, 0], 0.033);
    lights.box(0xfffbe9, [fx, fy + 0.026, -l - 0.05], [0.329, 0.047, 0.021], [0, -s * 0.239, 0]);
    lights.box(0xffbc5d, [fx + s * 0.145, fy - 0.022, -l - 0.013], [0.041, 0.076, 0.023], [0, -s * 0.239, 0]);
    body.box(0x7a1019, [fx, by, l - 0.019], [0.372, 0.153, 0.129], [0, s * 0.201, 0], 0.021);
    lights.box(0xc42e24, [fx, by + 0.013, l + 0.049], [0.342, 0.044, 0.013], [0, s * 0.201, 0]);
    brakes.box(0xff4033, [fx, by + 0.017, l + 0.062], [0.345, 0.091, 0.013], [0, s * 0.201, 0]);
    body.box(trim, [s * 0.586, 0.343, -l], [0.18, 0.071, 0.037]);
    lights.box(0xf7efdb, [s * 0.586, 0.351, -l - 0.021], [0.138, 0.024, 0.008]);
  }
  if (taxi) {
    body.box(dark, [0, roof + 0.02, 0], [0.64, 0.05, 0.27]);
    lights.box(0xffe595, [0, roof + 0.112, 0], [0.582, 0.165, 0.201]);
    // Taxi sign letters read from the front and rear.
    for (const s of sides) {
      const mark = (x: number, y: number, a: number, b: number, r = 0) =>
        body.box(dark, [s * x, roof + 0.11 + y, s * 0.104], [a, b, 0.008], [0, 0, s * r]);
      mark(-0.183, 0.046, 0.095, 0.024);
      mark(-0.183, 0, 0.024, 0.11);
      mark(-0.083, 0, 0.021, 0.115, -0.3);
      mark(-0.042, 0, 0.021, 0.115, 0.3);
      mark(-0.061, -0.017, 0.06, 0.018);
      mark(0.061, 0, 0.022, 0.124, -0.66);
      mark(0.061, 0, 0.022, 0.124, 0.66);
      mark(0.159, 0, 0.025, 0.11);
    }
  }
  return {
    shell: body.merge(),
    glass: glass.merge(),
    lights: lights.merge(),
    brakes: brakes.merge(),
    wheels: wheels(track, r),
    shadow: contact(w, l, track, axle),
    axle,
    r,
  };
}

const models = new Map<number, ReturnType<typeof buildModel>>();
function model(variant: number) {
  const id = variant % vehicles.length;
  if (!models.has(id)) models.set(id, buildModel(id));
  return models.get(id)!;
}
function Chassis({ variant, car }: { variant: number; car?: TrafficCar }) {
  const shape = model(variant);
  const root = useRef<T.Group>(null),
    front = useRef<T.Mesh>(null),
    back = useRef<T.Mesh>(null),
    lamps = useRef<T.Mesh>(null);
  useFrame(() => {
    if (!car || !root.current) return;
    root.current.position.set(car.x, 0, car.z);
    root.current.rotation.y = car.yaw;
    if (front.current && back.current)
      front.current.rotation.x = back.current.rotation.x = -car.progress / shape.r;
    if (lamps.current) lamps.current.visible = car.braking;
  });
  return (
    <group ref={root} dispose={null}>
      <mesh geometry={shape.shell} material={bodyMaterial} receiveShadow castShadow />
      <mesh geometry={shape.glass} material={glassMaterial} receiveShadow />
      <mesh geometry={shape.lights} material={lampMaterial} />
      {car && <mesh ref={lamps} geometry={shape.brakes} material={lampMaterial} />}
      <mesh geometry={shape.shadow} material={shadowMaterial} />
      <mesh
        ref={front}
        geometry={shape.wheels}
        material={rimMaterial}
        position={[0, shape.r, -shape.axle]}
        receiveShadow
      />
      <mesh
        ref={back}
        geometry={shape.wheels}
        material={rimMaterial}
        position={[0, shape.r, shape.axle]}
        receiveShadow
      />
    </group>
  );
}

export function ParkedCar({ variant }: { variant: number }) {
  return <Chassis variant={variant} />;
}

// Both pedestrian faces at a corner refer to the street parallel to the walk.
// Share the light geometry across all poles and toggle only the active lenses.
function buildSignals() {
  const hardware = new Parts();
  const displays: { group: Parts; on: (sim: TrafficSimulation) => boolean }[] = [];
  const post = 0x35423c;
  function mount(
    part: Parts,
    x: number,
    z: number,
    yaw: number,
    enabled?: (sim: TrafficSimulation) => boolean,
  ) {
    part.transform(x, 0, z, yaw);
    if (enabled) displays.push({ group: part, on: enabled });
    else hardware.pieces.push(...part.pieces);
  }
  for (const a of sides)
    for (const b of sides) {
      const x = a * 6.55,
        z = b * 6.55;
      const mast = a === b;
      const support = new Parts();
      support.rod(post, [0, 0.06, 0], [0, 0.46, 0], 0.172, 0.143, 12);
      support.rod(post, [0, 0.42, 0], [0, mast ? 6.44 : 3.32, 0], 0.102, 0.072, 12);
      for (const h of [0.15, 0.43, 1.4, 2.11, 2.64])
        support.rod(dark, [0, h, 0], [0, h + 0.048, 0], 0.12, 0.12, 12);
      mount(support, x, z, 0);
      for (const street of ['Newbury', 'Exeter'] as const) {
        const yaw = street === 'Newbury' ? (-a * pi) / 2 : b > 0 ? pi : 0;
        const box = new Parts(),
          walker = new Parts(),
          palm = new Parts();
        box.box(dark, [0, 2.37, 0.282], [0.472, 0.501, 0.234]);
        box.box(0x0a1013, [0, 2.37, 0.409], [0.412, 0.423, 0.029]);
        box.box(post, [0, 2.633, 0.333], [0.49, 0.035, 0.404]);
        const white = 0xf7fff4;
        walker.rod(white, [0.022, 2.507, 0.427], [0.022, 2.507, 0.446], 0.034, 0.034, 12);
        const stroke = (from: [number, number], to: [number, number], r = 0.018) =>
          walker.rod(white, [from[0], from[1], 0.435], [to[0], to[1], 0.435], r);
        stroke([0.015, 2.473], [-0.018, 2.354], 0.028);
        stroke([-0.018, 2.354], [-0.094, 2.211]);
        stroke([-0.018, 2.354], [0.062, 2.297]);
        stroke([0.062, 2.297], [0.069, 2.216]);
        stroke([0.014, 2.446], [0.095, 2.352]);
        stroke([0.014, 2.446], [-0.077, 2.424]);
        stroke([-0.077, 2.424], [-0.096, 2.364]);
        const orange = 0xff5725;
        palm.box(orange, [0, 2.337, 0.441], [0.181, 0.142, 0.015]);
        for (let finger = 0; finger < 4; finger++) {
          const h = [0.098, 0.134, 0.151, 0.125][finger];
          palm.box(orange, [(finger - 1.5) * 0.047, 2.406 + h / 2, 0.441], [0.036, h, 0.015]);
        }
        palm.box(orange, [0.104, 2.358, 0.44], [0.053, 0.134, 0.014], [0, 0, -0.61]);
        mount(box, x, z, yaw);
        mount(walker, x, z, yaw, (sim) => sim.walk(street));
        mount(palm, x, z, yaw, (sim) => !sim.walk(street));
      }
      if (!mast) continue;
      const street = a === 1 ? 'Exeter' : 'Newbury',
        yaw = a === 1 ? pi : pi / 2;
      const arm = new Parts();
      arm.rod(post, [0, 6.279, 0], [a * 7, 6.279, 0], 0.097, 0.058, 12);
      arm.rod(post, [0, 5.612, 0], [a * 2.03, 6.26, 0], 0.042);
      for (const offset of [a * 0.84, a * 6.55]) {
        const y = offset === a * 0.84 ? 4.044 : 5.405;
        arm.rod(post, [offset, y, 0], [offset, offset === a * 0.84 ? y + 0.04 : 6.31, 0], 0.05);
        if (offset === a * 0.84) arm.rod(post, [0, y, 0], [offset, y, 0], 0.057);
        arm.box(dark, [offset, y, 0], [0.567, 1.378, 0.175]);
        arm.box(0xd1a34a, [offset, y, 0.089], [0.541, 1.349, 0.018]);
        arm.box(0x101618, [offset, y, 0.106], [0.48, 1.292, 0.026]);
        for (const [i, aspect] of (['red', 'amber', 'green'] as const).entries()) {
          const h = y + (1 - i) * 0.408;
          arm.rod(0x20262a, [offset, h, 0.12], [offset, h, 0.169], 0.19, 0.19, 20);
          arm.rod([0x421a14, 0x392d1a, 0x103022][i], [offset, h, 0.17], [offset, h, 0.171], 0.154, 0.154, 20);
          arm.strip(
            dark,
            steps(12).map((t) =>
              [0.152, 0.344].map((d) => [offset + 0.186 * Math.cos(t * pi), h + 0.186 * Math.sin(t * pi), d]),
            ),
          );
          const light = new Parts();
          const color = [0xff2916, 0xffb014, 0x13ffc1][i];
          light.rod(color, [offset, h, 0.173], [offset, h, 0.184], 0.148, 0.148, 22);
          mount(light, x, z, yaw, (sim) => sim.signal(street) === aspect);
        }
      }
      mount(arm, x, z, yaw);
    }
  return {
    hardware: hardware.merge(),
    displays: displays.map((d) => ({ geometry: d.group.merge(), on: d.on })),
  };
}
let signalSet: ReturnType<typeof buildSignals> | undefined;
function Signals({ simulation }: { simulation: TrafficSimulation }) {
  const { hardware, displays } = useMemo(() => (signalSet ??= buildSignals()), []);
  const lights = useRef<T.Group>(null);
  useFrame(() => {
    lights.current?.children.forEach((mesh, i) => {
      mesh.visible = displays[i].on(simulation);
    });
  });
  return (
    <group dispose={null}>
      <mesh geometry={hardware} material={signalMaterial} castShadow receiveShadow />
      <group ref={lights}>
        {displays.map((d, i) => (
          <mesh key={i} geometry={d.geometry} material={lampMaterial} />
        ))}
      </group>
    </group>
  );
}

export default function Traffic({ simulation }: { simulation: TrafficSimulation }) {
  return (
    <group name="Traffic">
      {simulation.cars.map((car, i) => (
        <Chassis key={i} car={car} variant={car.variant} />
      ))}
      <Signals simulation={simulation} />
    </group>
  );
}
