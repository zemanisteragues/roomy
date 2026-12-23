import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { curbs } from '../../v007/RoadCurbs';
import { terrainStream, tileKey as cacheId } from '../../../lib/v008/streaming';
import { preferences } from '../../../lib/v007/preferences';
import { lawn, turfMask } from './lawn';
import type { City } from '../../../lib/v006/city';
import { paint, surface, tileSize, meadowNoise } from './paint';
import type { Fixture } from './fixtures';

const radius = 4,
  step = 2,
  cells = tileSize / step,
  halo = cells + 3;

// Use exactly the same diagonal as city.ground, so axle contact remains
// exact at any position even on steep slopes. Cross-tile central differences
// make the normals identical on either side of every edge.
export function patch(city: Pick<City, 'ground'>, x: number, z: number, heights?: Float64Array) {
  const row = cells + 1,
    count = row * row;
  const position = new Float32Array(count * 3),
    normal = new Float32Array(count * 3),
    uv = new Float32Array(count * 2),
    index = new Uint16Array(cells * cells * 6);
  // Share height reads between adjacent normals. One extra vertex around
  // each edge keeps the exact stencil, even on the seams of streamed tiles.
  if (heights) {
    for (let j = 0; j < halo; j++)
      for (let i = 0; i < halo; i++)
        heights[i + j * halo] = city.ground(x + (i - 1) * step, z + (j - 1) * step);
  }
  let cursor = 0;
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++) {
      const k = i + row * j,
        u = x + i * step,
        v = z + j * step;
      const cell = i + 1 + (j + 1) * halo,
        a = heights
          ? heights[cell - 1] - heights[cell + 1]
          : city.ground(u - step, v) - city.ground(u + step, v),
        b = heights
          ? heights[cell - halo] - heights[cell + halo]
          : city.ground(u, v - step) - city.ground(u, v + step),
        n = 1 / Math.sqrt(a * a + b * b + 4 * step * step);
      position[3 * k] = u;
      position[3 * k + 1] = heights ? heights[cell] : city.ground(u, v);
      position[3 * k + 2] = v;
      normal[3 * k] = a * n;
      normal[3 * k + 1] = 2 * step * n;
      normal[3 * k + 2] = b * n;
      uv[k * 2] = i / cells;
      uv[k * 2 + 1] = j / cells;
      if (i === cells || j === cells) continue;
      index[cursor++] = k;
      index[cursor++] = k + row;
      index[cursor++] = k + 1;
      index[cursor++] = k + 1;
      index[cursor++] = k + row;
      index[cursor++] = k + row + 1;
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(position, 3));
  g.setAttribute('normal', new T.BufferAttribute(normal, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setIndex(new T.BufferAttribute(index, 1));
  return g;
}

// Beyond the visible pavement, draw a much lighter ring of distant relief.
// Where a 16 m triangle meets the 2 m grid, split that edge into a triangle
// fan instead of allowing a slit of sky to show through below the horizon.
function distant(city: City, left: number, top: number) {
  const stride = 16,
    size = ((radius * 2 + 1) * tileSize) / stride,
    border = 66,
    n = size + 2 * border + 1;
  const positions: number[] = [],
    indices: number[] = [];
  const add = (x: number, z: number) => {
    positions.push(x, city.ground(x, z), z);
    return positions.length / 3 - 1;
  };
  for (let z = -border; z <= size + border; z++)
    for (let x = -border; x <= size + border; x++) add(left + x * stride, top + z * stride);
  function fan(origin: number, a: number, b: number) {
    const x = positions[a * 3],
      z = positions[a * 3 + 2];
    let p = a;
    for (let offset = step; offset < stride; offset += step) {
      const q = add(
        x + ((positions[b * 3] - x) * offset) / stride,
        z + ((positions[b * 3 + 2] - z) * offset) / stride,
      );
      indices.push(origin, p, q);
      p = q;
    }
    indices.push(origin, p, b);
  }
  for (let z = -border; z < size + border; z++)
    for (let x = -border; x < size + border; x++) {
      const i = (z + border) * n + x + border;
      const row = x >= 0 && x < size,
        col = z >= 0 && z < size;
      if (row && col) continue;
      if (row && z === size) fan(i + n, i + 1, i);
      else if (col && x === size) fan(i + 1, i, i + n);
      else indices.push(i, i + n, i + 1);
      if (row && z === -1) fan(i + 1, i + n, i + n + 1);
      else if (col && x === -1) fan(i + n, i + n + 1, i + 1);
      else indices.push(i + 1, i + n, i + n + 1);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function relief(city: City, images: T.Texture[]) {
  const root = new T.Group();
  const turf = meadowNoise();
  const far = new T.Mesh(new T.BufferGeometry(), new T.MeshLambertMaterial({ color: 0x5f663c }));
  root.add(far);
  const fixtures = new Map<number, Fixture[]>();
  for (const f of city.trees) {
    // Include contact occlusion on both sides of a tile seam.
    for (let i = Math.floor((f.x - 5) / tileSize); i <= Math.floor((f.x + 5) / tileSize); i++)
      for (let k = Math.floor((f.z - 5) / tileSize); k <= Math.floor((f.z + 5) / tileSize); k++) {
        const id = cacheId(i, k);
        if (!fixtures.has(id)) fixtures.set(id, []);
        fixtures.get(id)!.push(f);
      }
  }
  const heights = city.v008 ? new Float64Array(halo * halo) : undefined;
  function build(i: number, j: number, ppm = 2) {
    const u = i * tileSize,
      v = j * tileSize;
    const mask = paint(city, fixtures.get(cacheId(i, j)) ?? [], u, v, ppm);
    const base = patch(city, u, v, heights);
    const curb = city.v007 ? curbs(city, u, v, tileSize) : null;
    const geometry = curb ? mergeGeometries([base, curb]) : base;
    const mesh = new T.Mesh(geometry, surface(images, mask, turf, city.v007, city.v008));
    mesh.receiveShadow = true;
    return { mesh, ppm };
  }
  type Tile = ReturnType<typeof build>;
  const tiles = new Map<number, Tile>();
  const stream = city.v008 ? terrainStream(tileSize, radius, build, release) : undefined;
  let grass: ReturnType<typeof lawn> | undefined;
  function release(t: Tile) {
    t.mesh.geometry.dispose();
    t.mesh.material.map?.dispose();
    t.mesh.material.dispose();
  }
  function drop(id: number) {
    const t = tiles.get(id)!;
    release(t);
    root.remove(t.mesh);
    tiles.delete(id);
  }
  // At 24 pixels per metre a 13 cm stripe still spans three texels.
  // Cap each high resolution canvas at 1632px to bound texture uploads.
  const near = window.matchMedia('(pointer: coarse)').matches ? 18 : 24;
  const pending: { id: number; ppm: number; d: number }[] = [];
  function refine() {
    const next = pending.pop();
    if (!next) return;
    const t = tiles.get(next.id)!;
    const pos = t.mesh.geometry.attributes.position;
    const mask = paint(city, fixtures.get(next.id) ?? [], pos.getX(0), pos.getZ(0), next.ppm);
    t.mesh.material.map!.dispose();
    t.mesh.material.map = mask;
    t.ppm = next.ppm;
  }
  let cx = Infinity,
    cz = Infinity,
    px = Infinity,
    pz = Infinity;
  function update(position: T.Vector3) {
    updateTiles(position);
    if (!city.v007) return;
    if (preferences.quality !== 'High') {
      if (grass) grass.mesh.visible = false;
      return;
    }
    if (!grass) {
      const sample = turfMask();
      grass = lawn(city.ground, (u, v) => {
        const mask = tiles.get(cacheId(u, v))?.mesh.material.map;
        return mask ? sample(mask) : undefined;
      });
      root.add(grass.mesh);
    }
    grass.mesh.visible = true;
    grass.update(position);
  }
  function updateTiles({ x, z }: T.Vector3) {
    const built = stream?.advance(x, z, pending.length > 0);
    const a = stream?.x ?? Math.floor(x / tileSize),
      b = stream?.z ?? Math.floor(z / tileSize);
    // Finish an incoming strip even if the camera stopped just past a seam.
    if ((!stream || (cx === a && cz === b)) && (x - px) ** 2 + (z - pz) ** 2 < 16) {
      if (!built) refine();
      return;
    }
    pending.length = 0;
    px = x;
    pz = z;
    if (cx !== a || cz !== b) {
      if (!Number.isFinite(cx)) {
        far.geometry.dispose();
        far.geometry = distant(city, (a - radius) * tileSize, (b - radius) * tileSize);
        (far.geometry.attributes.position as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
      } else {
        // The outer ring has fixed topology. Keep its seam fans and GPU
        // buffers and resample only the height field as the 9x9 grid moves.
        const p = far.geometry.attributes.position;
        for (let n = 0; n < p.count; n++) {
          const wx = p.getX(n) + (a - cx) * tileSize,
            wz = p.getZ(n) + (b - cz) * tileSize;
          p.setXYZ(n, wx, city.ground(wx, wz), wz);
        }
        p.needsUpdate = true;
        far.geometry.computeVertexNormals();
        far.geometry.boundingSphere = null;
      }
      cx = a;
      cz = b;
    }
    const old = new Set(tiles.keys());
    for (let i = a - radius; i <= a + radius; i++)
      for (let j = b - radius; j <= b + radius; j++) {
        const id = cacheId(i, j),
          t = tiles.get(id);
        old.delete(id);
        const u = i * tileSize,
          v = j * tileSize;
        const dx = Math.max(0, u - x, x - u - tileSize),
          dz = Math.max(0, v - z, z - v - tileSize);
        const d = dx * dx + dz * dz;
        // A little hysteresis avoids texture churn when crossing corners.
        const ppm =
          d < (t?.ppm === near ? 29 : 20) ** 2 ? near : d < ((t?.ppm || 0) >= 8 ? 100 : 86) ** 2 ? 8 : 2;
        if (t) {
          // Keep the existing mask visible until the replacement is ready.
          // At most one detail change is uploaded per frame while moving.
          if (t.ppm !== ppm) pending.push({ id, ppm, d });
          continue;
        }
        const tile = stream?.take(i, j) ?? build(i, j, ppm);
        root.add(tile.mesh);
        tiles.set(id, tile);
      }
    for (const id of old) drop(id);
    pending.sort((a, b) => b.d - a.d);
    if (!built) refine();
  }
  function dispose() {
    if (grass) {
      root.remove(grass.mesh);
      grass.dispose();
      grass = undefined;
    }
    stream?.dispose();
    far.geometry.dispose();
    far.material.dispose();
    turf.dispose();
    for (const id of tiles.keys()) drop(id);
    pending.length = 0;
    px = pz = cx = cz = Infinity;
  }
  return { root, update, dispose };
}
