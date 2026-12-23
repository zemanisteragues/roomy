import type { Point } from '../navigation';
import { columbia, type Campus, type Stop } from '../v005/columbia';
import { length, heading, demos, type Building } from '../v005/site';
import { createSpace } from '../v005/space';
import { generateFixtures, type Fixture } from '../../components/v006/ground/fixtures';
import { elevation, type Height } from './terrain';
import { directions } from './directions';
import { extended, district } from '../v007/extent';
import { streetLife, type Installation } from '../v007/streetLife';
import { signalPosts } from '../v007/traffic';
import { cutAndCover, interchange, sidewalks, type Decks, type Tunnel } from '../v007/roads';
import { BostonTraffic } from './traffic';

export type Street = Campus['streets'][number];
type BostonData = Pick<Campus, 'buildings' | 'streets' | 'land' | 'bounds'> & { bridges: string[] };
export type City = Campus & {
  v007?: boolean;
  v008?: boolean;
  runtime?: import('../v008/runtime').Runtime;
  installations?: Installation[];
  decks?: Decks;
  tunnel?: Tunnel;
  pavement?: Height;
  posts?: import('../v007/traffic').SignalPost[];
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

export function makeCity(
  data: BostonData,
  buffer: ArrayBuffer | Int16Array,
  v007 = false,
  runtime?: City['runtime'],
): City {
  const ground = elevation(data.bounds, buffer);
  const roadWidth = (name: string) =>
    /alley|passage|court$|\sct$/i.test(name) ? 4.2 : columbia.roadWidth(name);
  const tunnel = v007 ? cutAndCover(data.streets, data.bounds, buffer) : undefined;
  const decks = v007 ? interchange(data.streets, ground) : undefined;
  if (decks) data = { ...data, streets: data.streets.map((s) => (s.id === decks.id ? decks.street : s)) };
  const low = decks ? data.streets.flatMap((s) => (s.id === decks.id ? decks.paved : [s])) : data.streets;
  const space = createSpace({ ...data, streets: low, roadWidth, openShore: !!runtime }, [], ground);
  const { nearestStreet, walkable, blocked, obstructed, visible, onLand, campusFronts: fronts } = space;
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
  if (v007) {
    stops[1] = {
      name: 'Back Bay',
      description: 'Newbury and Exeter · Shopping district',
      pos: [-3378.3, -4045.25],
      yaw: -1.918,
    };
  }
  if (decks) {
    const point = decks.at(305, 1.7);
    stops.push(
      {
        name: 'I-93 North',
        description: 'Elevated highway · Over Frontage Road',
        pos: point,
        yaw: heading(point, decks.at(328, 1.7)),
      },
      { name: 'Underpass', description: 'Frontage Road · Below I-93', pos: [-1899.2, -3231.4], yaw: 0.284 },
    );
  }
  if (tunnel) {
    const point = tunnel.at(60, 1.55);
    stops.push({
      name: 'Tunnel',
      description: 'I-93 South · Cut and cover',
      pos: point,
      yaw: heading(point, tunnel.at(139, 1.55)),
    });
    space.register(tunnel.walls);
  }
  if (v007 && data.bounds.right >= 3200) stops.push(...extended);
  const neighborhood = (p: Point) => (v007 ? district(p) : undefined) ?? region(p);
  let find: ReturnType<typeof directions> | undefined;
  const city: City = {
    route: (from, to) => (find ??= directions(city))(from, to),
    ...data,
    v007,
    v008: !!runtime,
    runtime,
    tunnel,
    decks,
    ground,
    roadWidth,
    walkable,
    blocked,
    // A pier or a lamp on the lower street must not pull an elevated
    // chase camera through the car or block stepping out on top.
    obstructed: decks
      ? (x, z, r) => (decks.upper && decks.over(x, z) ? false : obstructed(x, z, r))
      : obstructed,
    visible: decks
      ? (a, b) =>
          decks.upper && decks.over(...a) && decks.over(...b) && length(a, b) < 4 ? true : visible(a, b)
      : visible,
    terrain: decks?.bind(space) ?? space.terrain,
    onLand,
    fronts,
    nearestStreet,
    clearOfRoad: space.clearOfRoad,
    region: neighborhood,
    nearBuildings: index(data.buildings),
    nearStreets: index(data.streets),
    trees: [],
    walks: columbia.walks,
    stops,
    traffic: () => new BostonTraffic(city),
    homes: (plans) => [...demos(plans), ...columbia.homes(plans)].filter((h) => fronts.has(h.buildingId)),
    offRoad(p) {
      if (decks?.upper && decks.project(...p)) return false;
      const { road, distance } = nearestStreet(p);
      return !road || distance > road.width / 2;
    },
    yaw(p) {
      const level = decks?.project(...p);
      if (decks?.upper && level) return heading(decks.at(level.d), decks.at(level.d + 3));
      const { road } = nearestStreet(p);
      return road ? heading(road.a, road.b) : 0;
    },
    areaName(p) {
      if (decks?.upper && decks.project(...p)) return decks.street.name;
      const spot = v007
        ? stops
            .filter((s) => s.name !== 'I-93 North' && length(s.pos, p) < 16)
            .sort((a, b) => length(a.pos, p) - length(b.pos, p))[0]
        : stops.find((s) => length(s.pos, p) < 16);
      if (spot) return spot.name;
      const { road, distance } = nearestStreet(p);
      return road && distance < 22 ? road.name : neighborhood(p);
    },
  };
  city.trees = generateFixtures(city);
  if (decks)
    city.trees = city.trees.filter(
      (t) => !decks.project(t.x, t.z) && !decks.piers.some((c) => (t.x - c.x) ** 2 + (t.z - c.z) ** 2 < 4),
    );
  space.register(city.trees);
  if (v007) {
    stops.push({
      name: 'Harbor bench',
      description: 'Take a seat · HarborWalk',
      pos: [436.2, -60.15],
      yaw: -1.729,
    });
    city.pavement = sidewalks(city);
    decks?.setPavement(city.pavement);
    city.posts = signalPosts(city);
    space.register(city.posts);
    city.installations = streetLife(city);
    space.register(city.installations.flatMap((site) => site.footprint));
  }
  return city;
}
