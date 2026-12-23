import * as T from 'three';
import { atmosphere } from '../../../lib/v006/atmosphere';
import { preferences } from '../../../lib/v007/preferences';
import type { City } from '../../../lib/v006/city';
import { seeded } from '../../v001/furniture/materials';
import { instances, Model } from '../../v003/streets/geometry';
import type { Fixture } from './fixtures';

// The outdoor canvas updates these shared uniforms once per frame. Retaining
// a little water and snow between weather presets avoids instant dry asphalt.
export const weathering = {
  breezeTime: { value: 0 },
  standingRain: { value: 0 },
  snowPack: { value: 0 },
  shower: atmosphere.rain,
};
export const gardenLight = {
  detailed: {
    get value() {
      return preferences.quality === 'High';
    },
  },
  sunlight: { value: new T.Vector3(-50, 42, 31).normalize() },
  overcast: atmosphere.cloud,
  twilight: atmosphere.night,
};
export function settleWeather(seconds: number, conditions = atmosphere) {
  const { breezeTime, standingRain, snowPack } = weathering;
  const dt = Math.min(0.1, Math.max(0, seconds - breezeTime.value));
  breezeTime.value = seconds;
  function settle(w: { value: number }, target: number, rise: number, fall: number) {
    const speed = target > w.value ? rise : fall;
    w.value += (target - w.value) * (1 - Math.exp(-dt * speed));
    if (Math.abs(target - w.value) < 0.001) w.value = target;
  }
  settle(standingRain, conditions.rain.value, 1.65, 0.54);
  settle(snowPack, conditions.snow.value, 0.44, 0.46);
}

// Bend only the tips of each plant. World-space gusts pass through adjacent
// crowns together, with a smaller flutter varying from branch to branch.
function wind(shader: T.WebGLProgramParametersWithUniforms, blades = false) {
  Object.assign(shader.uniforms, weathering);
  shader.vertexShader =
    'uniform float breezeTime, shower;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 root=instanceMatrix[3].xz;
        float phase=dot(root,vec2(.29,.14))-1.93*breezeTime;
        float bend=sin(phase)*.71+.29*sin(1.7*phase+position.z*2.8+position.y);
        float tip=${blades ? 'max(position.y,0.)*.153' : 'smoothstep(2.2,8.4,position.y)*.108'};
        vec2 gust=vec2(.91,.42)*bend*tip*(.72+shower);
        transformed.xz+=vec2(dot(instanceMatrix[0].xz,gust),dot(instanceMatrix[2].xz,gust));
      #endif`,
    );
}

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

export function leavesMaterial(canopy: T.Texture, distant = false, living = false) {
  const m = new T.MeshLambertMaterial({
    map: canopy,
    side: T.DoubleSide,
    vertexColors: true,
    alphaTest: 0.32,
    alphaToCoverage: true,
    emissive: 0x0c1107,
  });
  m.customProgramCacheKey = () => (distant ? 'boston-grove' : 'boston-maple') + (living ? '-wind' : '');
  m.onBeforeCompile = (s) => {
    // Draw both shapes in the transition zone. Fade by fragment distance
    // inside that zone so updating the instance list never exposes a swap.
    const weight = distant
      ? 'smoothstep(77.,103.,range)*(1.-smoothstep(305.,378.,range))'
      : '(1.-smoothstep(99.,121.,range))';
    if (living && !distant) wind(s);
    if (living) {
      // Light entering through a thin outer leaf is warmer than skylight
      // reaching the underside. Compute canopy depth once per vertex.
      Object.assign(s.uniforms, gardenLight);
      s.vertexShader =
        'varying float canopyDepth;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float heightInTree=smoothstep(2.45,8.3,position.y);
          float radial=smoothstep(.35,2.2,length(position.xz));
          canopyDepth=.67*heightInTree+.33*radial;
        `,
        );
      s.fragmentShader =
        'varying float canopyDepth; uniform bool detailed; uniform vec3 sunlight; uniform float overcast,twilight;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        if (detailed) {
          vec3 toSun=mat3(viewMatrix)*sunlight;
          float backlit=max(0.,dot(toSun,normalize(-vViewPosition)));
          float shine=backlit*backlit*(1.-overcast)*(1.-twilight)*(1.-snowCover);
          vec3 shade=mix(vec3(.48,.6,.69),vec3(1.18,1.08,.95),canopyDepth);
          outgoingLight*=shade;
          float lum=dot(outgoingLight,vec3(.24,.68,.08));
          outgoingLight=mix(outgoingLight,vec3(lum),.095);
          outgoingLight+=diffuseColor.rgb*vec3(1.37,1.06,.32)*shine*(.27+.7*canopyDepth);
        }
        #include <opaque_fragment>
        `,
        );
    }
    s.uniforms.snowCover = living ? weathering.snowPack : atmosphere.snow;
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

// A single batch of low ground cover. Several domed stems share a root
// and have darker interiors. Vary instance size, rotation and colour.
function lowShrub() {
  const shrub = new Model(),
    rand = seeded('Roxbury shrubs');
  for (let i = 0; i < 13; i++) {
    const angle = i * 2.39996,
      r = rand() * 0.38;
    const x = Math.cos(angle) * r,
      z = Math.sin(angle) * r;
    const h = 0.24 + rand() * 0.2 - r * 0.31;
    const foliage = new T.IcosahedronGeometry(1, 0)
      .scale(0.22 + rand() * 0.1, h, 0.18 + rand() * 0.14)
      .translate(x, h * 0.78, z);
    shrub.add(foliage, [0x395625, 0x4a6329, 0x4c5a25, 0x747331][i % 4]);
    const color = foliage.attributes.color,
      position = foliage.attributes.position;
    for (let k = 0; k < color.count; k++) {
      const shade = 0.28 + 1.12 * T.MathUtils.smoothstep(position.getY(k), 0, h * 1.62);
      color.setXYZ(k, shade * color.getX(k), shade * color.getY(k), shade * color.getZ(k));
    }
  }
  return shrub.finish();
}

// Short, layered fans break up the silhouette of the shaded shrub cores.
function shrubSprays() {
  const crown = new Model();
  for (let i = 0; i < 24; i++) {
    const a = i * 2.4,
      r = 0.18 + (0.23 * (i % 5)) / 4,
      h = 0.58 - 0.65 * r + 0.07 * Math.sin(i * 7);
    const g = new T.PlaneGeometry(0.64, 0.58)
      .rotateX(0.16 + 0.21 * (i % 6))
      .rotateY(a)
      .translate(r * Math.sin(a), h, r * Math.cos(a));
    crown.add(g, new T.Color(0.82, 0.82, 0.64));
  }
  return crown.finish();
}

export function groundCover(city: City, sheet: T.Texture, canopy?: T.Texture) {
  const greens = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  if (city.v007) {
    greens.customProgramCacheKey = () => 'verge-wind';
    greens.onBeforeCompile = (s) => {
      wind(s, true);
      s.fragmentShader =
        'uniform float snowPack;\n' +
        s.fragmentShader.replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        float tip=smoothstep(.04,.18,diffuseColor.g);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.58,.66,.78)*(.39+.56*tip),snowPack);`,
        );
    };
  }
  const bushes = city.v007 ? instances(lowShrub(), greens, 156, false) : null;
  const sprays =
    bushes && canopy ? instances(shrubSprays(), leavesMaterial(canopy, false, true), 156, false) : null;
  const pavement = city.pavement ?? city.ground;
  const clump = instances(tuft(), greens, 1200, false);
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
    if (bushes && !f.street && d < 64 ** 2 && bushes.mesh.count < 153) {
      const q = seeded('bush' + f.x + ',' + f.z);
      if (q() < 0.5) {
        const scale = (0.73 + q() * 0.68) * (1 - T.MathUtils.smoothstep(d, 48 ** 2, 64 ** 2));
        for (let i = 0; i < 3; i++) {
          const yaw = i * 2.4 + f.yaw;
          const x = f.x + Math.cos(yaw) * 0.89,
            z = f.z + Math.sin(yaw) * 0.89;
          if (!city.clearOfRoad(x, z, 1.35) || !city.walkable([x, z])) continue;
          tint.setRGB(0.74 + 0.69 * q(), 0.72 + 0.39 * q(), 0.63 + 0.5 * q());
          const y = city.ground(x, z),
            height = scale * (0.71 + q() * 0.45);
          bushes.at(x, y, z, yaw, scale, height, scale * 0.91, tint);
          if (sprays && gardenLight.detailed.value)
            sprays.at(x, y, z, yaw, scale * 1.19, height * 1.24, scale * 1.12, tint);
        }
      }
    }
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
    if (city.v007 && f.street && clump.mesh.count <= 1194) {
      const cover = 1 - T.MathUtils.smoothstep(d, 25 ** 2, 36 ** 2);
      // Small shoots around the tree grate, away from the walking line.
      for (let i = 0; i < 6; i++) {
        const a = i * 1.057 + f.yaw,
          x = f.x + 0.24 * Math.cos(a),
          z = f.z + 0.24 * Math.sin(a);
        clump.at(x, pavement(x, z), z, a, 0.57, cover * (0.36 + 0.09 * (i % 3)), 0.63);
      }
    }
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
      fallen.at(x, pavement(x, z) + 0.011, z, a * 3, w, 1, w * 1.73, tint);
    }
  }
  return {
    meshes: [clump.mesh, fallen.mesh, ...(bushes ? [bushes.mesh] : []), ...(sprays ? [sprays.mesh] : [])],
    plant,
  };
}
