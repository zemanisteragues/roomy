'use client';

import { memo, useMemo, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import { district, type District } from '../../lib/v003/district';
import { furniture, furnishings } from './streets/furniture';
import { visibleStreets } from './streets/geometry';
import { streetscape } from './streets/ground';
import { leaves, growTrees, plant } from './streets/trees';

const set = (id: string, channels: string[]) =>
  channels.map((key) => '/v003/streets/' + id + '_' + key + '_1k.jpg');
const scans = [
  ...set('asphalt_02', ['diff', 'nor_gl', 'arm']),
  ...set('concrete_pavement', ['diff', 'nor_gl', 'arm']),
  ...set('trident_maple_bark', ['diff', 'nor_gl']),
  ...set('island_tree_01_leaves', ['diff', 'alpha']),
];

function library(images: T.Texture[]) {
  const [tar, tarNormal, tarARM, slab, slabNormal, slabARM, bark, barkNormal, leavesColor, leavesMask] =
    images;
  for (const map of [tar, slab, bark]) map.colorSpace = T.SRGBColorSpace;
  for (const map of images.slice(0, 8)) {
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = map.colorSpace === T.SRGBColorSpace ? 8 : 4;
    map.needsUpdate = true;
  }
  const { canopy, sheet } = leaves(leavesColor, leavesMask);
  const asphalt = new T.MeshStandardMaterial({
    map: tar,
    normalMap: tarNormal,
    normalScale: new T.Vector2(0.71, 0.71),
    roughnessMap: tarARM,
    roughness: 0.86,
    aoMap: tarARM,
    vertexColors: true,
  });
  const stone = new T.MeshStandardMaterial({
    map: slab,
    normalMap: slabNormal,
    normalScale: new T.Vector2(0.77, 0.77),
    roughnessMap: slabARM,
    aoMap: slabARM,
    vertexColors: true,
  });
  const wood = new T.MeshStandardMaterial({ map: bark, normalMap: barkNormal, vertexColors: true });
  const paint = new T.MeshStandardMaterial({
    map: tar,
    vertexColors: true,
    color: new T.Color().setRGB(5.5, 5.5, 5.2),
    roughness: 0.75,
    normalMap: tarNormal,
    normalScale: new T.Vector2(0.48, 0.48),
    alphaMap: tar,
    alphaTest: 0.046,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const fallen = new T.MeshLambertMaterial({ map: sheet, alphaTest: 0.42, vertexColors: true });
  const foliage = new T.MeshLambertMaterial({
    map: canopy,
    vertexColors: true,
    alphaTest: 0.36,
    side: T.DoubleSide,
    emissive: 0x181d08,
  });
  const models = growTrees();
  const objects = furnishings();
  return {
    wood,
    paint,
    asphalt,
    stone,
    foliage,
    models,
    fallen,
    objects,
    dispose() {
      canopy.dispose();
      sheet.dispose();
      fallen.dispose();
      for (const m of [asphalt, stone, paint, wood, foliage, ...Object.values(objects.materials)])
        m.dispose();
      for (const g of Object.values(objects.geometry)) g.dispose();
      for (const m of objects.maps) m.dispose();
      for (const { bark, crown, litter } of models) {
        bark.dispose();
        crown.dispose();
        litter.dispose();
      }
      // useLoader owns the shared source textures across remounts.
    },
  };
}

function populate(ix: number, iz: number, lib: ReturnType<typeof library>, grid: District) {
  const group = new T.Group();
  group.name = 'Street surfaces and planting';
  const { wood, paint, asphalt, stone, foliage, models, objects } = lib;
  const ground = streetscape(ix, iz, asphalt, stone, paint, grid);
  const { meshes, faces } = furniture(ix, iz, objects, grid);
  const { trees } = grid.fixturesNear(ix, iz);
  const forest = plant(trees, models, wood, foliage, lib.fallen);
  group.add(...ground, ...meshes, faces, ...forest);
  return {
    group,
    update: visibleStreets([...forest, ...meshes]),
    dispose() {
      for (const o of [...forest, ...meshes]) o.dispose();
      for (const m of ground) m.geometry.dispose();
      faces.geometry.dispose();
      faces.material.map?.dispose();
      faces.material.dispose();
    },
  };
}

function Streets({ ix, iz, grid = district }: { ix: number; iz: number; grid?: District }) {
  const images = useLoader(T.TextureLoader, scans);
  const shared = useMemo(() => library(images), [images]);
  const tile = useMemo(() => populate(ix, iz, shared, grid), [ix, iz, shared, grid]);
  useFrame(({ camera }) => tile.update(camera.position));
  useEffect(() => shared.dispose, [shared]);
  useEffect(() => tile.dispose, [tile]);
  return <primitive object={tile.group} dispose={null} />;
}
export default memo(Streets);
