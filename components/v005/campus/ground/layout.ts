import { land, bounds } from '../../../../lib/v005/campus';
import type { Point } from '../../../../lib/navigation';

export function inRing(x: number, z: number, path: Point[]) {
  let hit = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [a, b] = path[i],
      [u, v] = path[j];
    if (b > z !== v > z && x < ((u - a) * (z - b)) / (v - b) + a) hit = !hit;
  }
  return hit;
}
export const inside = (x: number, z: number) => land.some((path) => inRing(x, z, path));

// Walk the whole polyline at constant spacing, including tight curves.
export function sample(path: Point[], spacing: number, offset = 0) {
  const samples: { x: number; z: number; nx: number; nz: number }[] = [];
  let d = offset;
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      [u, v] = path[i];
    const l = Math.hypot(u - x, v - z);
    if (!l) continue;
    const nx = (z - v) / l,
      nz = (u - x) / l;
    for (; d < l; d += spacing) samples.push({ x: x + nz * d, z: z - nx * d, nx, nz });
    d -= l;
  }
  return samples;
}
export function alongCoast(spacing: number) {
  return land.flatMap((ring) => {
    const clockwise =
      ring.reduce(
        (s, [x, z], i) => s + x * ring[(i + 1) % ring.length][1] - z * ring[(i + 1) % ring.length][0],
        0,
      ) > 0;
    const path = [...ring, ring[0]];
    return sample(clockwise ? path : path.reverse(), spacing).filter(
      ({ x, z }) =>
        x > bounds.left + 1 && z > bounds.top + 1 && z < bounds.bottom - 1 && x < bounds.right - 1,
    );
  });
}

type Walk = { path: Point[]; width: number };
function harborWalk() {
  // Follow the campus and Harbor Point shoreline. Offset the promenade
  // inland, averaging neighboring samples to soften seawall corners.
  const paths: Walk[] = [];
  let prev: Point | undefined;
  for (const { x, z, nx, nz } of alongCoast(5)) {
    if (x < -430 || !inside(x + nx * 5, z + nz * 5)) continue;
    const p: Point = [x + nx * 5, z + nz * 5];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 15) paths.push({ path: [], width: 4.3 });
    paths.at(-1)!.path.push(p);
    prev = p;
  }
  for (const path of paths) {
    path.path = path.path.map((p, i, points) => {
      if (!i || i === points.length - 1) return p;
      return [
        (points[i - 1][0] + 2 * p[0] + points[i + 1][0]) * 0.25,
        (points[i - 1][1] + 2 * p[1] + points[i + 1][1]) * 0.25,
      ];
    });
  }
  return paths.filter((w) => w.path.length > 1);
}
// Pedestrian connectors sketched from the campus visitor map. These
// paths are illustrative, distinct from the surveyed street centerlines.
export const walks: Walk[] = [
  ...harborWalk(),
  {
    width: 5.2,
    path: [
      [-231, -109],
      [-160, -48],
      [-103, 0],
      [-62, 28],
      [52, 117],
      [162, 163],
      [204, 167],
      [284, 186],
    ],
  },
  {
    width: 4.2,
    path: [
      [-198, -151],
      [-93, -70],
      [-30, -21],
      [-16, -13],
      [1, -7],
      [30, -5],
      [49, -8],
      [61, -5],
      [119, 42],
      [164, 80],
      [239, 143],
      [296, 195],
    ],
  },
  {
    width: 5,
    path: [
      [-180, 174],
      [-102, 81],
      [-26, -11],
      [2, -46],
      [1, -61],
      [-7, -77],
      [-32, -93],
      [-37, -114],
      [-26, -134],
      [82, -268],
      [85, -295],
      [109, -370],
      [122, -397],
    ],
  },
  {
    width: 5,
    path: [
      [-27, -110],
      [2, -98],
      [45, -62],
      [66, -51],
      [124, -3],
      [156, 8],
      [226, 66],
      [284, 98],
      [282, 152],
      [267, 194],
      [246, 250],
    ],
  },
  {
    width: 5.6,
    path: [
      [-79, -268],
      [-28, -224],
      [76, -138],
      [178, -54],
      [316, 62],
      [373, 109],
    ],
  },
  {
    width: 4.6,
    path: [
      [2, -48],
      [-3, -33],
      [12, -15],
      [42, 4],
      [69, 18],
      [84, 33],
      [100, 74],
      [93, 102],
      [40, 172],
      [11, 215],
      [3, 277],
      [-19, 320],
    ],
  },
  {
    width: 4.6,
    path: [
      [3, -49],
      [18, -48],
      [26, -40],
      [40, -37],
      [72, -36],
      [87, -32],
      [126, -1],
      [152, -1],
      [171, -5],
      [255, -130],
      [350, -220],
      [377, -275],
    ],
  },
  {
    width: 4.2,
    path: [
      [49, 115],
      [73, 130],
      [83, 132],
      [181, 8],
      [189, 1],
      [204, 2],
      [249, 39],
      [268, 62],
      [276, 113],
    ],
  },
  {
    width: 3.8,
    path: [
      [72, 355],
      [95, 317],
      [129, 257],
      [164, 231],
      [189, 212],
      [195, 180],
      [196, 158],
      [185.54, 148.64],
      [162, 124],
    ],
  },
  {
    width: 3.8,
    path: [
      [-140, 194],
      [-83, 126],
      [7, 107],
      [61, 134],
      [91, 145],
    ],
  },
  {
    width: 3.9,
    path: [
      [-313, -2],
      [-263, 10],
      [-200, -19],
      [-123, -70],
      [-82, -184],
      [13, -305],
      [61, -422],
    ],
  },
  {
    width: 3.5,
    path: [
      [210, -332],
      [296, -277],
      [329, -214],
      [395, -197],
      [427, -158],
      [435, -80],
      [447, -5],
      [462, 54],
    ],
  },
  {
    width: 3.6,
    path: [
      [-288, 98],
      [-299, 66],
      [-279, 21],
      [-201, -45],
      [-76, -178],
      [-11, -263],
    ],
  },
];
