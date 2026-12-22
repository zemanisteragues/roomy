import * as T from 'three';
import type { RoomObject } from '../../../lib/v001/types';
import { Pieces, mix, tau, tone, type Vec } from './geometry';

const graphite = 0x211e1b,
  brass = 0xb58d59;

function pendant(p: Pieces, item: RoomObject) {
  const ceiling = 3.06;
  const bottom = ceiling - item.height;
  const r = item.width / 2;
  const shade = Math.min(2.7 * r, 0.72 * item.height);
  const neck = bottom + shade;
  p.rod('brass', brass, [0, ceiling - 0.025, 0], [0, ceiling, 0], 0.061, 0.067, 32);
  p.rod('paint', graphite, [0, neck, 0], [0, ceiling - 0.022, 0], 0.003);
  p.rod('brass', brass, [0, neck - shade * 0.06, 0], [0, neck + 0.017, 0], 0.037, 0.022, 28);
  // Ribbed basket with a warm diffuser inside. The cord and canopy follow the
  // measured drop, so short fixtures retain a visible gap above the shade.
  const shape = [
    [0.35, 0],
    [0.64, 0.12],
    [0.91, 0.31],
    [1, 0.55],
    [0.91, 0.8],
    [0.72, 0.94],
    [0.2, 1],
  ];
  p.lathe(
    'bulb',
    0xffeccf,
    [0, bottom, 0],
    shape.map(([x, y]) => [x * r * 0.965, y * shade]),
  );
  const wicker = mix(item.color, 0xc99c6d, 0.55);
  for (let n = 0; n < 24; n++) {
    const a = (tau * n) / 24;
    const rib = shape.map(([x, y]) => new T.Vector3(Math.cos(a) * x * r, y * shade, Math.sin(a) * x * r));
    p.add('timber', wicker, new T.TubeGeometry(new T.CatmullRomCurve3(rib), 10, 0.011 * r, 4), [
      0,
      bottom + 0.011 * r,
      0,
    ]);
  }
  p.add(
    'brass',
    brass,
    new T.TorusGeometry(0.35 * r, 0.014 * r, 6, 32),
    [0, bottom + 0.014 * r, 0],
    [Math.PI / 2, 0, 0],
  );
}

function softbox(p: Pieces, item: RoomObject) {
  const { width: w, depth: d, height: h } = item;
  const black = 0x181a1e,
    trim = 0x424346;
  // Three folding legs, spreader bars and a telescopic centre column.
  for (let i = 0; i < 3; i++) {
    const a = (tau * i) / 3;
    const x = Math.sin(a) * w * 0.49,
      z = Math.cos(a) * d * 0.47;
    p.rod('brass', graphite, [x, 0.014, z], [0, 0.22 * h, 0], 0.011);
    p.rod('brass', trim, [0, 0.083 * h, 0], [x * 0.52, 0.1056 * h + 0.007, z * 0.52], 0.006);
    p.rod('paint', black, [x, 0, z], [x, 0.024, z], 0.017);
    p.contact(x, z, 0.065, 0.065, 0.36, true);
  }
  const tilt = 0.19;
  const plateRadius = Math.min(w * 0.5 - 0.003, h * 0.2, d * 0.82);
  const depth = Math.min(d * 0.65, plateRadius * 1.5);
  const top = plateRadius * Math.cos(tilt) - depth * 0.5 * Math.sin(tilt);
  const pivot = h - top - 0.003;
  p.rod('brass', graphite, [0, 0.072 * h, 0], [0, 0.5 * h, 0], 0.017);
  p.rod('brass', trim, [0, 0.5 * h, 0], [0, pivot, 0], 0.012);
  for (const u of [0.086, 0.22, 0.5]) {
    p.rod('paint', black, [0, h * u - 0.023, 0], [0, h * u + 0.023, 0], 0.026);
    p.rod('brass', graphite, [0, h * u, 0], [0.045, h * u, 0], 0.009);
  }
  p.rod('paint', trim, [-0.055, pivot, 0], [0.055, pivot, 0], 0.032);
  // Model the hood as an inclined octagonal frustum. Match the tension
  // seams to the corners of the front rim, even when the fixture is tilted.
  const radius = plateRadius / Math.cos(Math.PI / 8);
  const axis: Vec = [Math.PI / 2 + tilt, 0, 0];
  const at = (x: number, y: number, z: number): Vec => [
    x,
    pivot + y * Math.cos(tilt) - z * Math.sin(tilt),
    z * Math.cos(tilt) + y * Math.sin(tilt),
  ];
  const shell = new T.CylinderGeometry(radius, radius * 0.26, depth, 8, 1, false, Math.PI / 8);
  p.add('paint', black, shell, [0, pivot, 0], axis);
  p.box('paint', trim, at(0, 0, -depth * 0.54), [0.117, 0.093, 0.134], 0.018, [tilt, 0, 0]);
  for (let n = 0; n < 8; n++) {
    const a = ((n + 0.5) * tau) / 8;
    const x = radius * Math.sin(a),
      y = radius * Math.cos(a);
    p.rod('paint', trim, at(0.26 * x, 0.26 * y, -depth / 2), at(x, y, depth / 2), 0.003);
  }
  const diffuser = new T.CylinderGeometry(radius * 0.94, radius * 0.94, 0.008, 8, 1, false, Math.PI / 8);
  p.add('paint', 0xf7f2e6, diffuser, at(0, 0, depth / 2 + 0.003), axis);
}

export function lamp(p: Pieces, item: RoomObject) {
  if (item.style === 'pendant') return pendant(p, item);
  if (item.style === 'softbox') return softbox(p, item);
  const { width: w, depth: d, height: h } = item;
  const r = Math.min(w, d) * 0.5;
  if (item.style === 'tabletop') {
    const shade = Math.min(0.48 * h, 1.54 * r),
      base = h - shade;
    p.contact(0, 0, 1.18 * r, 1.18 * r, 0.4, true, 0.002);
    p.rod('brass', graphite, [0, 0, 0], [0, 0.033 * h, 0], r * 0.57, r * 0.54, 32);
    p.rod('brass', brass, [0, 0.029 * h, 0], [0, base + shade * 0.52, 0], r * 0.064);
    p.lathe(
      'glass',
      0xd2e5ea,
      [0, 0.03 * h, 0],
      [
        [r * 0.34, 0],
        [r * 0.31, base * 0.69],
        [r * 0.2, base * 0.84],
      ],
    );
    p.lathe(
      'linen',
      tone(item.color, 0.83),
      [0, base, 0],
      [
        [r, 0],
        [r * 0.81, shade],
        [r * 0.78, shade],
        [r * 0.97, 0],
        [r, 0],
      ],
      1,
      40,
    );
    p.add('bulb', 0xffefd2, new T.SphereGeometry(Math.min(0.3 * r, 0.35 * shade), 16, 10), [
      0,
      base + shade * 0.48,
      0,
    ]);
    return;
  }
  const shade = Math.min(h * 0.36, r * 1.1);
  p.contact(0, 0, r * 1.53, r * 1.53, 0.46, true);
  p.rod('brass', graphite, [0, 0, 0], [0, 0.028, 0], r * 0.64, r * 0.61, 36);
  p.rod('brass', brass, [0, 0.02, 0], [0, h - shade / 2, 0], 0.013);
  p.lathe(
    'bulb',
    0xffedca,
    [0, h - shade, 0],
    [
      [r, 0],
      [r * 0.81, shade],
    ],
    1,
    40,
  );
}
