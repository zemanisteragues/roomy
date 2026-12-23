import * as T from 'three';
import type { City } from '../../lib/v006/city';
import type { Quality } from '../../lib/v007/preferences';
import { seeded } from '../v001/furniture/materials';
import { instances, Model } from '../v003/streets/geometry';
import { growTrees, leaves } from '../v003/streets/trees';
import { leavesMaterial, roundCrown } from '../v006/ground/foliage';
import { tileSize } from '../v006/ground/paint';

// Tilt the ground cover up to catch light through the canopy.
function treeBed() {
  const frame = new Model(),
    plants = new Model();
  const rng = seeded('Back Bay tree bed');
  frame.box(0x42372f, [0, 0.022, 0], [1.58, 0.18, 1.06]);
  for (const side of [-1, 1]) {
    frame.box(0x494745, [0, 0.022, side * 0.55], [1.66, 0.25, 0.07]);
    frame.box(0x494745, [side * 0.795, 0.022, 0], [0.07, 0.25, 1.04]);
    frame.box(0x28342e, [0, 0.32, side * 0.55], [1.64, 0.028, 0.028]);
    for (let i = -2; i <= 2; i++) {
      frame.box(0x28342e, [i * 0.39, 0.23, side * 0.55], [0.029, 0.2, 0.029]);
    }
    for (let i = 0; i < 18; i++) {
      const a = 2.4 * i,
        w = 0.4 + 0.31 * rng();
      const g = new T.PlaneGeometry(w, w)
        .rotateX(-0.5 - 1.2 * rng())
        .rotateY(a)
        .translate(side * (0.51 + 0.13 * Math.cos(a)), 0.21 + 0.11 * rng(), 0.24 * Math.sin(a));
      plants.add(g, new T.Color(0.72, 0.96, 0.71));
    }
  }
  return { bed: frame.finish(), plants: plants.finish() };
}

// Adjacent rooms can see the same block. Share the baked branch atlas and
// tree geometry for as long as either room uses them, leaving loader assets alone.
function nursery(images: T.Texture[]) {
  const { canopy, sheet } = leaves(images[8], images[9]);
  sheet.dispose();
  const bark = images[6].clone();
  bark.colorSpace = T.SRGBColorSpace;
  bark.wrapS = bark.wrapT = T.RepeatWrapping;
  const wood = new T.MeshLambertMaterial({ map: bark, vertexColors: true });
  const foliage = leavesMaterial(canopy, false, true);
  foliage.alphaToCoverage = false;
  const iron = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 });
  const varieties = growTrees().map((tree) => {
    tree.litter.dispose();
    return { trunk: tree.bark, crown: roundCrown(tree.crown) };
  });
  const { bed, plants } = treeBed();
  return {
    varieties,
    wood,
    foliage,
    iron,
    bed,
    plants,
    users: 0,
    dispose() {
      for (const { trunk, crown } of varieties) {
        trunk.dispose();
        crown.dispose();
      }
      for (const item of [wood, foliage, iron, bed, plants, canopy, bark]) item.dispose();
    },
  };
}

const stock = new WeakMap<T.Texture, ReturnType<typeof nursery>>();
const budgets = {
  High: { range: 105, count: 80, beds: 53 },
  Medium: { range: 78, count: 44, beds: 36 },
  Low: { range: 55, count: 21, beds: 24 },
};

export function windowTrees(city: City, x: number, z: number, quality: Quality, images?: T.Texture[]) {
  const group = new T.Group();
  group.name = 'Window street trees';
  const limit = budgets[quality];
  const near = (city.trees ?? [])
    .filter((f) => f.kind === 'tree' && Math.abs(f.x - x) <= limit.range && Math.abs(f.z - z) <= limit.range)
    .map((f) => ({ f, d: Math.hypot(f.x - x, f.z - z) }))
    .filter(({ d }) => d > 3.6 && d <= limit.range)
    .sort((a, b) => a.d - b.d)
    .slice(0, limit.count);
  if (!near.length || !images?.[9]) return { group, dispose() {} };

  const key = images[8];
  const source = stock.get(key) ?? nursery(images);
  stock.set(key, source);
  source.users++;
  const trees = source.varieties.map(({ trunk, crown }) => ({
    wood: instances(trunk, source.wood, near.length),
    leaves: instances(crown, source.foliage, near.length),
  }));
  const beds = instances(source.bed, source.iron, near.length, false);
  const plants = instances(source.plants, source.foliage, near.length, false);
  // Only the nine central ground tiles have raised curbs.
  const cx = Math.round(x / 2) * 2,
    cz = Math.round(z / 2) * 2;
  const surface = (u: number, v: number) =>
    city.pavement && Math.max(Math.abs(u - cx), Math.abs(v - cz)) < tileSize * 1.5
      ? city.pavement(u, v)
      : city.ground(u, v);
  const shade = new T.PlaneGeometry(1, 1, 6, 6).rotateX(-Math.PI / 2);
  const tint = new T.Color();
  const shadows = new Model();
  for (const { f, d } of near) {
    const y = f.level ?? surface(f.x, f.z);
    // Match the street generator's variety, yaw and season at each address.
    const rng = seeded('Boston ' + f.x.toFixed(1) + ',' + f.z.toFixed(1));
    const tree = trees[Math.floor(rng() * trees.length)];
    const yaw = rng() * Math.PI * 2;
    const spread = Math.min(0.75 + 0.6 * rng(), d * 0.145, city.blocked(f.x, f.z, 2.6) ? 0.82 : 1.35);
    const height = 0.91 + 0.47 * rng();
    const autumn = rng();
    const brightness = 0.86 + 0.34 * rng();
    if (autumn > 0.925) tint.setRGB(3.1, 0.41, 0.18);
    else if (autumn > 0.75) tint.setRGB(2.65, 1.21, 0.31);
    else if (autumn < 0.22) tint.setRGB(0.4 + autumn, 0.9, 1.12);
    else tint.setRGB(0.64 + 0.55 * rng(), 1.1 + 0.42 * rng(), 0.86 + 0.39 * rng());
    tree.wood.at(f.x, y - 0.09, f.z, yaw, spread, height, spread);
    tree.leaves.at(f.x, y - 0.09, f.z, yaw, spread, height, spread, tint.multiplyScalar(brightness));
    if (f.street && d < limit.beds && city.clearOfRoad(f.x, f.z, 1.08)) {
      beds.at(f.x, y, f.z, f.yaw);
      plants.at(f.x, y, f.z, f.yaw);
    }
    // Soft ambient occlusion follows the slope and curb. Direct sunlight
    // separately casts the cutout shadows of individual leaf sprays.
    const g = shade
      .clone()
      .scale(6.4 * spread, 1, 6.4 * spread)
      .translate(f.x, 0, f.z);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, surface(p.getX(i), p.getZ(i)) + 0.018);
    shadows.add(g);
  }
  shade.dispose();
  const groundShade = shadows.finish();
  const color = new T.Float32BufferAttribute(new Float32Array(groundShade.attributes.position.count * 4), 4);
  const uv = groundShade.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const r = Math.hypot(uv.getX(i) - 0.5, uv.getY(i) - 0.5);
    const alpha = 0.24 * (1 - T.MathUtils.smoothstep(r, 0, 0.5)) + 0.3 * Math.exp(-90 * r * r);
    color.setXYZW(i, 0.008, 0.014, 0.022, alpha);
  }
  groundShade.setAttribute('color', color);
  const shadow = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const foliage = [...trees.flatMap((t) => [t.wood.mesh, t.leaves.mesh]), beds.mesh, plants.mesh];
  group.add(...foliage.filter((m) => m.count > 0), new T.Mesh(groundShade, shadow));
  let disposed = false;
  return {
    group,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const m of foliage) m.dispose();
      groundShade.dispose();
      shadow.dispose();
      group.clear();
      if (--source.users === 0) {
        stock.delete(key);
        source.dispose();
      }
    },
  };
}
