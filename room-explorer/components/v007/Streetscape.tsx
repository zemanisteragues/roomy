'use client';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as T from 'three';
import type { City } from '../../lib/v006/city';
import type { Journey } from '../../lib/v005/journey';
import { glazingFor } from '../v005/buildings/footprints';
import { Parts } from '../v003/vehicles/panels';
import { polygonHit } from '../../lib/v005/site';
import { preferences } from '../../lib/v007/preferences';
import { span, tiles } from '../../lib/v007/tiles';
import revision from '../../public/v007/revision.json';

const steel = 0x232e35;
export function streetscape(city: City, layer = tiles(revision)) {
  const group = new T.Group();
  group.name = 'Neighborhood details';
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.31,
    roughness: 0.62,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const matrix = new T.Matrix4(),
    rotation = new T.Euler(),
    stretch = new T.Vector3();
  const batches: T.InstancedMesh[] = [];
  const casters: T.InstancedMesh[] = [];
  function batch(parts: Parts, count: number, aboveGround = true) {
    const mesh = new T.InstancedMesh(parts.merge(), material, count);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    batches.push(mesh);
    if (aboveGround) casters.push(mesh);
    return (x: number, y: number, z: number, a: number, scale = 1, slope = 0) => {
      if (mesh.count >= count) return;
      matrix.makeRotationFromEuler(rotation.set(0, a, slope, 'YXZ'));
      matrix.scale(stretch.set(scale, 1, 1));
      mesh.setMatrixAt(mesh.count++, matrix.setPosition(x, y, z));
    };
  }
  const fire = new Parts();
  fire.box(steel, [0, 0, 0.5], [2.65, 0.095, 1.03]);
  fire.box(steel, [0, 0.98, 1], [2.65, 0.05, 0.04]);
  for (let n = -7; n <= 7; n++) fire.box(steel, [n * 0.18, 0.5, 1], [0.028, 0.98, 0.028]);
  for (const side of [-1, 1]) {
    fire.box(steel, [side * 1.3, 0.98, 0.53], [0.042, 0.042, 1]);
    fire.box(steel, [side * 1.3, 0.5, 0.53], [0.042, 0.98, 0.042]);
    fire.box(steel, [side * 0.49, -0.26, 0.48], [0.045, 1.08, 0.046], [1.09, 0, 0]);
  }
  const balcony = batch(fire, 240);
  const stair = new Parts();
  for (const i of [-1, 1]) stair.box(steel, [0.2, 1.65, 0.52 + i * 0.31], [0.09, 3.63, 0.066], [0, 0, 0.415]);
  for (let i = 0; i < 13; i++) stair.box(steel, [0.93 - i * 0.122, i * 0.265, 0.52], [0.24, 0.055, 0.64]);
  const stairs = batch(stair, 140);
  const roof = new Parts();
  roof.box(0x848887, [0, 0.52, 0], [2.24, 1.2, 1.65]);
  for (let i = -3; i <= 3; i++) roof.box(0x40494c, [0, 0.55 + i * 0.107, 0.84], [2.08, 0.036, 0.05]);
  roof.rod(steel, [0, 1.1, 0], [0, 1.23, 0], 0.67, 0.67, 14);
  const ac = batch(roof, 148);
  const stripe = [0x206960, 0x8b3c30, 0x233344, 0x997340].map((color) => {
    const cover = new Parts();
    cover.box(color, [0, 0, 0.63], [3.33, 0.072, 1.32], [0.23, 0, 0]);
    cover.box(color, [0, -0.24, 1.27], [3.33, 0.19, 0.065]);
    for (const side of [-1, 1]) cover.box(steel, [side * 1.6, -0.24, 0.62], [0.036, 0.038, 1.29]);
    return batch(cover, 64);
  });
  // Pair the valance piping and folding arms in a single close-range draw.
  const brackets = new Parts();
  brackets.box(0xe3d6b8, [0, -0.3, 1.308], [3.3, 0.035, 0.017]);
  for (const side of [-1, 1]) {
    const x = side * 1.51;
    brackets.box(steel, [x, -0.35, 0.06], [0.088, 0.8, 0.09]);
    brackets.rod(steel, [x, -0.65, 0.09], [x, -0.212, 1.23], 0.025);
    brackets.rod(0xad8647, [x, -0.65, 0.09], [x, -0.65, 0.142], 0.048);
  }
  const hardware = batch(brackets, 64);
  const grate = new Parts();
  grate.box(0x504a43, [0, 0, 0], [0.78, 0.014, 0.35]);
  for (let i = -5; i <= 5; i++) grate.box(0x1b2024, [i * 0.064, 0.01, 0], [0.035, 0.013, 0.28]);
  const drain = batch(grate, 180, false);
  const manhole = new Parts();
  manhole.rod(0x252729, [0, -0.04, 0], [0, 0, 0], 0.38, 0.38, 24);
  manhole.rod(0x474643, [0, 0, 0], [0, 0.008, 0], 0.32, 0.32, 24);
  for (let i = -4; i <= 4; i++)
    manhole.box(0x202729, [i * 0.06, 0.012, 0], [0.02, 0.006, 0.53 - i * i * 0.011]);
  const cover = batch(manhole, 100, false);
  let lastX = Infinity,
    lastZ = Infinity,
    lastQuality = '';
  function refresh(j: Journey, q = preferences.quality) {
    if (j.inside || j.visit) return;
    const [x, z] = j.pos;
    group.visible = q !== 'Low';
    if (!group.visible) {
      if (lastQuality !== q) layer.dispose();
      lastQuality = q;
      return;
    }
    layer.scan(x, z);
    if (!layer.changed() && Math.hypot(x - lastX, z - lastZ) < 14 && lastQuality === q) return;
    lastX = x;
    lastZ = z;
    lastQuality = q;
    for (const mesh of batches) mesh.count = 0;
    const high = q === 'High';
    for (const mesh of casters) mesh.castShadow = high;
    const radius = high ? 174 : 122;
    // A 3 × 3 neighborhood guarantees a radius of one cell, even just
    // before crossing a tile boundary. Keep distant roofs in that range.
    const roofRadius = Math.min(span, radius * 1.28);
    for (const items of layer.cells.values())
      for (const d of items) {
        const kind = d[0];
        if (kind === 'drain' || kind === 'cover') {
          const [, u, v, a] = d;
          if (Math.hypot(x - u, z - v) > radius || city.decks?.project(u, v)) continue;
          const off = kind === 'cover' ? 1.5 : (city.nearestStreet([u, v]).road?.width ?? 8) * 0.5 - 0.4;
          const xx = u + Math.sin(a) * off,
            zz = v + Math.cos(a) * off;
          const h = city.ground(xx, zz);
          const slope =
            city.ground(xx + Math.cos(a) * 0.5, zz - Math.sin(a) * 0.5) -
            city.ground(xx - Math.cos(a) * 0.5, zz + Math.sin(a) * 0.5);
          (kind === 'drain' ? drain : cover)(xx, h + 0.023, zz, a, 1, slope);
        } else if (kind === 'roof') {
          const [, u, v, h, id] = d;
          if (Math.hypot(x - u, z - v) > roofRadius) continue;
          const f = city.fronts.get(id);
          if (f && polygonHit(f.building.path, u, v, 0)) ac(u, city.ground(u, v) + h - 0.05, v, f.yaw);
        } else {
          const f = city.fronts.get(d[1] as string);
          if (!f || Math.hypot(x - f.door[0], z - f.door[1]) > radius) continue;
          if (glazingFor(f.building, city.region(f.building.path[0]))) continue;
          const [u, v] = f.door,
            a = f.yaw,
            base = city.ground(u, v);
          if (kind === 'canopy') {
            if (j.homes.some((h) => h.buildingId === f.building.id)) continue;
            stripe[d[2]](u, base + 3.34, v, a);
            if (high && Math.hypot(x - u, z - v) < 65) hardware(u, base + 3.34, v, a);
          } else {
            const n = Math.min(d[2], Math.floor((f.building.height - 2) / 3.3));
            for (let i = 0; i < n; i++) {
              const y = base + 3.6 + i * 3.3;
              balcony(u, y, v, a);
              if (i + 1 < n && kind === 'fire') stairs(u, y, v, a);
            }
          }
        }
      }
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = mesh.count > 0;
    }
  }
  return {
    group,
    refresh,
    dispose: () => {
      layer.dispose();
      material.dispose();
      batches.forEach((m) => {
        m.geometry.dispose();
        m.dispose();
      });
    },
  };
}
export default function Streetscape({ city, j }: { city: City; j: Journey }) {
  const view = useMemo(() => streetscape(city), [city]);
  useFrame(() => view.refresh(j));
  useEffect(() => view.dispose, [view]);
  return <primitive object={view.group} />;
}
