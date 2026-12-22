'use client';
import { useFrame } from '@react-three/fiber';
import { useMemo, useState, useEffect } from 'react';
import { makeFleet } from '../v003/Traffic';
import Pedestrians, { type Stroll } from '../v003/Pedestrians';
import type { Journey } from '../../lib/v005/journey';
import type { City } from '../../lib/v006/city';
import type { Entry } from '../../lib/v005/site';
import Ground from './Ground';
import Architecture from './Architecture';

function sidewalks(city: City, x: number, z: number) {
  const routes: Stroll[] = [];
  const streets = city.nearStreets(x, z, 210);
  for (const { id, path, name } of streets) {
    const width = city.roadWidth(name);
    if (width < 5 || /interstate|tunnel|ramp/i.test(name)) continue;
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1],
        b = path[k],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        span = Math.hypot(dx, dz);
      for (let d = 4; d < span - 14; d += 40) {
        const dist = Math.min(span - 2 - d, 36);
        const side = (Math.floor(d / 40) + k) % 2 ? 1 : -1;
        const ox = a[0] + (dx * d - side * dz * (width / 2 + 1)) / span,
          oz = a[1] + (dz * d + side * dx * (width / 2 + 1)) / span;
        const at = (u: number) => [ox + (u * dx) / span, oz + (u * dz) / span] as [number, number];
        let clear = 0;
        for (; clear < dist && city.walkable(at(clear)); clear += 0.9) {}
        if (clear < 9) continue;
        const speed = 1 + Math.abs(ox % 0.45),
          run = clear - 0.9;
        routes.push({
          id: id + '-' + k + '-' + d,
          speed,
          at(time) {
            const t = (time * speed + Math.abs(ox)) % (run * 2),
              f = t < run ? 1 : -1;
            const [x, z] = at(f === 1 ? t : run * 2 - t);
            return { x, z, yaw: Math.atan2(dx * f, dz * f) };
          },
        });
      }
    }
  }
  return routes;
}
export default function Scene({ city, entries, j }: { city: City; entries: Entry[]; j: Journey }) {
  const fleet = useMemo(() => makeFleet(), []);
  const [block, setBlock] = useState(() => j.pos.map((v) => Math.round(v / 128)));
  const paths = useMemo(() => sidewalks(city, block[0] * 128, block[1] * 128), [city, block]);
  useEffect(() => fleet.dispose, [fleet]);
  useFrame(({ camera }) => {
    if (Math.abs(j.pos[0] - block[0] * 128) > 80 || Math.abs(j.pos[1] - block[1] * 128) > 80)
      setBlock(j.pos.map((v) => Math.round(v / 128)));
    fleet.city(camera, [], j.traffic.cars, city.ground);
  });
  return (
    <>
      <Ground city={city} />
      <Architecture city={city} j={j} entries={entries} />
      <Pedestrians simulation={j.traffic} ix={0} iz={0} strolls={paths} ground={city.ground} />
      <primitive object={fleet.root} />
    </>
  );
}
