'use client';
import { useFrame } from '@react-three/fiber';
import { useMemo, useEffect } from 'react';
import { makeFleet } from '../v003/Traffic';
import Pedestrians from '../v003/Pedestrians';
import type { Journey } from '../../lib/v005/journey';
import type { BostonTraffic } from '../../lib/v006/traffic';
import type { City } from '../../lib/v006/city';
import type { Entry } from '../../lib/v005/site';
import Ground from './Ground';
import { lowBeam } from './vehicle/lights';
import Architecture from './Architecture';

export default function Scene({ city, entries, j }: { city: City; entries: Entry[]; j: Journey }) {
  const fleet = useMemo(() => makeFleet(false, true), []);
  const beam = useMemo(lowBeam, []);
  useEffect(() => beam.dispose, [beam]);
  useFrame(beam.update, 0.25);
  const paths = (j.traffic as BostonTraffic).walkers.routes;
  useEffect(() => fleet.dispose, [fleet]);
  useFrame(({ camera }) => {
    fleet.city(camera, [], j.traffic.cars, city.ground);
  });
  return (
    <>
      <Ground city={city} />
      <Architecture city={city} j={j} entries={entries} />
      <Pedestrians simulation={j.traffic} ix={0} iz={0} strolls={paths} ground={city.ground} />
      <primitive object={fleet.root} />
      <primitive object={beam.root} />
    </>
  );
}
