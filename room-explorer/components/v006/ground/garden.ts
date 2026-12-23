import * as T from 'three';
import type { City } from '../../../lib/v006/city';
import ponds7 from '../../../public/v007/ponds.json';
import ponds from '../../../public/v006/ponds.json';
import { atmosphere } from '../../../lib/v006/atmosphere';
import { seeded } from '../../v001/furniture/materials';
import { instances, Model } from '../../v003/streets/geometry';
import { growTrees, leaves } from '../../v003/streets/trees';
import { bench } from '../../v005/campus/ground/planting';
import { water, sailboat } from '../../v005/campus/ground/harbor';
import type { Fixture } from './fixtures';
import { streetPlates } from './signs';
import { gardenLight, groundCover, leavesMaterial, roundCrown, settleWeather } from './foliage';
import { halos, lanternMaterial, pools } from './lamps';

function bridgePanel() {
  const m = new Model();
  const green = 0x253d38;
  m.box(0x988c77, [0.5, -0.42, 0], [1, 1.43, 0.36]);
  m.box(0xb9b09c, [0.5, 0.29, 0], [1, 0.08, 0.405]);
  m.box(green, [0.5, 0.44, 0], [1, 0.054, 0.089]);
  m.box(green, [0.5, 1.09, 0], [1, 0.084, 0.145]);
  for (let i = 0; i < 4; i++) m.box(green, [(i + 0.5) / 4, 0.74, 0], [0.058, 0.62, 0.044]);
  m.box(green, [0, 0.715, 0], [0.092, 0.775, 0.097]);
  return m.finish();
}

export function lantern() {
  const post = new Model(),
    iron = 0x28302d,
    trim = 0x485150;
  const cylinder = (a: number, b: number, bottom: number, top: number, c = iron) => {
    post.tube(c, [0, a, 0], [0, b, 0], bottom, top, 10);
  };
  cylinder(-0.11, 0.14, 0.223, 0.21);
  cylinder(0.14, 0.6, 0.174, 0.134);
  cylinder(0.57, 0.78, 0.163, 0.08);
  cylinder(0.78, 3.86, 0.085, 0.053);
  for (const h of [0.15, 0.55, 0.84, 3.68, 3.82]) {
    const r = h < 0.56 ? 0.193 : 0.1;
    cylinder(h, h + 0.053, r, r, trim);
  }
  cylinder(3.85, 4, 0.069, 0.185);
  cylinder(4, 4.03, 0.212, 0.212, trim);
  cylinder(4.03, 4.47, 0.168, 0.235, 0xffe4bc);
  for (let i = 0; i < 6; i++) {
    const x = Math.sin((i * Math.PI) / 3),
      z = Math.cos((i * Math.PI) / 3);
    post.tube(iron, [x * 0.17, 4, z * 0.17], [x * 0.24, 4.49, z * 0.24], 0.016, 0.016, 5);
  }
  cylinder(4.47, 4.51, 0.28, 0.28, trim);
  cylinder(4.51, 4.66, 0.28, 0.12);
  cylinder(4.65, 4.77, 0.12, 0.027);
  // Bronze beadwork on the lantern and a reflector around the base.
  cylinder(4.5, 4.53, 0.283, 0.272, 0xaf8955);
  cylinder(4.74, 4.81, 0.052, 0.029, 0xb69163);
  cylinder(0.33, 0.38, 0.162, 0.158, 0xd69042);
  return post.finish();
}

// A distant tree uses a tapered stem and four sprays of leaves instead of
// the fully branched and textured model within walking distance.
function grove() {
  const crown = new Model();
  for (let i = 0; i < 4; i++) {
    const g = new T.PlaneGeometry(8, 7.4).rotateY((i * Math.PI) / 4).translate(0, 5.75, 0);
    crown.add(g);
  }
  return crown.finish();
}

export function garden(city: City, images: T.Texture[]) {
  const [, , , , , , bark, normal, leaf, mask] = images;
  const { canopy, sheet } = leaves(leaf, mask);
  const cover = groundCover(city, sheet, canopy);
  const wood = new T.MeshStandardMaterial({ map: bark, normalMap: normal, roughness: 1, vertexColors: true });
  const foliage = leavesMaterial(canopy, false, city.v007);
  const metal = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.18 });
  const maple = growTrees().map((m) => {
    m.litter.dispose();
    return { trunk: instances(m.bark, wood, 512), crown: instances(roundCrown(m.crown), foliage, 512) };
  });
  const distant = instances(roundCrown(grove()), leavesMaterial(canopy, true, city.v007), 4096, false);
  const stem = instances(
    new T.CylinderGeometry(0.08, 0.18, 5.2, 5).translate(0, 2.58, 0),
    new T.MeshLambertMaterial({ color: 0x43352d }),
    4096,
    false,
  );
  const rail = instances(bridgePanel(), metal, 8192);
  const panel = new T.Matrix4();
  const lamp = instances(lantern(), lanternMaterial(), 768);
  const glow = halos(lamp.mesh);
  const spill = pools(city.ground);
  let lampsOn = false;
  const seat = instances(bench(), metal, 200);
  const meshes = [
    ...maple.flatMap((m) => [m.trunk.mesh, m.crown.mesh]),
    rail.mesh,
    lamp.mesh,
    seat.mesh,
    distant.mesh,
    stem.mesh,
    ...cover.meshes,
  ];
  for (const mesh of meshes) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  // All instance batches are local to the camera, even when viewing the
  // dense South End. Keep generation independent of the order of the tiles.
  const bins = new Map<number, Fixture[]>();
  const cell = 110;
  for (const f of city.trees) {
    const key = Math.floor(f.x / cell) * 10000 + Math.floor(f.z / cell);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key)!.push(f);
  }
  const plates = streetPlates(city);
  let px = Infinity,
    pz = Infinity,
    high = false;
  const tint = new T.Color();
  function update({ x, z }: T.Vector3) {
    if (city.v007) settleWeather(performance.now() * 0.001);
    const lit = atmosphere.night.value + atmosphere.dusk.value > 0.001;
    glow.visible = spill.mesh.visible = lit;
    const detailed = !!city.v007 && gardenLight.detailed.value;
    if (detailed === high && (px - x) ** 2 + (pz - z) ** 2 < 36) {
      if (lit && !lampsOn) spill.update(lamp.mesh, x, z);
      lampsOn = lit;
      return;
    }
    px = x;
    pz = z;
    high = detailed;
    for (const m of meshes) m.count = 0;
    const markers: Fixture[] = [];
    const ix = Math.floor(x / cell),
      iz = Math.floor(z / cell);
    for (let i = ix - 4; i <= ix + 4; i++)
      for (let k = iz - 4; k <= iz + 4; k++) {
        const list = bins.get(i * 10000 + k);
        if (!list) continue;
        for (const f of list) {
          const d = (x - f.x) ** 2 + (z - f.z) ** 2;
          if (d > 395 ** 2) continue;
          const y = f.level ?? city.ground(f.x, f.z);
          if (f.kind === 'rail') {
            if (!f.next || d > 192 ** 2 || rail.mesh.count >= 8192) continue;
            const dx = f.next[0] - f.x,
              dz = f.next[1] - f.z,
              dy = f.next[2] - y;
            // Shear each panel to the rise of its two endpoints. Posts
            // remain vertical, the handrail follows the deck continuously.
            panel.set(dx, 0, Math.sin(f.yaw), f.x, dy, 1, 0, y, dz, 0, Math.cos(f.yaw), f.z, 0, 0, 0, 1);
            rail.mesh.setMatrixAt(rail.mesh.count++, panel);
          } else if (f.kind === 'lamp') {
            if (f.street && d < 92 ** 2) markers.push(f);
            if (d < 203 ** 2 && lamp.mesh.count < 768) lamp.at(f.x, y, f.z, f.yaw);
          } else if (f.kind === 'bench') {
            if (d < 116 ** 2 && seat.mesh.count < 200) seat.at(f.x, y - 0.018, f.z, f.yaw);
          } else {
            const random = seeded('Boston ' + f.x.toFixed(1) + ',' + f.z.toFixed(1));
            const model = maple[Math.floor(random() * maple.length)];
            const yaw = random() * Math.PI * 2,
              radius = 0.75 + 0.6 * random(),
              height = 0.91 + 0.47 * random();
            const autumn = random(),
              lum = 0.88 + random() * 0.44;
            if (autumn > 0.92) tint.setRGB(3.5, 0.58, 0.18);
            else if (autumn > 0.75) tint.setRGB(2.8, 1.25, 0.37);
            else tint.setRGB(0.62 + random() * 0.76, 1.05 + random() * 0.42, 1.04 + random() * 0.62);
            if (city.v007) {
              // Add cooler, deeper greens along streets and keep some
              // stands of early red foliage around parks and open land.
              if (autumn < 0.22) tint.setRGB(0.38 + autumn, 0.88, 0.87 + 1.13 * autumn);
              else if (autumn > 0.925) tint.setRGB(3.24, 0.32, 0.21);
            }
            tint.multiplyScalar(lum);
            if (d < 133 ** 2 && model.trunk.mesh.count < 512) {
              model.trunk.at(f.x, y - 0.09, f.z, yaw, radius, height, radius);
              model.crown.at(f.x, y - 0.09, f.z, yaw, radius, height, radius, tint);
            } else if (stem.mesh.count < 4096) {
              stem.at(f.x, y - 0.1, f.z, yaw, radius, height, radius);
            }
            if (d < 70 ** 2) cover.plant(f, random, d);
            if (d > 64 ** 2 && distant.mesh.count < 4096) {
              distant.at(f.x, y, f.z, yaw, radius, height, radius, tint);
            }
          }
        }
      }
    plates.update(markers);
    glow.count = lamp.mesh.count;
    if (lit) spill.update(lamp.mesh, x, z);
    lampsOn = lit;
    for (const m of meshes) {
      // Only the compacted prefix changed. In particular the long bridge
      // rail buffer is usually empty while driving through the city.
      if (!m.count) continue;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) {
        m.instanceColor.clearUpdateRanges();
        m.instanceColor.addUpdateRange(0, m.count * 3);
        m.instanceColor.needsUpdate = true;
      }
    }
  }
  return { meshes: [...meshes, plates.mesh, glow, spill.mesh], update, canopy, sheet, signs: plates.map };
}

export function ocean(city: City, sky: T.Texture) {
  const sea = water(sky);
  Object.assign(sea.material.uniforms, {
    night: atmosphere.night,
    dusk: atmosphere.dusk,
    cloud: atmosphere.cloud,
    mist: atmosphere.fog,
  });
  // Keep the wave normals and the reflected sky in sync with the light.
  // Break distant lights into vertical glints along individual wave crests.
  sea.material.fragmentShader =
    'uniform float night, dusk, cloud, mist;\n' +
    sea.material.fragmentShader.replace(
      'gl_FragColor = vec4(sea,1.);',
      `
      vec3 horizonColor = mix(vec3(.54,.64,.71),vec3(.83,.38,.19),dusk*(1.-cloud));
      horizonColor = mix(horizonColor,vec3(.041,.065,.12),night);
      float grazing = pow(1.-max(.0,v.y),4.);
      vec3 grey = vec3(dot(sea,vec3(.24,.59,.17)));
      sea = mix(sea,grey*vec3(.51,.65,.78),cloud*.83);
      sea = mix(sea,horizonColor,.42*dusk*(1.-cloud)*grazing);
      sea *= mix(vec3(1.),vec3(.047,.084,.17),night);
      float glint = smoothstep(.83,.975,fract(dot(r.xz,vec2(4.56,2.91))))*grazing;
      sea += vec3(.17,.092,.032)*night*glint*pow(1.-a,2.);
      sea = mix(sea,horizonColor,mist*smoothstep(10.,186.,dist));
      gl_FragColor = vec4(sea,1.);
    `,
    );
  if (city.v007) {
    Object.assign(sea.material.uniforms, gardenLight, { storm: atmosphere.rain });
    sea.material.fragmentShader =
      'uniform bool detailed; uniform vec3 sunlight; uniform float storm;\n' +
      sea.material.fragmentShader
        .replace(
          'vec3 normal=normalize(vec3(ripple.x,1.,ripple.y));',
          `
      if (detailed) {
        // Long swells, crossed wind waves and fine capillary ripples.
        // Filter the pixel footprint before the waves reach the horizon.
        vec2 span=fwidth(q);
        float footprint=max(span.x,span.y);
        float finer=1.-smoothstep(.036,.21,footprint);
        float chop=1.-smoothstep(.23,1.25,footprint);
        float swellA=cos(dot(q,vec2(.31,.82))+time*1.87+slow*2.7);
        float swellB=cos(dot(q,vec2(.73,-.44))-time*1.54);
        vec2 crests=vec2(.013,.045)*swellA+vec2(.017,-.012)*swellB;
        vec2 wind=vec2(a-.5,b-.5)*.148*chop+turn*(vec2(c,d)-.5)*.143*finer;
        ripple=(wind+crests*(1.-smoothstep(1.6,6.,footprint)))*(1.+storm*.53);
      }
      vec3 normal=normalize(vec3(ripple.x,1.,ripple.y));`,
        )
        .replace(
          'gl_FragColor = vec4(sea,1.);',
          `
      if(detailed){
        // Keep the reflection in the moving sun's plane. Use a wider,
        // dimmer lobe as wind breaks up the surface. At night a cool
        // moon path takes over from the last amber sunset.
        float angle=clamp(dot(v,normal),0.,1.);
        float facing=.023+.81*pow(1.-angle,5.);
        vec3 reflectSky=mix(sky*vec3(.55,.71,.89),vec3(.36,.425,.485),cloud);
        reflectSky=mix(reflectSky,vec3(.68,.345,.195),dusk*(1.-cloud)*.81);
        reflectSky=mix(reflectSky,vec3(.032,.052,.096),night);
        vec3 deep=mix(vec3(.009,.043,.063),vec3(.024,.127,.118),slow*.72+.28*a);
        deep*=1.-.87*night;
        sea=mix(deep,reflectSky,facing);
        vec3 halfRay=normalize(v+sunlight);
        float shine=clamp(dot(halfRay,normal),0.,1.);
        vec3 path=mix(vec3(1.,.91,.69),vec3(1.,.49,.19),dusk);
        path=mix(path,vec3(.09,.165,.28),night);
        float highlights=.29*pow(shine,84.)+2.32*pow(shine,510.-330.*storm);
        sea+=path*highlights*(1.-.97*cloud);
        float haze=max(mist*smoothstep(10.,186.,dist),smoothstep(85.,1080.,dist));
        sea=mix(sea,horizonColor,haze);
      }
      gl_FragColor=vec4(sea,detailed ? .48 : 1.);
      `,
        );
  }
  sea.position.set(-2200, 0, -2300);
  sea.scale.setScalar(city.v007 ? 2.1 : 1.5);
  // Inland basins share the sea shader and clock, but their surfaces sit
  // at the surveyed rim. Keep the shoreline inside the collision polygon.
  const lakes = (city.v007 ? ponds7 : ponds).map(({ ring, level }) => {
    const outline = new T.Shape(city.land[ring].map(([x, z]) => new T.Vector2(x, -z)));
    const lake = new T.Mesh(new T.ShapeGeometry(outline).rotateX(-Math.PI / 2), sea.material);
    lake.position.y = level;
    return lake;
  });
  const yachts = instances(
    sailboat(),
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.57 }),
    128,
    false,
  );
  const rand = seeded('Dorchester Bay regatta');
  for (let i = 0; i < 375 && yachts.mesh.count < 128; i++) {
    const x = rand() * 1600 - 440,
      z = rand() * 5300 - 4400;
    if (city.onLand(x, z) || city.ground(x, z) > -1.3) continue;
    if (
      [0, 1, 2, 3, 4, 5, 6, 7].some((k) =>
        city.onLand(x + Math.sin(k * 0.785) * 26, z + Math.cos(k * 0.785) * 26),
      )
    )
      continue;
    const s = 0.64 + rand() * 0.86;
    yachts.at(x, 0, z, rand() * 1.3 - 0.7, s, s, s);
  }
  return {
    meshes: [sea, ...lakes, yachts.mesh],
    update: (time: number) => {
      sea.material.uniforms.time.value = time;
    },
  };
}
