'use client';
import { memo, useEffect, useMemo } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { TextureLoader } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { Building, Entry } from '../../lib/v004/site';
import type { Journey } from '../../lib/v004/journey';
import { makePaint } from '../v003/buildings/materials';
import { release } from '../v003/buildings/block';
import { district } from './buildings/footprints';
import { elevation } from './buildings/elevations';
import { entrances } from './buildings/entrances';

const brick = ['diff', 'nor_gl', 'arm'].map((k) => '/v003/buildings/brick_wall_006_' + k + '_1k.jpg');
const shops = ['comfy_cafe', 'phone_shop'].map((k) => '/v003/buildings/' + k + '_1k.hdr');

type Props = { buildings: Building[]; entries: Entry[]; j?: Journey };
function Buildings({ buildings, entries, j }: Props) {
  const street = useLoader(HDRLoader, '/v003/reflections.hdr');
  const interior = useLoader(HDRLoader, shops);
  const maps = useLoader(TextureLoader, brick);
  const paint = useMemo(() => makePaint(maps, street, interior), [maps, street, interior]);
  const city = useMemo(() => {
    const { tiles, shell, roofMat } = district(buildings, entries, paint);
    const { group, decorations, doors } = entrances(entries, paint);
    shell.add(group);
    type Detail = ReturnType<typeof elevation>;
    const patches = tiles.map((t) => ({ t, base: null as Detail | null, detail: null as Detail | null }));
    return { shell, decorations, doors, roofMat, patches };
  }, [buildings, entries, paint]);

  useEffect(
    () => () => {
      for (const mat of Object.values(paint)) mat.dispose();
      paint.text.map?.dispose();
    },
    [paint],
  );
  useEffect(
    () => () => {
      release(city.shell);
      city.roofMat.dispose();
      for (const material of city.decorations) {
        material.map?.dispose();
        material.dispose();
      }
    },
    [city],
  );

  useFrame(({ camera }) => {
    for (const [id, panels] of city.doors) {
      const open = j?.home.buildingId === id ? j.doorOpen : 0;
      for (const { panel, closed, travel } of panels) panel.position.x = closed + open * travel;
    }
    for (const patch of city.patches) {
      const { t } = patch;
      const distance = Math.hypot(camera.position.x - t.x, camera.position.z - t.z) - t.radius;
      const visible = distance < 170;
      const near = distance < 69;
      if (visible && !near && !patch.base) {
        patch.base = elevation(t, paint, false);
        city.shell.add(patch.base);
      }
      if (near && !patch.detail) {
        patch.detail = elevation(t, paint, true);
        city.shell.add(patch.detail);
      }
      if (patch.base) patch.base.visible = visible && !near;
      if (patch.detail) patch.detail.visible = near;
    }
  });
  return <primitive object={city.shell} dispose={null} />;
}
export default memo(Buildings);
