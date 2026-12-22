import * as T from 'three';
import { atmosphere } from '../../../lib/v006/atmosphere';
import type { City } from '../../../lib/v006/city';
import { seeded } from '../../v001/furniture/materials';
import { instances } from '../../v003/streets/geometry';
import type { Fixture } from './fixtures';

// A tree should catch a single highlight across its crown. Give the leaf
// cards a shared, rounded field of normals, shading the branches inside.
export function roundCrown(g: T.BufferGeometry) {
  const { position: p, color, normal } = g.attributes;
  const n = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    n.fromBufferAttribute(p, i);
    n.y = (n.y - 5.25) * 0.7;
    const light = 0.65 + 0.5 * T.MathUtils.smoothstep(n.length(), 0.5, 2.75);
    color.setXYZ(i, color.getX(i) * light, color.getY(i) * light, color.getZ(i) * light);
    n.y = Math.max(0.4, n.y + 1.5);
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

export function leavesMaterial(canopy: T.Texture, distant = false) {
  const m = new T.MeshLambertMaterial({
    map: canopy,
    side: T.DoubleSide,
    vertexColors: true,
    alphaTest: 0.32,
    alphaToCoverage: true,
    emissive: 0x0c1107,
  });
  m.customProgramCacheKey = () => (distant ? 'boston-grove' : 'boston-maple');
  m.onBeforeCompile = (s) => {
    // Draw both shapes in the transition zone. Fade by fragment distance
    // inside that zone so updating the instance list never exposes a swap.
    const weight = distant
      ? 'smoothstep(77.,103.,range)*(1.-smoothstep(305.,378.,range))'
      : '(1.-smoothstep(99.,121.,range))';
    s.uniforms.snowCover = atmosphere.snow;
    s.fragmentShader =
      'uniform float snowCover;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        float leaf=dot(diffuseColor.rgb, vec3(.28,.61,.11));
        vec3 frost=mix(vec3(.035,.044,.052),vec3(.77,.82,.90),smoothstep(.03,.23,leaf));
        diffuseColor.rgb=mix(diffuseColor.rgb,frost,snowCover*.985);
      `,
        )
        .replace(
          '#include <alphatest_fragment>',
          'float range=length(vViewPosition);\n diffuseColor.a*=' +
            weight +
            ';\n#include <alphatest_fragment>',
        )
        .replace(
          '#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\n normal*=faceDirection;',
        );
  };
  return m;
}

// Low clusters of tapered leaves rooted in the verge. The dark bases and
// pale tips are baked into one shared geometry and need no alpha test.
function tuft() {
  const rand = seeded('Boston verge');
  const xyz: number[] = [],
    colors: number[] = [];
  for (let i = 0; i < 74; i++) {
    const a = rand() * Math.PI * 2,
      r = 0.14 * Math.sqrt(rand());
    const x = r * Math.cos(a),
      z = r * Math.sin(a);
    const h = (0.14 + rand() * 0.22) * (1 - 2.1 * r),
      width = 0.012 + rand() * 0.018;
    const dx = width * Math.cos(a),
      dz = width * Math.sin(a);
    xyz.push(x - dz, -0.035, z + dx, x + dz, -0.035, z - dx, x * 2.2, h, z * 2.2);
    const gold = rand() ** 3;
    colors.push(
      0.022,
      0.039,
      0.009,
      0.029,
      0.054,
      0.01,
      0.105 + 0.28 * gold,
      0.186 + 0.095 * gold,
      0.035 + 0.017 * gold,
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export function groundCover(city: City, sheet: T.Texture) {
  const clump = instances(
    tuft(),
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
    1200,
    false,
  );
  const leaf = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const uv = leaf.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (165 + uv.getX(i) * 182) / 1024, 0.608 + uv.getY(i) * 0.38);
  const fallen = instances(
    leaf,
    new T.MeshLambertMaterial({ map: sheet, alphaTest: 0.39, alphaToCoverage: true }),
    2600,
    false,
  );
  const tint = new T.Color();
  function plant(f: Fixture, rand: () => number, d: number) {
    if (!f.street) {
      const cover = 1 - T.MathUtils.smoothstep(d, 48 ** 2, 70 ** 2);
      for (let i = 0; i < 13 && clump.mesh.count < 1200; i++) {
        const a = i * 2.4,
          r = 0.33 + rand() * 0.52;
        const x = f.x + r * Math.cos(a),
          z = f.z + r * Math.sin(a);
        const scale = 0.78 + rand() * 0.76;
        clump.at(x, city.ground(x, z), z, a, scale, scale * cover, scale);
      }
    }
    if (d >= 36 ** 2) return;
    const fill = 1 - T.MathUtils.smoothstep(d, 24 ** 2, 36 ** 2);
    // Use the exact height for each leaf so that tilted streets never cut
    // through a whole patch. Keep litter low and sparse on the pavement.
    for (let i = 0; i < 24 && fallen.mesh.count < 2600; i++) {
      const a = rand() * Math.PI * 2,
        r = 0.59 + rand() ** 2 * 1.84;
      const x = f.x + r * Math.cos(a),
        z = f.z + r * Math.sin(a);
      const w = (0.048 + rand() * 0.046) * fill;
      tint.setRGB(1.3 + rand() * 2.9, 0.45 + 0.57 * rand(), 0.17);
      fallen.at(x, city.ground(x, z) + 0.011, z, a * 3, w, 1, w * 1.73, tint);
    }
  }
  return { meshes: [clump.mesh, fallen.mesh], plant };
}
