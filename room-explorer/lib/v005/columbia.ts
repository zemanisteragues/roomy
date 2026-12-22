import type { Point } from '../navigation';
import type { Plan } from '../v001/types';
import { heading, length, type Home } from './site';
import { buildings, land, streets, bounds, roadWidth } from './campus';
import { campusFronts, nearestStreet, obstructed, onLand, visible, walkable } from './campus-space';
import { CampusTraffic } from './campus-traffic';
import { walks } from '../../components/v005/campus/ground/layout';

export type Stop = { name: string; description: string; pos: Point; yaw: number; pitch?: number };
const stops: Stop[] = [
  { name: 'Campus Center', description: 'UMass Boston · East entrance', pos: [207, 174], yaw: -1.04 },
  { name: 'JFK Library', description: 'Columbia Point · Museum', pos: [331, -180], yaw: 0.41 },
  { name: 'HarborWalk', description: 'Dorchester Bay · Waterfront', pos: [453, -64], yaw: 0.1 },
  { name: 'University Drive', description: 'East loop · Scenic drive', pos: [258, 124.7], yaw: 1.68 },
  { name: 'Campus quad', description: 'University Hall · Healey Library', pos: [130, 68], yaw: -1.69 },
  { name: 'Harbor Point', description: 'Mount Vernon Street · Residential', pos: [-536, -528], yaw: 2.05 },
];

function areaName(p: Point) {
  const spot = stops.find((s) => length(s.pos, p) < 19);
  if (spot) return spot.name;
  const { road, distance } = nearestStreet(p);
  if (road && distance < 26) return road.name;
  if (p[0] > -320 && p[1] > -335) return 'UMass Boston';
  if (p[0] > -700 && p[1] < -335) return 'Harbor Point';
  return road?.name ?? 'Columbia Point';
}

function homes(plans: Plan[]): Home[] {
  return [
    {
      id: 'demo-harbor',
      title: 'Harbor Point demo',
      buildingId: 'b25431',
      kind: 'apartment',
      floor: 3,
      plan: plans.find((p) => p.id === 'daylight')!,
      demo: true,
    },
  ];
}

export const columbia = {
  buildings,
  land,
  streets,
  bounds,
  roadWidth,
  walks,
  stops,
  homes,
  areaName,
  obstructed,
  visible,
  walkable,
  onLand,
  fronts: campusFronts,
  traffic: () => new CampusTraffic(),
  offRoad(p: Point) {
    const { road, distance } = nearestStreet(p);
    return !road || distance > road.width / 2;
  },
  yaw(p: Point) {
    const { road } = nearestStreet(p);
    return road ? heading(road.a, road.b) : 0;
  },
};
export type Campus = Omit<typeof columbia, 'traffic' | 'roadWidth'> & {
  roadWidth: (name: string) => number;
  traffic(): import('./traffic').TrafficSimulation;
  route?: (from: Point, to: Point) => Point[];
  ground?: (x: number, z: number) => number;
};
