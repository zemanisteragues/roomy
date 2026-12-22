'use client';

import { memo, useEffect, useMemo } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { TextureLoader } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { Entry } from '../../../lib/v005/site';
import type { Journey } from '../../../lib/v005/journey';
import { buildings } from '../../../lib/v005/campus';
import { release } from '../../v003/buildings/block';
import { makePaint } from '../buildings/materials';
import Buildings from '../Buildings';
import { skyline } from './architecture/skyline';
import { buildLandmarks, custom } from './architecture/landmarks';

const landmarks = buildings.filter(custom);
const neighborhood = buildings.filter((b) => !custom(b));
const brick = ['diff', 'nor_gl', 'arm'].map((k) => '/v003/buildings/brick_wall_006_' + k + '_1k.jpg');
const interior = ['comfy_cafe', 'phone_shop'].map((k) => '/v003/buildings/' + k + '_1k.hdr');

function Architecture({ entries, j }: { entries: Entry[]; j: Journey }) {
  const street = useLoader(HDRLoader, '/v003/reflections.hdr');
  const rooms = useLoader(HDRLoader, interior);
  const maps = useLoader(TextureLoader, brick);
  const paint = useMemo(() => makePaint(maps, street, rooms), [maps, street, rooms]);
  const backdrop = useMemo(() => skyline(neighborhood), []);
  useEffect(
    () => () => {
      backdrop.geometry.dispose();
      backdrop.material.dispose();
    },
    [backdrop],
  );
  const campus = useMemo(() => buildLandmarks(landmarks, entries, paint), [entries, paint]);
  useFrame(({ camera }) => {
    for (const { group, bounds } of campus.sections)
      group.visible = bounds.distanceToPoint(camera.position) < 950;
  });
  useEffect(
    () => () => {
      campus.dispose();
      release(campus.parent);
    },
    [campus],
  );
  useEffect(
    () => () => {
      paint.text.map?.dispose();
      for (const mat of Object.values(paint)) mat.dispose();
    },
    [paint],
  );
  return (
    <>
      <Buildings buildings={neighborhood} entries={entries} j={j} />
      <primitive object={backdrop} dispose={null} />
      <primitive object={campus.parent} dispose={null} />
    </>
  );
}
export default memo(Architecture);
