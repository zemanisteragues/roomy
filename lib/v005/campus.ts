import type { Point } from '../navigation';
import type { Building } from './site';
import data from './campus.json';

// Local metres, with x east and z south. No Back Bay rotation or street fitting.
export const { origin, bounds } = data;
export const land = data.land as unknown as Point[][];
export const streets = data.streets as unknown as {
  id: string;
  name: string;
  path: Point[];
  direction: string;
}[];
export const buildings = data.buildings as unknown as Building[];

export const roadWidth = (name: string) =>
  /harborwalk|harbor walk|greenway|footpath|pedestrian|boardwalk|trail|promenade|beacons walk|shared path|bike path/i.test(
    name,
  )
    ? 3.3
    : /morrissey|columbia (rd|road)/i.test(name)
      ? 12
      : 8.8;
