import * as T from 'three';
import {
  Parts,
  type V,
  pi,
  sides,
  trim,
  steel,
  dark,
  steps,
  paint,
  glass,
  lamp,
  red,
  amber,
  rubber,
} from './panels';

export type Style = 'sedan' | 'estate' | 'taxi' | 'van' | 'sport';
const { lerp, smoothstep } = T.MathUtils;
const unit = (n: number) => Math.max(0, Math.min(1, n));

function wheel() {
  const p = new Parts();
  const disc = (x: number, radius: number, width: number, colour: number, n = 28) =>
    p.rod(colour, [x - width / 2, 0, 0], [x + width / 2, 0, 0], radius, radius, n);
  // Unit-radius wheel with the outer face along +X.
  disc(0, 1, 0.55, rubber);
  disc(0.022, 0.951, 0.627, 0x212326);
  disc(0.326, 0.723, 0.031, steel);
  disc(0.343, 0.667, 0.014, dark);
  disc(0.36, 0.514, 0.008, 0x666662);
  disc(0.367, 0.415, 0.008, 0x474746);
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * pi) / 5;
    for (const k of sides) {
      const angle = a + k * 0.24;
      p.strip(
        steel,
        steps(3).map((t) =>
          sides.map((s) => {
            const r = 0.118 + t * 0.583,
              arc = lerp(a, angle, t) + s * lerp(0.3, 0.066, t);
            return [0.407 - 0.044 * Math.sin(pi * t), r * Math.cos(arc), r * Math.sin(arc)];
          }),
        ),
      );
    }
    disc(0.396, 0.106, 0.023, steel, 8);
    p.rod(
      trim,
      [0.415, 0.123 * Math.cos(a), 0.123 * Math.sin(a)],
      [0.435, 0.123 * Math.cos(a), 0.123 * Math.sin(a)],
      0.024,
      0.024,
      6,
    );
  }
  disc(0.411, 0.185, 0.045, steel, 12);
  disc(0.428, 0.102, 0.025, trim, 12);
  return p.merge();
}
export const wheelGeometry = wheel;

// A softly profiled monocoque. The stations on the sides include both wheel
// arches, and the roof, rear glass and windscreen meet at matching seams.
export function build(style: Style, far = false) {
  const van = style === 'van',
    suv = style === 'estate',
    sport = style === 'sport',
    taxi = style === 'taxi';
  const p = new Parts(),
    stop = new Parts();
  const w = van ? 0.99 : suv ? 0.97 : 0.92,
    l = van ? 2.575 : suv ? 2.39 : sport ? 2.085 : 2.335;
  const radius = van ? 0.363 : suv ? 0.365 : sport ? 0.337 : 0.333;
  const axle = l * (sport ? 0.614 : 0.587),
    track = w - radius * 0.37;
  const belt = van ? 1.12 : suv ? 1.035 : sport ? 0.874 : 0.943;
  const roof = van ? 2.27 : suv ? 1.716 : sport ? 1.347 : 1.453;
  const front = van ? -0.712 : sport ? -0.455 : -0.504,
    back = van ? 0.95 : suv ? 0.922 : sport ? 0.867 : 0.826;
  const topFront = van ? -0.425 : suv ? -0.217 : sport ? -0.075 : -0.13;
  const topBack = van ? 0.93 : suv ? 0.763 : sport ? 0.416 : 0.451;
  // Side, bonnet and trunk lines taper and wrap into the front and rear.
  const taper = van ? 0.123 : 0.191;
  const edge = (z: number) => w - taper * Math.pow(unit((Math.abs(z / l) - 0.785) / 0.215), 2.45);
  // Invert the taper so headlights stay flush around the corner.
  const wrap = (x: number) => l * 0.215 * (1 - Math.pow(unit((w - x - 0.008) / taper), 1 / 2.45));
  const beltY = (z: number) =>
    belt +
    (0.071 * z) / l -
    (van ? 0.047 : 0.116) * Math.pow(unit((-z / l - 0.51) / 0.49), 1.82) -
    0.036 * Math.pow(unit((z / l - 0.87) / 0.13), 2);
  const arch = radius + 0.042;
  const stations = steps(far ? 10 : 25).map((t) => l * (2 * t - 1));
  for (const a of [-axle, axle]) {
    stations.push(
      a - arch - 0.004,
      a + arch + 0.004,
      ...steps(far ? 5 : 18).map((t) => a + Math.cos(t * pi) * arch),
    );
  }
  stations.sort((a, b) => a - b);
  const bodyRows: V[][] = [];
  for (const s of sides) {
    const side = stations.map((z) => {
      const y = beltY(z);
      const dz = Math.abs(z) - axle;
      const low =
        Math.abs(dz) <= arch + 0.00001 ? radius + Math.sqrt(Math.max(0, arch ** 2 - dz ** 2)) : 0.162;
      const flare = 0.016 * Math.exp(-14 * dz ** 2);
      const x = edge(z) + flare;
      const profile = far
        ? [
            [0.0, 0.043],
            [0.841, 0.001],
            [0.99, -0.086],
            [0.975, low - y],
          ]
        : [
            [0, 0.055],
            [0.575, 0.042],
            [0.728, 0.04],
            [0.802, 0.053],
            [0.861, 0.038],
            [0.933, 0.008],
            [0.978, -0.025],
            [0.998, -0.054],
            [1, -0.078],
            [0.987, -0.1],
            [0.984, Math.min(-0.105, lerp(low - y, -0.1, 0.59))],
            [0.969, lerp(low - y, -0.09, 0.1)],
            [0.978, low - y],
            [0.761, low - y],
          ];
      return profile.map(([u, h]): V => [s * x * u, y + h, z]);
    });
    // Join the flanks before computing normals. A split down the centre
    // gives the paint an artificial crease under directional light.
    for (const [i, row] of side.entries()) {
      if (s < 0) bodyRows.push([...row].reverse());
      else bodyRows[i].push(...row.slice(1));
    }
    for (const row of [side[0], side.at(-1)!]) {
      const clipped = row.slice(1, far ? undefined : -1);
      p.strip(
        paint,
        clipped.map(([x, y, z]) => [
          [x, y, z],
          [0, y, z + Math.sign(z) * 0.028],
        ]),
      );
      p.strip(paint, [
        [row[0], row[1]],
        [row[0], [0, row[1][1], row[1][2] + Math.sign(row[1][2]) * 0.028]],
      ]);
    }
    p.box(trim, [s * (w - 0.044), 0.166, 0], [0.061, 0.088, 2 * (axle - arch)]);
    if (!far) {
      p.box(suv ? steel : paint, [s * (w - 0.038), 0.224, 0], [0.044, 0.028, 2 * (axle - arch)]);
      for (const a of [axle, -axle]) {
        p.strip(
          suv || van ? rubber : paint,
          steps(18).map((t) =>
            [arch - 0.005, arch + 0.02].map((r) => {
              const z = a + r * Math.cos(pi * t);
              return [s * (edge(z) - 0.012 + 0.01 * Math.sin(pi * t)), radius + r * Math.sin(pi * t), z];
            }),
          ),
        );
      }
    }
  }
  p.strip(paint, bodyRows);
  p.box(rubber, [0, 0.35, 0], [w * 1.52, 0.353, l * 1.9]);
  const wind = (u: number, t: number, rear: boolean): V => {
    const z =
      l * lerp(rear ? back : front, rear ? topBack : topFront, t) +
      (rear ? -1 : 1) * (0.083 * u * u - 0.032 * Math.sin(pi * t));
    const width = lerp(0.929, van ? 0.897 : suv ? 0.805 : 0.748, t) + 0.023 * Math.sin(pi * t);
    const y = lerp(beltY(z) + 0.012, roof - 0.053, t) + 0.043 * Math.sin(pi * t) - 0.054 * u * u;
    return [Math.min(edge(z), w) * u * width, y, z];
  };
  // One continuous arched roof skin above a tinted greenhouse.
  const sideWindow = (s: number, t: number, k: number, offset = 0): V => {
    const a = wind(s, t, false),
      b = wind(s, t, true);
    return [
      lerp(a[0], b[0], k) + s * (0.016 * Math.sin(pi * k) + offset),
      lerp(a[1], b[1], k) + (0.094 * t + 0.013) * Math.sin(pi * k),
      lerp(a[2], b[2], k),
    ];
  };
  for (const rear of [false, true]) {
    const row = (t: number) => steps(far ? 3 : 10).map((u) => wind(u * 2 - 1, t, rear));
    p.strip(van && rear ? paint : glass, steps(far ? 2 : 6).map(row));
    if (!far) {
      for (const t of [0, 0.93])
        p.strip(
          trim,
          [t, t + 0.067].map((k) => row(k).map(([x, y, z]) => [x, y + 0.003, z])),
        );
      if (!rear)
        for (const s of sides) {
          const a = wind(s * 0.04, 0.07, false),
            b = wind(s * 0.78, 0.101, false);
          p.rod(dark, [a[0], a[1] + 0.008, a[2]], [b[0], b[1] + 0.008, b[2]], 0.009);
        }
    }
  }
  p.strip(
    paint,
    steps(far ? 3 : 9).map((t) =>
      steps(far ? 4 : 12).map((n) => {
        const u = n * 2 - 1;
        const a = wind(u, 1, false),
          b = wind(u, 1, true);
        return [
          lerp(a[0], b[0], t) + u * 0.016 * Math.sin(pi * t),
          a[1] + 0.107 * Math.sin(pi * t) + 0.016 * Math.pow(Math.sin(pi * t), 0.36) * (1 - u * u),
          lerp(a[2], b[2], t),
        ];
      }),
    ),
  );
  for (const s of sides) {
    const panel = (tint: number, from: number, to: number, d: number, n = 1) =>
      p.strip(
        tint,
        steps(far ? 2 : 6).map((t) => steps(n).map((u) => sideWindow(s, t, lerp(from, to, u), d))),
      );
    panel(glass, 0, 1, 0, far ? 3 : 12);
    panel(paint, 0, 0.032, 0.006);
    panel(trim, 0.447, 0.504, 0.01);
    if (!far) panel(trim, 0.807, 0.83, 0.01);
    panel(paint, van ? 0.39 : suv ? 0.892 : 0.846, 1, 0.008, 3);
    for (const t of [0, 0.93]) {
      p.strip(
        t === 0 ? steel : paint,
        [t, t + 0.064].map((k) => steps(far ? 3 : 12).map((u) => sideWindow(s, k, u, 0.013))),
      );
    }
    p.strip(
      paint,
      steps(far ? 3 : 12).map((u) => {
        const base = sideWindow(s, 0, u, 0.013);
        return [base, [s * edge(base[2]) * 0.97, beltY(base[2]) - 0.063, base[2]]];
      }),
    );
    if (far) continue;
    // Door shut lines, recessed pulls, quarter vents and wing mirrors.
    for (const f of van ? [0.39] : [0.454, 0.809]) {
      const z = sideWindow(s, 0, f)[2];
      const d = edge(z);
      p.box(trim, [s * (d - 0.007), beltY(z) - 0.121, z], [0.018, 0.047, 0.181], [0, 0, 0], 0.007);
      p.box(steel, [s * (d + 0.01), beltY(z) - 0.116, z], [0.029, 0.034, 0.167], [0, 0, 0], 0.013);
      const a = z + 0.157;
      if (Math.abs(a) < axle - arch) {
        p.rod(trim, [s * w * 0.973, 0.23, a - 0.06], [s * w * 0.989, beltY(a) - 0.099, a], 0.0045, 0.004, 5);
      }
    }
    const z = sideWindow(s, 0, 0.11)[2],
      y = beltY(z) + 0.071;
    p.rod(trim, [s * w * 0.88, y - 0.068, z - 0.06], [s * (w + 0.046), y, z], 0.029);
    p.box(dark, [s * (w + 0.061), y, z], [0.213, 0.106, 0.16], [0, s * 0.14, 0], 0.044);
    p.box(paint, [s * (w + 0.061), y + 0.025, z - 0.024], [0.215, 0.094, 0.126], [0, s * 0.14, 0], 0.04);
    p.box(glass, [s * (w + 0.063), y, z + 0.08], [0.167, 0.075, 0.01], [0, s * 0.14, 0], 0.004);
    if (suv)
      p.rod(trim, [s * w * 0.662, roof - 0.023, -0.335], [s * w * 0.662, roof + 0.012, l * 0.684], 0.026);
    if (taxi)
      for (let i = -11; i <= 11; i++)
        p.box(trim, [s * w * 0.987, 0.586 + (i % 2 === 0 ? 0.045 : 0), i * 0.078], [0.014, 0.047, 0.068]);
  }
  if (taxi) {
    p.box(dark, [0, roof + 0.067, 0.36], [0.618, 0.04, 0.28]);
    p.box(0xf8deb3, [0, roof + 0.141, 0.36], [0.583, 0.15, 0.214], [0, 0, 0], 0.016);
    for (const s of sides) {
      const letter = (x: number, y: number, b: number, h: number, r = 0) =>
        p.box(dark, [x * s, roof + 0.151 + y, 0.36 + s * 0.109], [b, h, 0.005], [0, 0, s * r]);
      letter(-0.175, 0.042, 0.096, 0.02);
      letter(-0.175, 0, 0.02, 0.099);
      letter(-0.082, 0, 0.019, 0.113, -0.34);
      letter(-0.043, 0, 0.019, 0.113, 0.34);
      letter(-0.062, -0.016, 0.055, 0.017);
      letter(0.055, 0, 0.02, 0.119, -0.654);
      letter(0.055, 0, 0.02, 0.119, 0.654);
      letter(0.151, 0, 0.02, 0.107);
    }
  }
  // Tapered grille surrounds, swept LED strips and a lower diffuser.
  for (const sign of sides) {
    p.box(trim, [0, 0.192, sign * (l - 0.031)], [w * 1.56, 0.103, 0.156], [0, 0, 0], far ? 0 : 0.03);
    p.box(trim, [0, 0.438, sign * (l + 0.069)], [0.352, 0.19, 0.018]);
    p.box(0xf4f3e9, [0, 0.442, sign * (l + 0.081)], [0.321, 0.155, 0.016]);
    if (!far) {
      for (let i = 0; i < 6; i++)
        p.box(
          i === 2 ? 0x4e5262 : 0x96363b,
          [(i - 2.5) * 0.041, 0.444, sign * (l + 0.09)],
          [0.018, 0.06, 0.004],
        );
      p.box(0x37577b, [0, 0.501, sign * (l + 0.09)], [0.197, 0.011, 0.005]);
    }
  }
  if (!far) {
    // The recessed trunk perimeter and the lip below the rear glass.
    const trunk = beltY(l);
    p.box(trim, [0, 0.296, l + 0.049], [1.29, 0.011, 0.018]);
    p.box(steel, [0, trunk - 0.144, l + 0.047], [0.124, 0.022, 0.019]);
    p.rod(steel, [0, trunk - 0.137, l + 0.044], [0, trunk - 0.137, l + 0.065], 0.029, 0.029, 16);
    p.rod(dark, [0, trunk - 0.137, l + 0.065], [0, trunk - 0.137, l + 0.067], 0.019, 0.019, 16);
    for (const s of sides) {
      p.rod(trim, [s * 0.644, 0.296, l + 0.05], [s * 0.684, trunk - 0.18, l + 0.034], 0.005, 0.005, 5);
      p.box(red, [s * 0.639, 0.262, l + 0.022], [0.16, 0.015, 0.025]);
      p.box(0xb7bbc2, [s * 0.326, trunk - 0.257, l + 0.051], [0.107, 0.013, 0.019]);
    }
    if (sport) {
      // Low body-coloured spoiler with a dark underside.
      const ridge = steps(16).map((t) => {
        const u = 2 * t - 1;
        return [u * 0.774, trunk + 0.055 - 0.026 * u * u, l - 0.064 - 0.038 * u * u] as V;
      });
      p.strip(paint, [ridge, ridge.map(([x, y, z]) => [x, y + 0.033, z + 0.072])]);
      p.strip(trim, [
        ridge.map(([x, y, z]) => [x, y + 0.033, z + 0.072]),
        ridge.map(([x, y, z]) => [x, y + 0.012, z + 0.061]),
      ]);
    }
  }
  const hood = beltY(-l);
  for (const k of [0.2, 0.8, 1])
    p.strip(
      k === 0.2 ? steel : trim,
      [
        [k, 0.26],
        [k - 0.038, 0.26],
        [k * 0.84, hood - 0.14],
      ].map(([width, y]) =>
        steps(6).map((t) => [(t - 0.5) * w * width, y, -l - 0.046 - 0.017 * (1 - (2 * t - 1) ** 2)]),
      ),
    );
  if (!far) {
    for (let i = 0; i < 6; i++)
      p.box(
        0x5a6467,
        [0, 0.283 + ((hood - 0.432) * i) / 6, -l - 0.063],
        [w * (0.937 - 0.015 * i), 0.01, 0.012],
      );
    p.box(steel, [0, hood - 0.158, -l - 0.071], [0.096, 0.033, 0.014]);
  }
  for (const s of sides) {
    const light = (
      sign: number,
      col: number,
      from: number,
      to: number,
      h: number,
      thickness: number,
      extend: number,
      group = p,
    ) => {
      group.strip(
        col,
        steps(far ? 2 : 7).map((u) => {
          const x = lerp(from, to, u),
            z = sign * (l + extend - 0.037 - wrap(x * w));
          const y = h + 0.068 * u * u;
          return [
            [x * s * w, y, z],
            [x * s * w, y + thickness * (1 - 0.29 * u), z],
          ];
        }),
      );
    };
    const tail = beltY(l) - 0.21;
    light(-1, dark, 0.423, 0.971, hood - 0.168, 0.148, 0.071);
    light(-1, lamp, 0.452, 0.939, hood - 0.095, 0.033, 0.08);
    light(-1, amber, 0.813, 0.969, hood - 0.145, 0.023, 0.085);
    light(1, 0x72131b, 0.326, 0.956, tail - 0.044, 0.152, 0.073);
    light(1, red, 0.354, 0.933, tail + 0.042, 0.032, 0.087);
    light(1, red, 0.471, 0.883, tail - 0.009, 0.017, 0.091);
    light(1, red, 0.36, 0.947, tail + 0.021, 0.061, 0.093, stop);
    if (far) continue;
    p.box(trim, [0.572 * s, 0.352, -l - 0.033], [0.224, 0.114, 0.064], [0, -s * 0.154, 0], 0.028);
    p.box(lamp, [0.572 * s, 0.368, -l - 0.068], [0.148, 0.016, 0.009], [0, -s * 0.154, 0]);
    p.rod(steel, [s * 0.534, 0.205, l - 0.054], [s * 0.534, 0.205, l + 0.075], 0.056, 0.059, 16);
    p.rod(dark, [s * 0.534, 0.205, l + 0.075], [s * 0.534, 0.205, l + 0.078], 0.048, 0.048, 16);
  }
  // A high stop light under the rear glass.
  if (!van) stop.box(red, [0, roof - 0.111, topBack * l + 0.196], [0.444, 0.021, 0.024]);
  return {
    shell: p.merge(),
    brake: stop.merge(),
    track,
    axle,
    radius,
    l,
    w,
    headY: hood - 0.069,
    tailY: beltY(l) - 0.15,
  };
}
