'use client';
import { useFrame } from '@react-three/fiber';
import { useMemo, useEffect } from 'react';
import { makeFleet } from '../v003/Traffic';
import Pedestrians from '../v003/Pedestrians';
import type { Journey } from '../../lib/v005/journey';
import type { BostonTraffic } from '../../lib/v006/traffic';
import type { City } from '../../lib/v006/city';
import type { Entry } from '../../lib/v005/site';
import Roads from '../v007/Roads';
import Activity from '../v007/Activity';
import Streetscape from '../v007/Streetscape';
import StreetLife from '../v007/StreetLife';
import Ground from './Ground';
import { lowBeam } from './vehicle/lights';
import Architecture from './Architecture';

export default function Scene({ city, entries, j }: { city: City; entries: Entry[]; j: Journey }) {
  const fleet = useMemo(() => makeFleet(false, true, city.v007), [city.v007]);
  const beam = useMemo(lowBeam, []);
  useEffect(() => beam.dispose, [beam]);
  useFrame(beam.update, 0.25);
  const paths = (j.traffic as BostonTraffic).walkers.routes;
  useEffect(() => fleet.dispose, [fleet]);
  useFrame(({ camera }) => {
    fleet.city(camera, [], j.traffic.cars, city.ground, city.decks?.height, j.traffic.time);
  });
  return (
    <>
      <Ground city={city} />
      {city.v007 && <StreetLife city={city} j={j} />}
      {city.v007 && (
        <>
          <Roads city={city} j={j} />
          <Activity city={city} j={j} />
          <Streetscape city={city} j={j} />
        </>
      )}
      <Architecture city={city} j={j} entries={entries} />
      <Pedestrians
        simulation={j.traffic}
        ix={0}
        iz={0}
        strolls={paths}
        living={city.v007}
        ground={city.pavement ?? city.ground}
      />
      <primitive object={fleet.root} />
      <primitive object={beam.root} />
    </>
  );
}
