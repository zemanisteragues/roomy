'use client';

import { memo, useEffect, useMemo } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { Group, TextureLoader, Vector2 } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { Building, Entry } from '../../lib/v005/site';
import type { Journey } from '../../lib/v005/journey';
import { release } from '../v003/buildings/block';
import { makePaint } from './buildings/materials';
import { district } from './buildings/footprints';
import { elevation } from './buildings/elevations';
import { entrances } from './buildings/entrances';

const brick = ['diff', 'nor_gl', 'arm'].map((k) => '/v003/buildings/brick_wall_006_' + k + '_1k.jpg');
const shops = ['comfy_cafe', 'phone_shop'].map((k) => '/v003/buildings/' + k + '_1k.hdr');

type Props = { buildings: Building[]; entries: Entry[]; j?: Journey };
type Shell = ReturnType<ReturnType<typeof district>['build']>;

function Buildings({ buildings, entries, j }: Props) {
  const here = useMemo(() => new Vector2(), []);
  const street = useLoader(HDRLoader, '/v003/reflections.hdr');
  const interior = useLoader(HDRLoader, shops);
  const maps = useLoader(TextureLoader, brick);
  const paint = useMemo(() => makePaint(maps, street, interior), [maps, street, interior]);
  const city = useMemo(() => {
    const { tiles, build, roofMat } = district(buildings, entries, paint);
    const { group, decorations, doors } = entrances(entries, paint);
    const patches = tiles.map((tile) => ({
      tile,
      body: null as Shell | null,
      base: null as Group | null,
      detail: null as Group | null,
    }));
    return { group, decorations, doors, build, roofMat, patches };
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
      release(city.group);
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
    // Build only the part of the city inside the fog. Keep an extra band
    // resident to avoid rebuilding on every step across a tile boundary.
    here.set(camera.position.x, camera.position.z);
    for (const patch of city.patches) {
      const t = patch.tile;
      const d = t.bounds.distanceToPoint(here);
      if (d > 226) {
        if (!patch.body) continue;
        patch.body.shell.visible = false;
        if (d > 275) {
          city.group.remove(patch.body.shell);
          release(patch.body.shell);
          patch.body = patch.base = patch.detail = null;
        }
        continue;
      }
      if (!patch.body) {
        patch.body = city.build(t);
        city.group.add(patch.body.shell);
      }
      const { shell, fronts } = patch.body;
      shell.visible = true;
      const near = d < (patch.detail?.visible ? 54 : 47);
      if (d < 181 && !near && !patch.base) {
        patch.base = elevation(fronts, paint, false);
        shell.add(patch.base);
      }
      if (near && !patch.detail) {
        patch.detail = elevation(fronts, paint, true);
        shell.add(patch.detail);
      }
      if (patch.base) patch.base.visible = d < 181 && !near;
      if (patch.detail) {
        patch.detail.visible = near;
        if (d > 101) {
          shell.remove(patch.detail);
          release(patch.detail);
          patch.detail = null;
        }
      }
    }
  });
  return <primitive object={city.group} dispose={null} />;
}
export default memo(Buildings);
