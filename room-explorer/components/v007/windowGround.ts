import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { City } from '../../lib/v006/city';
import type { Quality } from '../../lib/v007/preferences';
import { canvas } from '../v003/streets/geometry';
import { ocean } from '../v006/ground/garden';
import { meadowNoise, paint, surface, tileSize } from '../v006/ground/paint';
import { patch } from '../v006/ground/relief';
import { curbs } from './RoadCurbs';

export type WindowGroundAssets = { images: T.Texture[]; sky: T.Texture };
const edge = tileSize * 1.5;
const reach = 512;
const pixelsPerMetre = { Low: [8, 4], Medium: [12, 6], High: [18, 8] };

// Match the inner 2 m grid at every shared edge. Outside it the sample
// spacing grows to 8 m, where individual curbs and lane paint fade away.
function distantGround(city: City, x: number, z: number) {
  const axis: number[] = [];
  const step = 2;
  for (let d = -reach; d <= reach; d += d >= -edge && d < edge ? step : 8) axis.push(d);
  const row = axis.length,
    cells = (row - 1) ** 2 - ((2 * edge) / step) ** 2;
  const positions = new Float32Array(row * row * 3),
    uv = new Float32Array(row * row * 2),
    indices = new Uint16Array(cells * 6);
  let cursor = 0;
  for (let j = 0; j < row; j++) {
    const v = axis[j];
    for (let i = 0; i < row; i++) {
      const u = axis[i],
        a = j * row + i;
      positions[3 * a] = x + u;
      positions[3 * a + 1] = city.ground(x + u, z + v);
      positions[3 * a + 2] = z + v;
      uv[2 * a] = (u + reach) / (2 * reach);
      uv[2 * a + 1] = (v + reach) / (2 * reach);
      if (u === reach || v === reach || (u >= -edge && u < edge && v >= -edge && v < edge)) continue;
      indices[cursor++] = a;
      indices[cursor++] = a + row;
      indices[cursor++] = a + 1;
      indices[cursor++] = a + 1;
      indices[cursor++] = a + row;
      indices[cursor++] = a + row + 1;
    }
  }
  const terrain = new T.BufferGeometry();
  terrain.setAttribute('position', new T.BufferAttribute(positions, 3));
  terrain.setAttribute('uv', new T.BufferAttribute(uv, 2));
  terrain.setIndex(new T.BufferAttribute(indices, 1));
  terrain.computeVertexNormals();
  return terrain;
}

// A single low-resolution classification mask is enough to carry continuous
// road and sidewalk alignments out to the fog. Texture detail remains in
// world metres, just as it does on the nine central tiles.
function distantMask(city: City, x: number, z: number) {
  const c = canvas(2 * reach);
  c.fillStyle = '#000';
  c.fillRect(0, 0, 2 * reach, 2 * reach);
  c.translate(reach - x, reach - z);
  c.lineJoin = c.lineCap = 'round';
  const roads = city.nearStreets(x, z, reach);
  for (const sidewalk of [true, false]) {
    c.strokeStyle = sidewalk ? '#00c900' : '#f00000';
    for (const street of roads) {
      const width = city.roadWidth(street.name);
      if (width < 4 && !sidewalk) continue;
      c.lineWidth = width < 4 ? width : width + (sidewalk ? 5.2 : 0);
      c.beginPath();
      for (const [u, v] of street.path) c.lineTo(u, v);
      c.stroke();
    }
  }
  const mask = new T.CanvasTexture(c.canvas);
  mask.flipY = false;
  return mask;
}

export function windowGround(
  city: City,
  x: number,
  z: number,
  quality: Quality,
  assets?: WindowGroundAssets,
) {
  const group = new T.Group();
  group.name = 'Boston streets below the apartment';
  const cx = Math.round(x / 2) * 2,
    cz = Math.round(z / 2) * 2;
  const turf = meadowNoise();
  const resources = new Set<{ dispose(): void }>([turf]);
  const add = (geometry: T.BufferGeometry, mask?: T.Texture) => {
    const material =
      assets && mask
        ? surface(assets.images, mask, turf, true, city.v008)
        : new T.MeshLambertMaterial({ color: 0x626e49 });
    resources.add(geometry);
    resources.add(material);
    if (mask) resources.add(mask);
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  const fixtures = assets
    ? city.trees.filter((f) => Math.abs(f.x - cx) <= edge + 5 && Math.abs(f.z - cz) <= edge + 5)
    : [];
  const density = pixelsPerMetre[quality];
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const u = cx + (i - 0.5) * tileSize,
        v = cz + (j - 0.5) * tileSize;
      const base = patch(city, u, v);
      const curb = assets && city.v007 ? curbs(city, u, v, tileSize) : undefined;
      const geometry = curb ? mergeGeometries([base, curb]) : base;
      const mask = assets && paint(city, fixtures, u, v, density[i || j ? 1 : 0]);
      add(geometry, mask);
    }
  }
  add(distantGround(city, cx, cz), assets && distantMask(city, cx, cz));

  const harbor = assets && ocean(city, assets.sky);
  if (harbor) {
    // Boston terrain falls below sea level at the coast. Retain surveyed
    // heights for the inland basins and the same sky reflections as on foot.
    for (const mesh of harbor.meshes) {
      group.add(mesh);
      resources.add(mesh.geometry);
      if (mesh instanceof T.InstancedMesh) resources.add(mesh);
      if (!Array.isArray(mesh.material)) resources.add(mesh.material);
    }
  }
  return {
    group,
    update: harbor?.update,
    dispose() {
      for (const resource of resources) resource.dispose();
      resources.clear();
      group.clear();
    },
  };
}
