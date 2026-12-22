import type { Point } from '../navigation';
import { columbia, type Campus, type Stop } from '../v005/columbia';
import { length, heading, demos, type Building } from '../v005/site';
import { createSpace } from '../v005/space';
import { generateFixtures, type Fixture } from '../../components/v006/ground/fixtures';
import { elevation, type Height } from './terrain';
import { directions } from './directions';
import { BostonTraffic } from './traffic';

export type Street = Campus['streets'][number];
type BostonData = Pick<Campus, 'buildings' | 'streets' | 'land' | 'bounds'> & { bridges: string[] };
export type City = Campus & {
  bridges: string[];
  route: (from: Point, to: Point) => Point[];
  ground: Height;
  nearBuildings: (x: number, z: number, radius: number) => Building[];
  nearStreets: (x: number, z: number, radius: number) => Street[];
  trees: Fixture[];
  clearOfRoad: ReturnType<typeof createSpace>['clearOfRoad'];
  nearestStreet: ReturnType<typeof createSpace>['nearestStreet'];
  terrain: ReturnType<typeof createSpace>['terrain'];
  blocked: ReturnType<typeof createSpace>['blocked'];
  region: (p: Point) => string;
};

function index<T extends { path: Point[] }>(items: T[]) {
  const bins = new Map<number, T[]>(),
    step = 128;
  function scan(x: number, z: number, a: number, b: number, visit: (id: number) => void) {
    for (let i = Math.floor(x / step); i <= Math.floor(a / step); i++)
      for (let j = Math.floor(z / step); j <= Math.floor(b / step); j++) visit(i * 1000 + j);
  }
  for (const item of items) {
    const xs = item.path.map((p) => p[0]),
      zs = item.path.map((p) => p[1]);
    scan(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (id) => {
      if (!bins.has(id)) bins.set(id, []);
      bins.get(id)!.push(item);
    });
  }
  return (x: number, z: number, r: number) => {
    const result = new Set<T>();
    scan(x - r, z - r, x + r, z + r, (id) => bins.get(id)?.forEach((v) => result.add(v)));
    return Array.from(result);
  };
}

function region([x, z]: Point) {
  if (z < -4580 && x > -2730 && x < -1620) return 'Beacon Hill';
  if (z < -3950 && x > -2050) return x > -1100 ? 'Seaport' : 'Downtown';
  if (z < -3690 && x < -2120) return 'Back Bay';
  if (z < -3050 && x < -4050) return 'Fenway';
  if (x > -1900 && z < -1040) return 'South Boston';
  if (z < -2050 && x < -1750) return 'South End';
  if (x < -5000 && z < -1000) return 'Mission Hill';
  if (x < -3000) return 'Roxbury';
  if (x > -980 && z > -680) return 'Columbia Point';
  return 'Dorchester';
}

export function makeCity(data: BostonData, buffer: ArrayBuffer): City {
  const ground = elevation(data.bounds, buffer);
  const roadWidth = (name: string) =>
    /alley|passage|court$|\sct$/i.test(name) ? 4.2 : columbia.roadWidth(name);
  const space = createSpace({ ...data, roadWidth }, [], ground);
  const {
    nearestStreet,
    walkable,
    blocked,
    obstructed,
    visible,
    terrain,
    onLand,
    campusFronts: fronts,
  } = space;
  const stops: Stop[] = [
    { name: 'Beacon Hill', description: 'Beacon Street · Downhill', pos: [-2258, -4777.45], yaw: -1.874 },
    {
      name: 'Back Bay',
      description: 'Newbury Street · Shopping district',
      pos: [-3583, -3973.5],
      yaw: 1.219,
    },
    { name: 'Boston Common', description: 'State House view', pos: [-2076, -4782], yaw: -0.19, pitch: 0.255 },
    { name: 'South End', description: 'Tremont Street · Brownstones', pos: [-3152, -3026.5], yaw: -2.199 },
    {
      name: 'Dorchester Heights',
      description: 'Atlantic Street · Steep descent',
      pos: [-636, -2187],
      yaw: -0.019,
    },
    { name: 'UMass Boston', description: 'Campus Center · Columbia Point', pos: [207, 174], yaw: -1.04 },
    ...columbia.stops.slice(1, 4),
    ...columbia.stops.slice(5),
    { name: 'Mission Hill', description: 'Parker Hill Avenue', pos: [-5239, -1644.15], yaw: 1.95 },
    {
      name: 'Broadway',
      description: 'Channel crossing · Bridge approach',
      pos: [-1849.5, -3307.37],
      yaw: 1.848,
    },
    { name: 'Fort Point', description: 'Congress Street bridge', pos: [-1086, -4234.8], yaw: 2.068 },
  ];
  let find: ReturnType<typeof directions> | undefined;
  const city: City = {
    route: (from, to) => (find ??= directions(city))(from, to),
    ...data,
    ground,
    roadWidth,
    walkable,
    blocked,
    obstructed,
    visible,
    terrain,
    onLand,
    fronts,
    nearestStreet,
    clearOfRoad: space.clearOfRoad,
    region,
    nearBuildings: index(data.buildings),
    nearStreets: index(data.streets),
    trees: [],
    walks: columbia.walks,
    stops,
    traffic: () => new BostonTraffic(city),
    homes: (plans) => [...demos(plans), ...columbia.homes(plans)].filter((h) => fronts.has(h.buildingId)),
    offRoad(p) {
      const { road, distance } = nearestStreet(p);
      return !road || distance > road.width / 2;
    },
    yaw(p) {
      const { road } = nearestStreet(p);
      return road ? heading(road.a, road.b) : 0;
    },
    areaName(p) {
      const spot = stops.find((s) => length(s.pos, p) < 16);
      if (spot) return spot.name;
      const { road, distance } = nearestStreet(p);
      return road && distance < 22 ? road.name : region(p);
    },
  };
  city.trees = generateFixtures(city);
  space.register(city.trees);
  return city;
}
