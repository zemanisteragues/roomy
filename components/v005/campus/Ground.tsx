'use client';

import { memo, useEffect, useMemo } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { harbor } from './ground/harbor';
import { surfaces } from './ground/surfaces';
import { planting } from './ground/planting';

const set = (id: string, channels: string[]) =>
  channels.map((key) => '/v003/streets/' + id + '_' + key + '_1k.jpg');
const scans = [
  ...set('asphalt_02', ['diff', 'nor_gl', 'arm']),
  ...set('concrete_pavement', ['diff', 'nor_gl', 'arm']),
  ...set('trident_maple_bark', ['diff', 'nor_gl']),
  ...set('island_tree_01_leaves', ['diff', 'alpha']),
];

function create(images: T.Texture[], sky: T.Texture) {
  for (const [k, texture] of images.slice(0, 8).entries()) {
    const color = k === 0 || k === 3 || k === 6;
    if (color) texture.colorSpace = T.SRGBColorSpace;
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = color ? 8 : 4;
    texture.needsUpdate = true;
  }
  const group = new T.Group();
  const waterfront = harbor(sky);
  const trees = planting(images);
  group.add(...surfaces(images), ...trees.meshes, ...waterfront.meshes);
  return {
    group,
    trees,
    waterfront,
    dispose() {
      const materials = new Set<T.Material>();
      for (const obj of group.children) {
        if (obj instanceof T.InstancedMesh) obj.dispose();
        if (obj instanceof T.Mesh) {
          obj.geometry.dispose();
          materials.add(obj.material);
        }
      }
      for (const m of materials) m.dispose();
      for (const t of trees.textures) t.dispose();
    },
  };
}
function Ground() {
  const images = useLoader(T.TextureLoader, scans);
  const sky = useLoader(HDRLoader, '/v003/sky.hdr');
  const scene = useMemo(() => create(images, sky), [images, sky]);
  useEffect(() => scene.dispose, [scene]);
  useFrame(({ camera, clock }) => {
    scene.trees.update(camera.position);
    scene.waterfront.update(clock.elapsedTime);
  });
  return <primitive object={scene.group} dispose={null} />;
}
export default memo(Ground);
