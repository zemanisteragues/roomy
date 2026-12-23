import * as T from 'three';
import type { Vehicle } from '../../../lib/v007/vehicle';
import {
  Parts,
  paint,
  glass,
  dark,
  trim,
  steel,
  rubber,
  lamp,
  amber,
  sides,
  pi,
  steps,
  type V,
} from '../../v003/vehicles/panels';

// Dimensions in metres, centred on the same contact patch samples as the chase rig.
const axle = 1.38,
  track = 0.81,
  radius = 0.348,
  w = 0.942,
  l = 2.155;
const { lerp, smoothstep } = T.MathUtils;
const edge = 1.818,
  arch = radius + 0.029;
const carbon = 0x111319,
  bezel = 0x232023;
const width = (z: number) => w - 0.033 * Math.exp(-2.1 * z * z);
const belt = (z: number) => 0.876 + 0.056 * z - 0.076 * Math.max(0, -z - 1.15) ** 2;
const crown = (u: number) => 0.028 * (1 - u * u) + 0.032 * Math.exp(-((Math.abs(u) - 0.818) ** 2) * 144);
const curve = (u: number) => Math.sqrt(Math.max(0, 1 - u ** 6));

function shell(p: Parts) {
  // Continue the hood into the rear deck. The creases around the wheel wells
  // are real surface normals so reflections travel smoothly across them.
  const hood = (u: number, z: number): V => [u * width(z) * 0.913, belt(z) + crown(u), z];
  const stations = steps(40).map((t) => (t * 2 - 1) * edge);
  for (const sign of sides) {
    const a = sign * axle;
    stations.push(a - arch - 0.003, a + arch + 0.003, ...steps(24).map((t) => a + Math.cos(pi * t) * arch));
  }
  stations.sort((a, b) => a - b);
  p.strip(
    paint,
    steps(26).map((t) => steps(36).map((k) => hood(k * 2 - 1, (t * 2 - 1) * edge))),
  );
  for (const s of sides) {
    p.strip(
      paint,
      stations.map((z) => {
        const dw = Math.abs(z) - axle,
          base = belt(z),
          x = width(z) * s;
        const lower =
          Math.abs(dw) < arch + 1e-6
            ? radius + Math.sqrt(Math.max(0, arch * arch - dw * dw))
            : z > axle
              ? radius + 0.116 * smoothstep(z, axle + arch, edge)
              : 0.169;
        return [
          hood(s, z),
          [x * 0.958, base - 0.019, z],
          [x * 0.994, base - 0.062, z],
          [x, base - 0.103, z],
          [x * 0.995, base - 0.142, z],
          [x * 0.99, lerp(base - 0.147, lower, 0.17), z],
          [x * 0.973, lerp(base - 0.147, lower, 0.64), z],
          [x * 0.986, lerp(base - 0.147, lower, 0.95), z],
          [x * 0.986, lower, z],
          [x * 0.68, lower, z],
        ];
      }),
    );
    p.box(carbon, [s * 0.885, 0.165, 0], [0.086, 0.086, 2 * (axle - arch)], [0, 0, 0], 0.014);
    for (const a of [-axle, axle]) {
      p.strip(
        paint,
        steps(30).map((t) =>
          [arch - 0.005, arch + 0.015, arch + 0.036].map((r, i) => {
            const z = a + r * Math.cos(pi * t);
            return [s * (width(z) + [0.002, 0.006, -0.027][i]), radius + r * Math.sin(pi * t), z];
          }),
        ),
      );
    }
    for (const z of [-0.8, 0.44]) {
      p.strip(
        0x401a1f,
        steps(12).map((t) =>
          [0, 0.0055].map((k) => {
            const v = z + k + 0.09 * Math.cos(t * pi);
            return [s * width(v) * (0.985 + 0.015 * Math.cos(t * 2 * pi)), lerp(belt(v) - 0.1, 0.22, t), v];
          }),
        ),
      );
    }
    p.box(trim, [s * 0.919, 0.724, 0.326], [0.033, 0.036, 0.182], [0.05, 0, 0], 0.014);
    p.box(steel, [s * 0.929, 0.729, 0.326], [0.024, 0.023, 0.148], [0.05, 0, 0], 0.01);

    const rear = s > 0,
      z0 = s * edge;
    // Wrap the nose and tail around the quarters. The rear deck kicks up
    // to a low lip and turns back under itself above the smoked lenses.
    p.strip(
      paint,
      steps(60).map((t) => {
        const u = -s * Math.sin((t - 0.5) * pi),
          x = u * width(z0),
          c = curve(u),
          h = belt(z0);
        const u2 = u * u;
        const bottom = rear ? 0.377 + 0.087 * u2 : 0.169;
        const flare = rear ? 0.049 * Math.exp(-(((Math.abs(u) - 0.638) / 0.27) ** 2)) : 0;
        const z = s * (edge + c * (l - edge)),
          rise = rear ? 0.046 * c : -0.07 * c;
        return [
          hood(u, z0),
          [x * 0.913, h + crown(u) + rise * 0.42, lerp(z0, z, 0.66)],
          [x * 0.913, h + crown(u) + rise * 0.88, lerp(z0, z, 0.955)],
          [x * 0.913, h + crown(u) + rise, z],
          [x * 0.958, h - 0.019 + rise, z - s * 0.005 * c],
          [x * 0.994, h - 0.062 + rise * 0.32, z - s * 0.02 * c],
          [x, h - 0.103, z - s * 0.042 * c],
          [x * 0.995, h - 0.142, z - s * 0.049 * c],
          [x * 0.99, lerp(h - 0.147, bottom, 0.17), z - s * 0.052 * c],
          [x * 0.977, rear ? 0.654 + 0.03 * u2 : 0.537, z - s * 0.02 * c],
          [x * 0.973, rear ? 0.62 + 0.034 * u2 : 0.49, z + s * 0.012 * c],
          [x * 0.977, rear ? 0.59 + 0.032 * u2 : 0.462, z + s * 0.004 * c],
          [x * 0.991, rear ? 0.532 + 0.034 * u2 : 0.441, z + s * (0.005 + flare) * c],
          [x * 0.993, rear ? 0.468 + 0.023 * u2 : 0.421, z + s * (0.007 + flare) * c],
          [x * 0.986, bottom, z - s * 0.022 * c],
          [x * 0.68, bottom, z - s * 0.055 * c],
        ];
      }),
    );
  }
  p.box(rubber, [0, 0.386, 0], [1.33, 0.406, 3.68]);
}

function cabin(p: Parts, vehicle: Vehicle) {
  const utility = vehicle === 'suv',
    sedan = vehicle === 'sedan';
  const height = utility ? 1.674 : sedan ? 1.478 : 1.386;
  const span = utility ? 1.405 : sedan ? 0.915 : 0.575;
  const rearEdge = utility ? 1.816 : sedan ? 1.607 : 1.767;
  // Windscreens, side glass and roof share the same boundary curves.
  // Reverse the rear sheet so the shadow bias points out of the glass.
  const pane = (rear: boolean, t: number, u: number): V => {
    const a = rear ? rearEdge : -1.13,
      b = rear ? span : -0.31;
    const z = lerp(a, b, t) + (rear ? -1 : 1) * (0.121 - 0.05 * t) * u * u;
    const y = lerp(belt(z) + 0.049, height, t) + 0.062 * Math.sin(t * pi) - 0.046 * t * u * u;
    return [u * (lerp(0.808, utility ? 0.723 : 0.674, t) + 0.024 * Math.sin(pi * t)), y, z];
  };
  for (const rear of [true, false]) {
    const sheet = (colour: number, a: number, b: number) =>
      p.strip(
        colour,
        steps(14).map((v) => steps(24).map((u) => pane(rear, lerp(a, b, v), rear ? 1 - 2 * u : 2 * u - 1))),
      );
    sheet(trim, 0, 0.051);
    sheet(glass, 0.051, 0.955);
    sheet(carbon, 0.955, 1);
  }
  const roof = (t: number, u: number): V => {
    const a = pane(false, 1, u),
      b = pane(true, 1, u);
    return [a[0] + 0.015 * u * Math.sin(pi * t), a[1] + 0.072 * Math.sin(pi * t), lerp(a[2], b[2], t)];
  };
  p.strip(
    paint,
    steps(16).map((t) => steps(24).map((k) => roof(t, k * 2 - 1))),
  );
  // Hide the gap between the lower edge of each windscreen and the deck.
  for (const rear of [true, false]) {
    p.strip(
      dark,
      steps(24).map((k) => {
        const [x, y, z] = pane(rear, 0, 2 * k - 1);
        return [
          [x, y, z],
          [x, y - 0.067, z + (rear ? 0.026 : -0.026)],
        ];
      }),
    );
  }
  // Tapered roof antenna.
  for (const s of sides) {
    p.strip(
      paint,
      steps(10).map((t) => {
        const z = 0.148 + 0.235 * t;
        const y = roof((z + 0.31) / (span + 0.31), 0)[1];
        return [
          [s * 0.026 * Math.sin(pi * t), y - 0.015, z],
          [0, y + 0.072 * t ** 2, z],
        ];
      }),
    );
    const flank = (t: number, f: number): V => {
      const a = pane(false, t, s),
        b = pane(true, t, s),
        bow = Math.sin(f * pi);
      return [a[0] + s * 0.015 * bow, a[1] + (t * 0.072 + 0.007 * (1 - t)) * bow, lerp(a[2], b[2], f)];
    };
    const panel = (colour: number, a: number, b: number) =>
      p.strip(
        colour,
        steps(14).map((t) => steps(10).map((k) => flank(t, lerp(a, b, k)))),
      );
    panel(paint, 0, 0.044);
    panel(glass, 0.044, 0.495);
    panel(carbon, 0.495, 0.537);
    // Keep the glass and its trailing seal intact when the door opens.
    if (s < 0) for (const piece of p.pieces.slice(-2)) piece.name = 'driverPane';
    panel(glass, 0.537, 0.84);
    panel(paint, 0.84, 1);
    p.strip(
      paint,
      steps(30).map((k) => {
        const a = flank(0, k);
        return [
          a,
          [a[0] + 0.017 * s, a[1] - 0.004, a[2]],
          [width(a[2]) * s * 0.95, belt(a[2]) - 0.012, a[2]],
        ];
      }),
    );
    if (utility || sedan) {
      p.box(trim, [s * 0.926, 0.755, 0.842], [0.029, 0.035, 0.175], [0.05, 0, 0], 0.012);
      p.box(steel, [s * 0.938, 0.759, 0.842], [0.022, 0.016, 0.144], [0.05, 0, 0], 0.007);
      p.strip(
        0x191d25,
        steps(14).map((t) =>
          [0, 0.005].map((k) => {
            const v = 1.015 + k - 0.175 * Math.sin(t * pi);
            return [
              s * width(v) * (0.985 + 0.015 * Math.cos(t * 2 * pi)),
              lerp(belt(v) - 0.096, 0.233, t),
              v,
            ];
          }),
        ),
      );
    }
    if (utility) {
      // Satin running boards, luggage rails and a floating rear spoiler.
      p.box(trim, [s * 0.929, 0.225, 0], [0.07, 0.105, 1.964], [0, 0, 0], 0.02);
      for (const z of [-0.06, 1.179])
        p.box(trim, [s * 0.545, 1.705, z], [0.059, 0.112, 0.154], [0, 0, 0], 0.02);
      p.rod(steel, [s * 0.545, 1.758, -0.093], [s * 0.545, 1.758, 1.26], 0.024);
      p.box(trim, [s * 0.342, 1.674, 1.412], [0.685, 0.047, 0.236], [0.07, 0, 0], 0.019);
    }
    // Mirrors have a dark lower shell, blade signal and a glazed inset.
    p.rod(trim, [0.774 * s, 0.855, -0.839], [0.963 * s, 0.956, -0.81], 0.027);
    p.box(dark, [1.008 * s, 0.963, -0.81], [0.227, 0.122, 0.15], [0, s * 0.22, 0], 0.046);
    p.box(paint, [1.008 * s, 0.991, -0.829], [0.232, 0.091, 0.134], [0, s * 0.22, 0], 0.04);
    p.box(glass, [1.008 * s, 0.967, -0.739], [0.18, 0.082, 0.018], [0, s * 0.22, 0], 0.008);
    p.box(steel, [1.008 * s, 0.959, -0.888], [0.194, 0.009, 0.014], [0, s * 0.22, 0]);
  }
}

function nose(p: Parts) {
  p.box(carbon, [0, 0.326, -2.151], [1.02, 0.251, 0.102], [0, 0, 0], 0.044);
  p.box(carbon, [0, 0.172, -2.107], [1.5, 0.056, 0.214], [0, 0, 0], 0.026);
  for (let i = -9; i <= 9; i++) p.box(trim, [i * 0.048, 0.326, -2.2], [0.009, 0.192, 0.015]);
  for (const s of sides) {
    const light = (colour: number, from: number, to: number, y: number, h: number, d: number) =>
      p.strip(
        colour,
        steps(18).map((t) => {
          const u = lerp(from, to, t),
            x = s * w * u,
            z = -(edge + curve(u) * (l - edge) + d);
          const base = y + 0.068 * t ** 2;
          return [
            [x, base, z],
            [x, base + h * (1 - 0.3 * t), z],
          ];
        }),
      );
    light(dark, 0.379, 0.959, 0.503, 0.135, 0.019);
    light(lamp, 0.404, 0.941, 0.594, 0.024, 0.029);
    light(amber, 0.829, 0.926, 0.571, 0.012, 0.035);
    p.box(trim, [0.626 * s, 0.335, -2.123], [0.237, 0.188, 0.111], [0, -s * 0.21, 0], 0.047);
    p.box(lamp, [0.631 * s, 0.388, -2.184], [0.185, 0.017, 0.011], [0, -s * 0.21, 0]);
  }
}

function tail(p: Parts, running: Parts, stop: Parts, reverse: Parts, vehicle: Vehicle) {
  // The same shoulder curve carries the lens surround, running light,
  // brake segments and reversing lamps around both rear corners.
  const band = (
    parts: Parts,
    colour: number,
    s: number,
    from: number,
    to: number,
    y: number,
    h: number,
    offset: number,
    tilt = 0,
  ) =>
    parts.strip(
      colour,
      steps(Math.ceil((to - from) * 54)).map((t) => {
        const u = lerp(from, to, t),
          x = s * w * u,
          z = edge + curve(u) * (l - edge) + offset;
        const base = y + 0.073 * u ** 3 + tilt * t;
        return [
          [x, base, z],
          [x, base + h, z],
        ];
      }),
    );
  // A shallow carbon-fibre ducktail follows the rise at each corner.
  p.strip(
    carbon,
    steps(36).map((t) => {
      const u = 1 - 2 * t,
        x = 0.815 * u;
      const y = belt(edge) + crown(x / (w * 0.913)) + 0.043 * curve(x / w);
      const z = edge + curve(x / w) * (l - edge);
      const h = 0.016 * (1 - u ** 6);
      return [
        [x, y - 0.016, z - 0.082],
        [x, y + h, z - 0.014],
        [x, y + h + 0.008, z + 0.018],
        [x, y - 0.004, z + 0.017],
        [x, y - 0.018, z - 0.027],
      ];
    }),
  );
  for (const s of sides) {
    band(p, bezel, s, 0, 0.985, 0.694, 0.174, -0.006);
    band(p, 0x4c1016, s, 0.29, 0.966, 0.731, 0.112, -0.001);
    band(p, trim, s, 0, 0.96, 0.866, 0.008, 0.001);
    band(running, 0xff1b11, s, 0, 0.949, 0.816, 0.022, 0.008);
    band(running, 0xe6111a, s, 0.329, 0.93, 0.74, 0.016, 0.005, 0.004);
    band(running, 0xff1913, s, 0.927, 0.95, 0.744, 0.018, 0.01, 0.073);
    for (let i = 0; i < 7; i++) {
      const x = 0.37 + i * 0.077;
      band(stop, 0xff140b, s, x, x + 0.055, 0.76, 0.051, 0.008, 0.008);
    }
    band(reverse, 0xeff6ff, s, 0.194, 0.314, 0.746, 0.019, 0.006);
    // Chamfered bumper vents, retroreflectors and a sculpted valance.
    band(p, 0x370b12, s, 0.23, 0.877, 0.627, 0.009, 0.026, -0.037);
    band(p, carbon, s, 0.495, 0.909, 0.394, 0.047, 0.04, 0.028);
    band(p, 0x9b1421, s, 0.518, 0.879, 0.409, 0.019, 0.047, 0.021);
    p.strip(
      carbon,
      steps(36).map((t) => {
        const x = t * 0.912 * s;
        const z = 2.184 - 0.186 * t ** 6;
        const lift = 0.219 * smoothstep(t, 0.706, 0.929);
        return [
          [x, 0.442 + 0.059 * t * t, z - 0.065],
          [x, 0.384 + 0.062 * t * t, z],
          [x, 0.357 + 0.078 * t * t, z + 0.009],
          [x, 0.211 + lift, z - 0.016],
          [x, 0.204 + lift, z - 0.052],
          [x, 0.204 + lift, z - 0.216],
        ];
      }),
    );
    p.strip(
      rubber,
      steps(10).map((t) => {
        const z = lerp(1.766, 1.99, t);
        return [
          [s * 0.904, 0.46, z],
          [s * 0.896, 0.391, z],
          [s * 0.813, 0.353, z],
          [s * 0.65, 0.308, z],
        ];
      }),
    );
    // The rim and the recessed bore are separate surfaces, preserving the
    // bright metallic edge even when the camera is level with the exhausts.
    for (const dx of [-0.072, 0.072]) {
      const x = (0.536 + dx) * s;
      p.rod(0x869191, [x, 0.281, 2.09], [x, 0.281, 2.218], 0.068, 0.066, 28);
      p.rod(0x121318, [x, 0.281, 2.22], [x, 0.281, 2.226], 0.052, 0.052, 28);
      p.rod(0x070707, [x, 0.281, 2.227], [x, 0.281, 2.228], 0.044, 0.044, 28);
    }
    for (const x of [0.068, 0.223, 0.333]) {
      p.box(trim, [s * x, 0.233, 2.138], [0.019, 0.128, 0.196], [0.24, 0, 0], 0.006);
    }
    band(p, trim, s, 0, 0.34, 0.31, 0.013, 0.049, -0.025);
    for (let i = 0; i < 3; i++) {
      p.box(steel, [s * 0.753, 0.521 + 0.018 * i, 2.155], [0.061, 0.009, 0.018], [0, s * 0.43, s * 0.11]);
    }
  }
  p.box(dark, [0, 0.489, 2.17], [0.461, 0.25, 0.068], [0, 0, 0], 0.022);
  p.box(steel, [0, 0.489, 2.205], [0.399, 0.208, 0.012], [0, 0, 0], 0.005);
  p.box(carbon, [0, 0.611, 2.18], [0.483, 0.038, 0.058], [0, 0, 0], 0.018);
  // A polished chevron at the centre of the light bar.
  p.rod(0xcbd1ce, [0, 0.781, 2.164], [0, 0.781, 2.176], 0.061, 0.061, 32);
  p.rod(carbon, [0, 0.781, 2.177], [0, 0.781, 2.18], 0.049, 0.049, 32);
  for (const s of sides) p.rod(0xf6f7ff, [0, 0.757, 2.182], [s * 0.037, 0.802, 2.182], 0.008, 0.007);
  const stopPosition: V =
    vehicle === 'suv' ? [0, 1.662, 1.535] : vehicle === 'sedan' ? [0, 1.44, 1.039] : [0, 1.369, 0.706];
  stop.box(0xff1911, stopPosition, [0.44, 0.02, 0.018]);
}

export function grandTourer(vehicle: Vehicle = 'gt') {
  const p = new Parts(),
    run = new Parts(),
    stop = new Parts(),
    reverse = new Parts();
  shell(p);
  cabin(p, vehicle);
  nose(p);
  tail(p, run, stop, reverse, vehicle);
  // Encode the individual lighting circuits as finish IDs so all parts of
  // the moving body can be submitted in one draw.
  for (const [parts, id] of [
    [run, 2],
    [stop, 3],
    [reverse, 4],
  ] as const) {
    for (const g of parts.pieces) {
      const f = g.attributes.finish;
      for (let i = 0; i < f.count; i++) f.setXYZ(i, 0.18, 0.15, id);
      p.pieces.push(g);
    }
  }
  const geometry = p.merge();
  let offset = 0;
  for (const part of p.pieces) {
    if (part.name === 'driverPane') {
      geometry.userData.paneStart ??= offset;
      geometry.userData.paneEnd = offset + part.attributes.position.count;
    }
    offset += part.attributes.position.count;
  }
  return { shell: geometry, brake: null, axle, track, radius, w, l };
}

// Unit-radius wheel around the X axis. All four wheels share one instanced
// mesh. A rounded shoulder turns into three channels across the tire tread.
export function alloy() {
  const p = new Parts();
  const turn = (colour: number, profile: number[][]) =>
    p.strip(
      colour,
      steps(48).map((t) => profile.map(([x, r]) => [x, r * Math.cos(2 * pi * t), r * Math.sin(2 * pi * t)])),
    );
  const silver = 0xabb3b8;
  const groove = (x: number) => [
    [x - 0.02, 1],
    [x - 0.011, 0.966],
    [x + 0.011, 0.966],
    [x + 0.02, 1],
  ];
  turn(rubber, [
    [-0.312, 0.68],
    [-0.351, 0.877],
    [-0.333, 0.949],
    [-0.292, 0.984],
    [-0.258, 1],
    ...groove(-0.146),
    ...groove(0),
    ...groove(0.146),
    [0.258, 1],
    [0.307, 0.984],
    [0.345, 0.927],
    [0.36, 0.853],
    [0.36, 0.778],
    [0.334, 0.692],
  ]);
  turn(trim, [
    [-0.31, 0.77],
    [0.315, 0.77],
    [0.355, 0.745],
    [0.325, 0.693],
    [0.152, 0.672],
  ]);
  turn(silver, [
    [0.345, 0.766],
    [0.354, 0.747],
    [0.341, 0.73],
  ]);
  p.rod(0x33373a, [0.04, 0, 0], [0.157, 0, 0], 0.692, 0.692, 40);
  p.rod(0x6e7276, [0.16, 0, 0], [0.183, 0, 0], 0.577, 0.577, 40);
  p.rod(0x242934, [0.184, 0, 0], [0.202, 0, 0], 0.338, 0.338, 32);
  for (let i = 0; i < 5; i++) {
    const angle = (i * 2 * pi) / 5;
    for (const side of sides) {
      const arc = (t: number, k: number, d: number): V => {
        const a = angle + side * lerp(0.1, 0.235, t) + k * lerp(0.16, 0.045, t),
          r = lerp(0.111, 0.74, t);
        return [lerp(0.285, 0.346, t) + 0.061 * Math.sin(t * pi) + d, r * Math.cos(a), r * Math.sin(a)];
      };
      p.strip(
        trim,
        steps(7).map((t) => [arc(t, -1, -0.065), arc(t, -1, 0), arc(t, 1, 0), arc(t, 1, -0.065)]),
      );
      p.strip(
        silver,
        steps(7).map((t) => [arc(t, -0.7, 0.003), arc(t, 0.3, 0.014), arc(t, 0.69, 0.004)]),
      );
    }
    const y = 0.109 * Math.cos(angle),
      z = 0.109 * Math.sin(angle);
    p.rod(dark, [0.329, y, z], [0.346, y, z], 0.021, 0.021, 6);
  }
  p.rod(silver, [0.27, 0, 0], [0.328, 0, 0], 0.172, 0.172, 18);
  p.rod(carbon, [0.329, 0, 0], [0.352, 0, 0], 0.083, 0.083, 18);
  return p.merge();
}
