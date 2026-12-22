import * as T from 'three';
import type { Building, Entry } from '../../../lib/v005/site';
import { Batch, Facade } from '../../v002/buildings/batch';
import type { Paint } from '../../v003/buildings/materials';
import type { GroundFloor } from '../../v005/buildings/footprints';
import { atmosphere } from '../../../lib/v006/atmosphere';

// The GIS includes the drum, lantern and plinth at 24 Beacon Street as
// overlapping full-height polygons. Replace these with a single roof detail.
const drum = new Set(['b127492', 'b124394', 'b127573']);
export const roofPart = (b: Building) => drum.has(b.id);

const ivory = 0xeee5d4,
  copper = 0x546158,
  slate = 0x32404a;

// Seven visible elevations across the stepped plan. Give the pale wings
// and the central brick portico a shared stone base and roof cornice.
function stateFront(batch: Batch, base: number, entry?: Entry) {
  const walls = [
    [-2136.4, -4873.6, -2120.5, -4876.9, 5],
    [-2123.4, -4905.1, -2102.8, -4909.3, 6],
    [-2097.5, -4893.5, -2085.6, -4895.9, 3],
    [-2084.8, -4891.8, -2055.5, -4897.8, 7],
    [-2056.3, -4901.8, -2044.5, -4904.2, 3],
    [-2045.7, -4919.9, -2025.1, -4924, 6],
    [-2017.7, -4897.9, -2000.9, -4901.1, 5],
  ];
  for (const [index, [a, b, c, d, n]] of walls.entries()) {
    const w = Math.hypot(c - a, d - b),
      bay = w / n;
    const yaw = Math.atan2(b - d, c - a),
      cx = (a + c) / 2,
      cz = (b + d) / 2;
    const f = new Facade(batch, cx, cz, yaw, base);
    const center = index === 3,
      wing = index < 2 || index > 4;
    const trim = wing ? 0xe2dccf : ivory;
    const nearEntry =
      entry &&
      Math.abs((entry.x - cx) * Math.sin(yaw) + (entry.z - cz) * Math.cos(yaw)) < 1 &&
      Math.abs((entry.x - cx) * Math.cos(yaw) - (entry.z - cz) * Math.sin(yaw)) < w * 0.5 + 1.7;
    // Leave any selected street entrance clear of the decorative ground floor.
    const h = nearEntry ? 19 : 23.5;
    f.box(wing ? 0xc8beb0 : 0x924b3b, 0, -h / 2, 0.21, w, h, 0.38);
    for (const y of [-0.24, -1.33, -13.18, -17.74])
      f.box(trim, 0, y, 0.46, w + 0.25, y === -0.24 ? 0.44 : 0.21, 0.45);
    if (!nearEntry) {
      for (let k = 0; k < 8; k++) f.box(0xb9aa98, 0, -18.17 - k * 0.74, 0.48, w, 0.712, 0.22);
    }
    for (let k = 0; k < n; k++) {
      const x = (k + 0.5) * bay - w / 2;
      for (const y of [-4.09, -10, -15.55]) {
        const wh = y === -10 ? 4.53 : 3.44,
          ww = Math.min(1.86, bay * 0.54);
        f.box(trim, x, y, 0.46, ww + 0.33, wh + 0.32, 0.22);
        f.box(k % 3 === 0 ? 0x677d89 : 0x8394a1, x, y, 0.59, ww, wh, 0.11, 'window');
        f.box(trim, x, y, 0.67, 0.093, wh, 0.052);
        for (const v of [-0.19, 0.19]) f.box(trim, x, y + v * wh, 0.67, ww, 0.074, 0.052);
        f.box(trim, x, y - wh / 2 - 0.18, 0.49, ww + 0.55, 0.16, 0.52);
        if (y === -10) f.box(ivory, x, y + wh / 2 + 0.14, 0.55, ww + 0.48, 0.21, 0.51);
      }
      if (!nearEntry) {
        f.box(slate, x, -20.31, 0.647, 1.35, 2.63, 0.13);
        f.box(ivory, x, -20.31, 0.72, 0.08, 2.63, 0.03);
      }
      if (!center) {
        f.box(trim, x - bay / 2, -9.2, 0.45, 0.36, 17.46, 0.63);
        f.box(trim, x - bay / 2, -1.49, 0.58, 0.65, 0.4, 0.59);
        f.box(trim, x - bay / 2, 0.58, 0.18, 0.46, 1.19, 0.47);
        for (let j = 1; j <= 6; j++) f.box(trim, x - bay / 2 + (j * bay) / 7, 0.54, 0.18, 0.13, 1.1, 0.17);
      }
    }
    if (center) continue;
    f.box(trim, w / 2, -9.2, 0.45, 0.36, 17.46, 0.63);
    f.box(trim, 0, 1.15, 0.16, w + 0.12, 0.19, 0.59);
    f.box(copper, 0, 1.25, 0.16, w + 0.23, 0.08, 0.62);
    if (index === 0 || index === 6) {
      f.box(copper, 0, 1.85, -7, w - 0.5, 0.21, 14.29, 'trim', 0, 0.23);
      f.box(copper, 0, 3.47, -13.93, w - 0.3, 0.2, 0.46);
      f.box(copper, 0, 1.85, -20.87, w - 0.5, 0.21, 14.29, 'trim', 0, -0.23);
    }
  }
}

function stateHouse(group: T.Group, batch: Batch, base: number, gold: T.Material, entry?: Entry) {
  const x = -2073.05,
    z = -4908.8;
  // The revolved profile includes the lower rolled seam, gilded dome,
  // ventilator cap and finial. Its centre follows the survey's circular ring.
  const profile = [
    [0, 5.14],
    [9.2, 5.14],
    [9.2, 5.45],
    [8.94, 5.54],
    [8.87, 6.13],
    [8.68, 7.14],
    [8.28, 8.28],
    [7.76, 9.23],
    [7.03, 10.26],
    [6.04, 11.31],
    [5.1, 12.09],
    [3.86, 12.78],
    [2.44, 13.37],
    [1.56, 13.53],
    [1.56, 13.95],
    [0, 13.95],
    [0, 16.06],
    [1.24, 16.06],
    [1.19, 16.35],
    [0.5, 16.83],
    [0.27, 17.23],
    [0.42, 17.6],
    [0.07, 18.63],
    [0, 18.63],
  ].map(([radius, y]) => new T.Vector2(radius, y));
  const dome = new T.Mesh(new T.LatheGeometry(profile, 56), gold);
  dome.position.set(x, base, z);
  dome.castShadow = dome.receiveShadow = true;
  group.add(dome);
  stateFront(batch, base, entry);
  for (let k = 0; k < 32; k++) {
    const arc = (k * Math.PI) / 16;
    const f = new Facade(batch, x, z, arc, base);
    f.box(ivory, 0, 1.67, 8.63, 1.73, 6.87, 0.72);
    f.box(slate, 0, 2.34, 9.011, 1.28, 4.29, 0.07, 'window');
    f.box(ivory, 0, 2.35, 9.15, 0.17, 4.4, 0.35);
    f.box(ivory, 0, 4.91, 9.04, 1.89, 0.48, 0.86);
    f.box(copper, 0, 5.15, 9.18, 1.91, 0.1, 0.79);
    if (k % 4 === 0) {
      f.box(ivory, 0, 14.95, 0.92, 0.85, 2.46, 0.23);
      f.box(slate, 0, 15, 1.053, 0.54, 1.68, 0.08);
      f.box(copper, 0, 16.09, 1.03, 1.01, 0.19, 0.47);
    }
  }
  // Classical portico on the face toward Boston Common. Leave street
  // level clear so a listing can still have a working door.
  const front = new Facade(batch, -2070.15, -4894.8, 0.202, base);
  front.box(ivory, 0, -17.91, 0.62, 30.1, 0.82, 1.93);
  front.box(ivory, 0, -1.13, 0.76, 31.72, 1.78, 2.29);
  front.box(copper, 0, -0.13, 0.77, 32.07, 0.22, 2.51);
  for (let i = 0; i < 8; i++) {
    const u = (i - 3.5) * 3.99;
    front.box(ivory, u, -9.73, 1.03, 0.88, 15.75, 0.88);
    for (const y of [-17.38, -2.39]) {
      front.box(ivory, u, y, 1.03, 1.28, 0.77, 1.25);
      front.box(ivory, u, y + 0.28, 1.03, 1.57, 0.19, 1.54);
    }
  }
  const face = new T.Shape();
  face.moveTo(-15.95, 0);
  face.lineTo(15.95, 0);
  face.lineTo(0, 4.48);
  face.closePath();
  const pediment = new T.Mesh(
    new T.ExtrudeGeometry(face, { depth: 2.36, bevelEnabled: false }),
    new T.MeshStandardMaterial({ color: ivory, roughness: 0.8 }),
  );
  pediment.position.set(-2070.26, base, -4895.34);
  pediment.rotation.y = 0.202;
  group.add(pediment);
  for (const s of [-1, 1]) front.box(copper, s * 8, 2.26, 0.73, 16.91, 0.21, 2.7, 'trim', 0, 0, -s * 0.274);
}

function prudential(batch: Batch, base: number) {
  const f = new Facade(batch, -3623.55, -3685.8, 0.35, base);
  f.box(0x5b666b, 0, 1.64, 0, 39, 3.31, 45);
  f.box(0xb2b7b6, 0, 3.52, 0, 39.73, 0.47, 45.79);
  f.box(slate, 0, 6.69, 0, 12.4, 6.66, 14.86);
  const bands = [10, 24, 38, 51, 63, 72];
  for (let i = 0; i < bands.length - 1; i++) {
    const side = 2.36 - i * 0.39,
      h = bands[i + 1] - bands[i];
    f.box(i % 2 ? ivory : 0x9a4435, 0, bands[i] + h / 2, 0, side, h, side);
    f.box(slate, 0, bands[i], 0, side + 0.9, 0.92, side + 0.9);
  }
  f.box(ivory, 0, 77, 0, 0.26, 12, 0.26);
  for (const dx of [-16, 16]) for (const dz of [-19, 19]) f.box(0x9c9f9c, dx, 9, dz, 0.46, 15, 0.46);
}

export function rooflines(
  buildings: Building[],
  entries: Entry[],
  paint: Paint,
  sample: (building: Building, entry?: Entry) => GroundFloor,
) {
  const group = new T.Group();
  const gold = new T.MeshStandardMaterial({
    color: 0xf6bd4b,
    metalness: 0.72,
    roughness: 0.29,
    envMapIntensity: 1.24,
  });
  // A soft upward wash on the portico columns and a gilded highlight
  // over the Common, both baked into the two existing material passes.
  gold.onBeforeCompile = (s) => {
    s.uniforms.night = atmosphere.night;
    s.uniforms.dusk = atmosphere.dusk;
    s.vertexShader =
      'varying float gilt;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n gilt=.39+.31*normal.x;');
    s.fragmentShader =
      'uniform float night,dusk; varying float gilt;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance=vec3(1.,.435,.063)*max(night,.56*dusk)*gilt;',
      );
  };
  const columns = new T.MeshStandardMaterial({ roughness: 0.73 });
  columns.onBeforeCompile = (s) => {
    s.uniforms.night = atmosphere.night;
    s.uniforms.dusk = atmosphere.dusk;
    s.vertexShader =
      'varying float span;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec2 dist=(instanceMatrix*vec4(position,1.)).xz-vec2(-2070.15,-4894.8);
      span=dot(dist,vec2(.97967,-.20063));`,
      );
    s.fragmentShader =
      'varying float span; uniform float night,dusk;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      float uplight=.19-.075*cos(span*1.575);
      totalEmissiveRadiance=diffuseColor.rgb*vec3(1.,.6,.32)*uplight*max(night,dusk*.51);`,
      );
  };
  const doors = new Map(entries.map((e) => [e.buildingId, e]));
  for (const b of buildings) {
    if (b.id !== 'b127509' && b.id !== 'b129266') continue;
    const batch = new Batch();
    const base = sample(b, doors.get(b.id)).floor + b.height;
    if (b.id === 'b127509') stateHouse(group, batch, base, gold, doors.get(b.id));
    else prudential(batch, base);
    group.add(batch.finish(b.id === 'b127509' ? { ...paint, trim: columns } : paint));
  }
  const meshes = group.children.filter((o) => o instanceof T.Mesh);
  return {
    group,
    dispose() {
      columns.dispose();
      for (const m of meshes) m.material.dispose();
    },
  };
}
