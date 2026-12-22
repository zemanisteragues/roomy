import * as T from 'three';
import type { City } from '../../../lib/v006/city';
import { seeded } from '../../v001/furniture/materials';
import { instances, Model } from '../../v003/streets/geometry';
import { growTrees, leaves } from '../../v003/streets/trees';
import { bench } from '../../v005/campus/ground/planting';
import { water, sailboat } from '../../v005/campus/ground/harbor';
import type { Fixture } from './fixtures';
import { streetPlates } from './signs';
import { groundCover, leavesMaterial, roundCrown } from './foliage';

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

function lantern() {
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
  const cover = groundCover(city, sheet);
  const wood = new T.MeshStandardMaterial({ map: bark, normalMap: normal, roughness: 1, vertexColors: true });
  const foliage = leavesMaterial(canopy);
  const metal = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.18 });
  const maple = growTrees().map((m) => {
    m.litter.dispose();
    return { trunk: instances(m.bark, wood, 512), crown: instances(roundCrown(m.crown), foliage, 512) };
  });
  const distant = instances(roundCrown(grove()), leavesMaterial(canopy, true), 4096, false);
  const stem = instances(
    new T.CylinderGeometry(0.08, 0.18, 5.2, 5).translate(0, 2.58, 0),
    new T.MeshLambertMaterial({ color: 0x43352d }),
    4096,
    false,
  );
  const rail = instances(bridgePanel(), metal, 8192);
  const panel = new T.Matrix4();
  const lamp = instances(lantern(), metal, 768);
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
    pz = Infinity;
  const tint = new T.Color();
  function update({ x, z }: T.Vector3) {
    if ((px - x) ** 2 + (pz - z) ** 2 < 36) return;
    px = x;
    pz = z;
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
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  return { meshes: [...meshes, plates.mesh], update, canopy, sheet, signs: plates.map };
}

export function ocean(city: City, sky: T.Texture) {
  const sea = water(sky);
  sea.position.set(-2200, 0, -2300);
  sea.scale.setScalar(1.5);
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
    meshes: [sea, yachts.mesh],
    update: (time: number) => {
      sea.material.uniforms.time.value = time;
    },
  };
}
