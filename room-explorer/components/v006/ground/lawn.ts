import * as T from 'three';
import type { Height } from '../../../lib/v006/terrain';
import { seeded } from '../../v001/furniture/materials';
import { canvas } from '../../v003/streets/geometry';
import { weathering } from './foliage';
import { tileSize } from './paint';

// Reuse the actual terrain masks. One byte per half-metre square distinguishes
// lawn from paths, streets and tree grates. Only the closest four tiles can
// be queried and a new texture takes the place of the old key automatically.
export function turfMask() {
  const side = tileSize * 2;
  const ctx = canvas(side, side, true);
  const byMap = new WeakMap<T.Texture, Uint8Array>();
  return (map: T.Texture) => {
    const existing = byMap.get(map);
    if (existing) return existing;
    const source = map.image as HTMLCanvasElement;
    const margin = map.offset.x * source.width;
    const width = source.width * map.repeat.x;
    ctx.clearRect(0, 0, side, side);
    ctx.drawImage(source, margin, margin, width, width, 0, 0, side, side);
    const data = ctx.getImageData(0, 0, side, side).data;
    const occupancy = new Uint8Array(side * side);
    for (let i = 0; i < occupancy.length; i++) {
      const k = 4 * i;
      occupancy[i] = data[k] + data[k + 1] + data[k + 2] < 6 ? data[k + 3] : 0;
    }
    byMap.set(map, occupancy);
    return occupancy;
  };
}

function blades() {
  const random = seeded('HarborWalk fescue');
  const points = [],
    colors = [],
    normals = [];
  for (let i = 0; i < 24; i++) {
    const x = random() * 0.49 - 0.245,
      z = random() * 0.49 - 0.245;
    const a = random() * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a);
    const height = 0.045 + random() ** 2 * 0.102,
      w = 0.007 + 0.011 * random();
    points.push(
      x - w * c,
      -0.033,
      z - w * s,
      x + w * c,
      -0.033,
      z + w * s,
      x + s * height * 0.45,
      height,
      z - c * height * 0.45,
    );
    const dry = random() ** 3;
    colors.push(
      0.024,
      0.044,
      0.012,
      0.035,
      0.063,
      0.017,
      0.112 + 0.19 * dry,
      0.242 + 0.046 * dry,
      0.045 + 0.021 * dry,
    );
    for (let n = 0; n < 3; n++) normals.push(0.55 * s, 0.835, -0.55 * c);
  }
  const mesh = new T.BufferGeometry();
  for (const [name, data] of [
    ['position', points],
    ['normal', normals],
    ['color', colors],
  ] as const)
    mesh.setAttribute(name, new T.Float32BufferAttribute(data, 3));
  return mesh;
}

// Hold a fixed grid around the camera. Cell hash, orientation and colour
// are functions of world position, so patches don't slide or change shape
// on a U-turn. The outer blades shrink before their cells leave the grid.
export function lawn(ground: Height, cover: (x: number, z: number) => Uint8Array | undefined) {
  const material = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, weathering);
    s.vertexShader =
      'uniform float breezeTime, snowPack, shower;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
       #include <begin_vertex>
       vec2 base=instanceMatrix[3].xz;
       float fade=(1.-smoothstep(7.,15.,length(base-cameraPosition.xz)))*(1.-snowPack*.92);
       float tip=max(0.,position.y);
       float gust=sin(dot(base,vec2(.82,.56))-breezeTime*2.52);
       transformed.xz+=tip*vec2(.22,.13)*gust*(1.+shower);
       transformed.y-=tip*(1.-fade)+.038*(1.-fade);
      `,
      );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal*=faceDirection;',
    );
  };
  const mesh = new T.InstancedMesh(blades(), material, 4096);
  mesh.name = 'Windblown grass';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const color = new T.Color(),
    matrix = new T.Matrix4();
  let lastX = Infinity,
    lastZ = Infinity;
  function update({ x, z }: T.Vector3) {
    if ((lastX - x) ** 2 + (lastZ - z) ** 2 < 4) return;
    lastX = x;
    lastZ = z;
    mesh.count = 0;
    for (let u = Math.floor((x - 17) / tileSize); u <= Math.floor((x + 17) / tileSize); u++)
      for (let v = Math.floor((z - 17) / tileSize); v <= Math.floor((z + 17) / tileSize); v++) {
        const field = cover(u, v);
        if (!field) continue;
        const sx = u * tileSize,
          sz = v * tileSize;
        const x0 = Math.max(0, Math.floor(2 * (x - sx - 17))),
          x1 = Math.min(2 * tileSize, Math.ceil(2 * (x - sx + 17)));
        const z0 = Math.max(0, Math.floor(2 * (z - sz - 17))),
          z1 = Math.min(2 * tileSize, Math.ceil(2 * (z - sz + 17)));
        for (let j = z0; j < z1; j++)
          for (let i = x0; i < x1; i++) {
            const cover = field[j * tileSize * 2 + i];
            if (!cover) continue;
            const a = sx + (i + 0.5) * 0.5,
              b = sz + (j + 0.5) * 0.5;
            if ((a - x) ** 2 + (b - z) ** 2 > 17 ** 2) continue;
            const y = ground(a, b);
            if (y < 0.6) continue;
            let hash = Math.imul(a * 4, 73856093) ^ Math.imul(b * 4, 19349663);
            hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
            const h = 0.46 + 0.61 * ((hash >>> 16) / 65536),
              sun = 0.75 + (0.44 * ((hash >>> 8) & 255)) / 255;
            matrix.makeRotationY((hash & 255) * 0.02454);
            matrix.elements[5] = h;
            // Shear the roots onto the same sloping triangle as the player.
            const dx = (ground(a + 0.25, b) - ground(a - 0.25, b)) * 2,
              dz = (ground(a, b + 0.25) - ground(a, b - 0.25)) * 2;
            if (Math.abs(dx) + Math.abs(dz) > 0.52) continue;
            const m = matrix.elements;
            m[1] = dx * m[0] + dz * m[2];
            m[9] = dx * m[8] + dz * m[10];
            mesh.setMatrixAt(mesh.count, matrix.setPosition(a, y, b));
            mesh.setColorAt(mesh.count++, color.setScalar((sun * cover) / 255));
          }
      }
    if (mesh.count) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.clearUpdateRanges();
      mesh.instanceColor!.addUpdateRange(0, mesh.count * 3);
      mesh.instanceColor!.needsUpdate = true;
    }
  }
  function dispose() {
    material.dispose();
    mesh.geometry.dispose();
    mesh.dispose();
  }
  return { mesh, update, dispose };
}
