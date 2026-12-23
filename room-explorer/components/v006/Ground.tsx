'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as T from 'three';
import type { City } from '../../lib/v006/city';
import { streetMaps } from './ground/paint';
import { relief } from './ground/relief';
import { garden, ocean } from './ground/garden';
import { gardenLight } from './ground/foliage';

function create(city: City, images: T.Texture[], sky: T.Texture) {
  for (const [i, t] of images.slice(0, 8).entries()) {
    const color = i % 3 === 0;
    if (color) t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = color ? 8 : 4;
    t.needsUpdate = true;
  }
  const terrain = relief(city, images);
  const planting = garden(city, images);
  const harbor = ocean(city, sky);
  const root = new T.Group();
  root.add(terrain.root, ...planting.meshes, ...harbor.meshes);
  function dispose() {
    terrain.dispose();
    const materials = new Set<T.Material>();
    for (const m of [...planting.meshes, ...harbor.meshes]) {
      if (m instanceof T.InstancedMesh) m.dispose();
      m.geometry.dispose();
      if (!Array.isArray(m.material)) materials.add(m.material);
    }
    for (const mat of materials) mat.dispose();
    planting.canopy.dispose();
    planting.sheet.dispose();
    planting.signs.dispose();
  }
  return { root, terrain, planting, harbor, dispose };
}

function Ground({ city }: { city: City }) {
  const images = useLoader(T.TextureLoader, streetMaps);
  const sky = useLoader(HDRLoader, '/v003/sky.hdr');
  const ground = useMemo(() => create(city, images, sky), [city, images, sky]);
  const sun = useRef<T.Object3D | undefined>(undefined);
  useEffect(() => ground.dispose, [ground]);
  useFrame(({ camera, clock, scene }) => {
    for (let obj: T.Object3D | null = ground.root; obj; obj = obj.parent) if (!obj.visible) return;
    if (city.v007 && gardenLight.detailed.value) {
      if (!sun.current?.parent) sun.current = scene.getObjectByProperty('isSunLight', true);
      if (sun.current) gardenLight.sunlight.value.copy(sun.current.position).normalize();
    }
    ground.terrain.update(camera.position);
    ground.planting.update(camera.position);
    ground.harbor.update(clock.elapsedTime);
  });
  return <primitive object={ground.root} dispose={null} />;
}
export default memo(Ground);
