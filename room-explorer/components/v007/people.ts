import * as T from 'three';

type XYZ = [number, number, number];
type Ring = [height: number, width: number, depth: number, forward?: number, right?: number];
type Tailor = {
  add(g: T.BufferGeometry, color: number, pos: XYZ, angle?: number): void;
  joint(): T.Bone;
  oval(color: number, pos: XYZ, size: XYZ, detail?: number): void;
  box(color: number, pos: XYZ, size: XYZ, angle?: number): void;
};
type Palette = {
  coat: number;
  face: number;
  hair: number;
  pants: number;
  scarf: number;
  w: number;
  slim: boolean;
};

const sides = [-1, 1];
const ink = 0x22242a,
  sole = 0xc7bfb0,
  brass = 0xb79668;
const tint = (color: number, factor: number) => new T.Color(color).multiplyScalar(factor).getHex();

// Contours follow the garment, not a straight cylinder. Share the seam
// vertices so the normals stay smooth around the back of the neck and jaw.
function sweep(rows: Ring[], count: number, fold: number) {
  const vertices = rows.length * count;
  const p = new Float32Array(vertices * 3),
    uv = new Float32Array(vertices * 2);
  const indices = new Uint16Array((vertices - count) * 6);
  let k = 0;
  for (let r = 0; r < rows.length; r++) {
    const [y, w, d, z = 0, x = 0] = rows[r];
    for (let j = 0; j < count; j++) {
      const a = r * count + j,
        b = r * count + ((j + 1) % count);
      const t = (j * 2 * Math.PI) / count,
        c = Math.cos(t),
        s = Math.sin(t);
      const wrinkle = 1 + fold * (0.7 * Math.sin(t * 5 + r * 0.62) + 0.38 * Math.cos(t * 8 - r * 0.33));
      p[3 * a] = x + w * s * wrinkle;
      p[3 * a + 1] = y + fold * 0.16 * Math.sin(t * 2 + r * 0.41);
      p[3 * a + 2] = z + d * c * wrinkle;
      uv[2 * a] = j / count;
      uv[2 * a + 1] = r / (rows.length - 1);
      if (r + 1 < rows.length) {
        indices[k++] = a;
        indices[k++] = a + count;
        indices[k++] = b;
        indices[k++] = b;
        indices[k++] = a + count;
        indices[k++] = b + count;
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(p, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setIndex(new T.BufferAttribute(indices, 1));
  g.computeVertexNormals();
  return g;
}

// These positions are in joint space. The joint order matches the shared
// crowd skeleton, including its phone and umbrella attachment points.
export function tailored(p: Tailor, n: number, { coat, face, hair, pants, scarf, w, slim }: Palette) {
  const form = (color: number, rows: Ring[], count = 14, fold = 0.027, pos: XYZ = [0, 0, 0]) => {
    const g = sweep(rows, count, fold);
    p.add(g, color, pos);
    if (!fold) return;
    // Bake shadow under each overlapping fold. No expensive extra material
    // passes or texture lookups on the crowd's shared skinned draw.
    const { normal, color: rgb } = g.attributes;
    for (let i = 0; i < rgb.count; i++) {
      const under = Math.max(0, -normal.getY(i));
      const l =
        0.97 -
        0.49 * under +
        0.065 * Math.sin(((i % count) * Math.PI * 6) / count + n + Math.floor(i / count) * 0.62);
      rgb.setXYZ(i, rgb.getX(i) * l, rgb.getY(i) * l, rgb.getZ(i) * l);
    }
  };
  const spot = (color: number, x: number, y: number, z: number, a: number, b: number, c: number, d = 7) =>
    p.oval(color, [x, y, z], [a, b, c], d);
  const wool = n % 3 === 0,
    hood = n % 3 === 1;
  const edge = tint(coat, 0.53);
  const body = p.joint();
  const hem = wool ? -0.096 : hood ? -0.046 : -0.023;
  const waist = slim ? 0.81 : 0.94;
  form(pants, [
    [0.079, w * 0.86, 0.116],
    [-0.014, w * 0.86, 0.116],
    [-0.072, w * 0.64, 0.084],
    [-0.077, 0.005, 0.005],
  ]);
  const shell: Ring[] = [
    [0.592, 0.065, 0.064],
    [0.571, w * 0.69, 0.093],
    [0.554, w * 0.88, 0.106],
    [0.533, w * 1.04, 0.111],
    [0.484, w * 1.091, 0.124],
    [0.417, w * 1.031, 0.136],
    [0.374, w, 0.141],
    [0.315, w * 0.96, 0.134],
    [0.252, w * waist, 0.123],
    [0.188, w * (waist + 0.017), 0.124],
    [0.123, w * 0.984, 0.135],
    [0.099, w * 0.994, 0.139],
    [0.072, w * 0.991, 0.135],
    [0.056, w * 1.024, 0.142],
    [0.018, w * 1.043, 0.145],
    [hem + 0.01, w * 1.042, 0.15],
    [hem, w * 1.015, 0.147],
    [hem + 0.002, 0.004, 0.004],
  ];
  if (!wool && !hood) {
    // Quilted baffles, tapered to meet the zip.
    for (const i of [10, 8, 7, 6, 5]) {
      const [y, w, d] = shell[i];
      shell.splice(
        i,
        1,
        [y + 0.012, w * 1.018, d + 0.007],
        [y, w * 0.985, d - 0.004],
        [y - 0.011, w * 1.022, d + 0.006],
      );
    }
  }
  form(coat, shell, 22, 0.024);
  // Placket and piping follow the same depth profile as the chest.
  const zip = shell.slice(1, -1).map(([y, , d]): Ring => [y, 0.008, 0.005, d + 0.001]);
  form(edge, zip, 6, 0);
  if (wool) {
    for (const s of sides)
      form(
        edge,
        [
          [0.56, 0.038, 0.017, 0.077, s * 0.079],
          [0.483, 0.049, 0.016, 0.111, s * 0.062],
          [0.466, 0.033, 0.016, 0.124, s * 0.07],
          [0.439, 0.046, 0.016, 0.128, s * 0.069],
          [0.281, 0.006, 0.009, 0.135, s * 0.008],
        ],
        8,
        0.01,
      );
    for (const y of [0.242, 0.136, 0.028, -0.071])
      spot(brass, 0.005, y, y > 0.2 ? 0.131 : 0.149, 0.008, 0.008, 0.004, 6);
  } else {
    p.box(brass, [0, 0.436, 0.147], [0.008, 0.038, 0.006], 0.06);
    form(
      edge,
      [
        [hem + 0.031, w * 1.055, 0.155],
        [hem + 0.008, w * 1.053, 0.154],
        [hem - 0.011, w * 1.03, 0.149],
      ],
      18,
      0.016,
    );
  }
  for (const s of sides) {
    const x = s * w * 0.77;
    form(
      edge,
      [
        [0.203, 0.008, 0.005, 0.079, x],
        [0.096, 0.011, 0.008, 0.121, x * 0.71],
      ],
      6,
      0,
    );
  }
  form(
    face,
    [
      [0.657, 0.051, 0.052, 0.024],
      [0.605, 0.058, 0.057, 0.019],
      [0.545, 0.072, 0.073, 0.005],
    ],
    14,
    0,
  );
  if (hood) {
    // Curved hood and pack with bound edges and soft shoulder straps.
    spot(edge, 0, 0.502, -0.103, 0.166, 0.109, 0.087, 11);
    form(
      0x4e3a30,
      [
        [0.533, 0.042, 0.034],
        [0.505, 0.116, 0.069],
        [0.441, 0.143, 0.086],
        [0.231, 0.138, 0.094],
        [0.181, 0.116, 0.083],
        [0.167, 0.032, 0.024],
        [0.166, 0.005, 0.005],
      ],
      16,
      0.017,
      [0, 0, -0.19],
    );
    form(
      0x674737,
      [
        [0.36, 0.052, 0.022],
        [0.349, 0.105, 0.027],
        [0.241, 0.117, 0.034],
        [0.214, 0.087, 0.024],
        [0.21, 0.005, 0.005],
      ],
      12,
      0.018,
      [0, 0, -0.266],
    );
    for (const s of sides) {
      form(
        0x44372d,
        [
          [0.537, 0.022, 0.011, -0.084, s * 0.1],
          [0.57, 0.022, 0.012, 0, s * 0.119],
          [0.533, 0.021, 0.012, 0.085, s * 0.132],
          [0.407, 0.021, 0.016, 0.105, s * 0.139],
          [0.32, 0.021, 0.012, 0.08, s * 0.15],
          [0.222, 0.022, 0.016, 0.012, s * 0.169],
        ],
        9,
        0.004,
      );
      p.box(brass, [s * 0.139, 0.38, 0.118], [0.036, 0.015, 0.008]);
    }
  }
  const collar = wool ? scarf : edge;
  form(
    collar,
    [
      [0.614, 0.086, 0.084, 0.004],
      [0.597, 0.109, 0.101],
      [0.568, 0.112, 0.11],
      [0.549, 0.134, 0.119],
      [0.524, 0.124, 0.119],
      [0.503, 0.086, 0.096],
    ],
    18,
    0.038,
  );
  if (wool)
    form(
      scarf,
      [
        [0.568, 0.056, 0.028, 0.085, 0.057],
        [0.485, 0.055, 0.023, 0.13, 0.025],
        [0.419, 0.05, 0.025, 0.146, -0.013],
        [0.286, 0.044, 0.018, 0.138, -0.04],
        [0.224, 0.045, 0.016, 0.128, -0.041],
      ],
      12,
      0.023,
    );

  const head = p.joint();
  const shade = tint(face, 0.54),
    lip = tint(0xab5140, n % 5 === 1 ? 0.42 : 0.78);
  const jaw = slim ? 0.94 : 1.04;
  form(
    face,
    [
      [0.226, 0.015, 0.029],
      [0.21, 0.061, 0.078],
      [0.179, 0.077, 0.093],
      [0.14, 0.08, 0.099, 0.005],
      [0.128, 0.079, 0.099, 0.004],
      [0.117, 0.078, 0.097, 0.002],
      [0.102, 0.078, 0.097, 0.005],
      [0.085, 0.075, 0.093, 0.011],
      [0.066, 0.069 * jaw, 0.083, 0.02],
      [0.046, 0.062 * jaw, 0.071, 0.032],
      [0.032, 0.049 * jaw, 0.059, 0.044],
      [0.021, 0.033, 0.043, 0.059],
      [0.013, 0.021, 0.032, 0.065],
      [0.009, 0.009, 0.018, 0.065],
      [0.009, 0.002, 0.002, 0.065],
    ],
    24,
    0,
  );
  form(
    face,
    [
      [0.136, 0.006, 0.007, 0.098],
      [0.108, 0.009, 0.012, 0.103],
      [0.087, 0.014, 0.014, 0.109],
      [0.081, 0.016, 0.011, 0.11],
      [0.076, 0.008, 0.008, 0.106],
    ],
    12,
    0,
  );
  spot(lip, 0, 0.055, 0.104, 0.021, 0.004, 0.003);
  spot(tint(lip, 0.5), 0, 0.058, 0.105, 0.02, 0.0014, 0.003);
  for (const s of sides) {
    spot(face, s * 0.077, 0.101, 0.004, 0.013, 0.027, 0.017);
    spot(shade, s * 0.086, 0.103, 0.008, 0.005, 0.016, 0.01);
    spot(shade, s * 0.009, 0.079, 0.116, 0.004, 0.002, 0.003);
    spot(shade, s * 0.031, 0.118, 0.092, 0.017, 0.007, 0.005);
    spot(0xaf9a83, s * 0.031, 0.117, 0.094, 0.012, 0.004, 0.004);
    spot(0x342724, s * 0.03, 0.117, 0.097, 0.0045, 0.004, 0.003);
    p.add(
      new T.SphereGeometry(1, 8, 5).scale(0.018, 0.004, 0.006),
      hair,
      [0.032 * s, 0.131, 0.094],
      -0.16 * s,
    );
    if (n % 4 === 1) {
      spot(0x181e23, s * 0.034, 0.118, 0.101, 0.03, 0.018, 0.009, 10);
      p.box(ink, [s * 0.068, 0.119, 0.051], [0.004, 0.005, 0.098]);
      if (s === 1) p.box(ink, [0, 0.122, 0.108], [0.021, 0.004, 0.004]);
    }
    spot(hair, s * 0.073, 0.156, -0.019, 0.015, 0.047, n % 5 === 2 ? 0.055 : 0.079, 9);
  }
  if (n % 5 !== 2)
    form(
      hair,
      [
        [0.248, 0.012, 0.018, 0, -0.017],
        [0.24, 0.051, 0.063, 0.007, -0.01],
        [0.222, 0.077, 0.098, 0.011, -0.006],
        [0.19, 0.086, 0.106, 0.006],
        [0.17, 0.084, 0.103],
        [0.161, 0.079, 0.094],
      ],
      22,
      0.034,
    );
  spot(hair, 0, 0.137, -0.045, 0.084, 0.094, n % 5 === 2 ? 0.058 : 0.067, 13);
  if (n % 5 !== 2 && n % 3 !== 1) {
    const part = n % 2 === 0 ? 1 : -1;
    p.add(
      new T.SphereGeometry(1, 10, 6).scale(0.065, 0.026, 0.03),
      tint(hair, 1.25),
      [part * 0.012, 0.189, 0.083],
      part * 0.26,
    );
    p.add(
      new T.SphereGeometry(1, 9, 5).scale(0.039, 0.018, 0.024),
      hair,
      [-part * 0.042, 0.17, 0.077],
      part * 0.55,
    );
  }
  if (n % 5 === 2) {
    form(
      scarf,
      [
        [0.272, 0.003, 0.004],
        [0.263, 0.052, 0.055],
        [0.24, 0.085, 0.101],
        [0.199, 0.096, 0.121],
        [0.156, 0.092, 0.115],
      ],
      18,
      0.026,
    );
    form(
      tint(scarf, 0.8),
      [
        [0.191, 0.097, 0.117],
        [0.154, 0.098, 0.118],
        [0.152, 0.087, 0.11],
      ],
      20,
      0.008,
    );
  } else if (slim) {
    form(
      hair,
      [
        [0.188, 0.084, 0.064, -0.047],
        [0.104, 0.092, 0.062, -0.067],
        [0.041, 0.092, 0.052, -0.076],
        [-0.034, 0.093, 0.055, -0.087],
        [-0.083, 0.104, 0.042, -0.092],
        [-0.097, 0.086, 0.02, -0.086],
      ],
      18,
      0.069,
    );
    for (const s of sides) spot(hair, s * 0.078, 0.066, 0.006, 0.019, 0.102, 0.047, 9);
  } else if (n % 4 === 0) {
    form(
      hair,
      [
        [0.064, 0.064, 0.041, 0.049],
        [0.044, 0.061, 0.052, 0.052],
        [0.023, 0.044, 0.047, 0.061],
        [0.006, 0.02, 0.022, 0.077],
      ],
      16,
      0.022,
    );
  }
  const limbs = sides.map((s) => {
    const thigh = p.joint();
    form(pants, [
      [0.021, 0.063, 0.071],
      [-0.042, 0.074, 0.08],
      [-0.158, 0.083, 0.088],
      [-0.289, 0.072, 0.075],
      [-0.352, 0.066, 0.075],
      [-0.39, 0.069, 0.072],
      [-0.422, 0.068, 0.068],
      [-0.441, 0.061, 0.063],
    ]);
    const shin = p.joint();
    spot(pants, 0, 0, 0, 0.067, 0.067, 0.069);
    form(
      pants,
      [
        [0.047, 0.041, 0.047],
        [0.024, 0.064, 0.067],
        [0, 0.068, 0.07],
        [-0.051, 0.064, 0.072],
        [-0.121, 0.07, 0.074, -0.009],
        [-0.222, 0.057, 0.061, -0.01],
        [-0.299, 0.05, 0.054],
        [-0.332, 0.055, 0.06],
        [-0.353, 0.051, 0.055],
        [-0.388, 0.055, 0.061],
        [-0.416, 0.05, 0.057],
        [-0.418, 0.041, 0.048],
      ],
      14,
      0.042,
    );
    const foot = p.joint();
    spot(ink, 0, 0.019, 0, 0.047, 0.064, 0.055);
    const shoe = wool ? 0x4c3026 : ink;
    form(
      shoe,
      [
        [0.038, 0.047, 0.053],
        [0.011, 0.052, 0.071, 0.004],
        [-0.009, 0.056, 0.097, 0.021],
        [-0.025, 0.058, 0.127, 0.047],
        [-0.037, 0.061, 0.137, 0.055],
        [-0.06, 0.063, 0.138, 0.055],
      ],
      16,
      0.008,
    );
    form(
      wool ? ink : sole,
      [
        [-0.055, 0.064, 0.139, 0.055],
        [-0.074, 0.065, 0.14, 0.055],
        [-0.083, 0.059, 0.131, 0.055],
        [-0.084, 0.002, 0.002, 0.055],
      ],
      16,
      0,
    );
    for (let j = 0; j < 3; j++)
      p.box(wool ? ink : sole, [0, 0.005 - j * 0.006, 0.077 + j * 0.013], [0.054, 0.005, 0.006]);
    const arm = p.joint();
    form(coat, [
      [0.068, 0.002, 0.002],
      [0.052, 0.05, 0.052],
      [0.021, 0.067, 0.075],
      [-0.024, 0.071, 0.081],
      [-0.085, 0.069, 0.077],
      [-0.18, 0.064, 0.07],
      [-0.241, 0.059, 0.064],
      [-0.267, 0.062, 0.068],
      [-0.286, 0.055, 0.059],
      [-0.31, 0.058, 0.061],
    ]);
    const wrist = p.joint();
    spot(coat, 0, 0, 0, 0.06, 0.058, 0.066);
    form(
      coat,
      [
        [0.048, 0.034, 0.042],
        [0.024, 0.053, 0.058],
        [0.004, 0.061, 0.066],
        [-0.036, 0.058, 0.064],
        [-0.081, 0.062, 0.065],
        [-0.154, 0.056, 0.061],
        [-0.192, 0.05, 0.052],
        [-0.208, 0.054, 0.061],
        [-0.235, 0.047, 0.054],
        [-0.244, 0.043, 0.049],
      ],
      14,
      0.044,
    );
    form(
      edge,
      [
        [-0.226, 0.047, 0.053],
        [-0.246, 0.045, 0.051],
        [-0.261, 0.043, 0.044],
        [-0.26, 0.03, 0.032],
      ],
      12,
    );
    form(
      face,
      [
        [-0.243, 0.028, 0.029],
        [-0.285, 0.029, 0.039],
        [-0.309, 0.024, 0.041],
        [-0.331, 0.021, 0.039, 0, -s * 0.005],
        [-0.356, 0.016, 0.031, 0, -s * 0.012],
        [-0.365, 0.01, 0.019, 0, -s * 0.019],
        [-0.366, 0.002, 0.002, 0, -s * 0.019],
      ],
      12,
      0,
    );
    spot(face, -s * 0.017, -0.299, 0.033, 0.014, 0.037, 0.015);
    return { s, thigh, shin, foot, arm, wrist };
  });
  return { body, head, limbs };
}

// Rest-space grain stays fixed to each piece as the joint moves. Average
// to the underlying pigment where the weave falls below a screen pixel.
export function woven() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  mat.customProgramCacheKey = () => 'v007-sidewalk-fabric';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 fibre;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n fibre=position;');
    shader.fragmentShader =
      'varying vec3 fibre;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec3 footprint=abs(dFdx(fibre))+abs(dFdy(fibre));
      float grain=1.-smoothstep(.003,.011,max(max(footprint.x,footprint.y),footprint.z));
      vec3 cell=fract(floor(fibre*290.)*vec3(.1123,.2341,.3843));
      cell+=dot(cell,cell.zxy+31.13);
      diffuseColor.rgb*=1.+.27*grain*(fract(cell.x*(cell.y+cell.z))-.5);
    `,
      );
  };
  return mat;
}
