'use client';

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { makeFleet } from '../../v003/Traffic';
import type { Entry } from '../../../lib/v005/site';
import type { Journey } from '../../../lib/v005/journey';
import Walkers from './Walkers';
import Ground from './Ground';
import Architecture from './Architecture';

export default function Scene({ entries, j }: { entries: Entry[]; j: Journey }) {
  const fleet = useMemo(() => makeFleet(), []);
  useEffect(() => fleet.dispose, [fleet]);
  useFrame(({ camera }) => fleet.city(camera, [], j.traffic.cars));
  return (
    <>
      <Ground />
      <Walkers j={j} />
      <Architecture entries={entries} j={j} />
      <primitive object={fleet.root} />
    </>
  );
}
