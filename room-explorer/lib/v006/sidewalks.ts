import { withImpacts } from '../v007/pedestrianImpact';
import { crossingWalker, signals } from '../v007/traffic';
import type { TrafficCar } from '../v002/traffic';
import type { City, Street } from './city';
import type { Stroll } from '../../components/v003/Pedestrians';
import type { Point } from '../navigation';
import { besideCar, passingDistance, type Person, type Vehicle } from './clearance';

export type Walker = Stroll & {
  strike?: Person['strike'];
  hold?(time: number, dt: number): void;
  step(
    time: number,
    dt: number,
    player: Point | null,
    car: Vehicle | null,
    crossings?: Stroll[],
  ): ReturnType<Stroll['at']>;
};

// Use one clock per walker. The renderer may query the same pose several
// times during a frame, but only the fixed simulation step can change it.
function walker(
  city: City,
  id: string,
  origin: Point,
  dx: number,
  dz: number,
  side: number,
  run: number,
  seed: number,
): Walker {
  const speed = 1 + Math.abs(seed % 0.45);
  const yaw = Math.atan2(dx, dz);
  const nx = -dz * side,
    nz = dx * side;
  const span = run * 2;
  let phase = Math.abs(seed) % span,
    shift = 0;
  function sample(t: number, lateral: number) {
    const d = t < run ? t : span - t;
    return {
      x: origin[0] + dx * d + nx * lateral,
      z: origin[1] + dz * d + nz * lateral,
      yaw: t < run ? yaw : yaw + Math.PI,
    };
  }
  let stamp = -1,
    current = sample(phase, 0);
  const position = (time: number) => (time * speed + phase) % span;
  function clear(p: ReturnType<typeof sample>) {
    return city.clearOfRoad(p.x, p.z, 0.51) && city.walkable([p.x, p.z]);
  }
  return {
    id,
    speed,
    at(time) {
      return time === stamp ? current : sample(position(time), 0);
    },
    hold(time, dt) {
      // Pause only this path's phase, not the crossing signal clock.
      phase = (phase + span - speed * dt) % span;
      stamp = time;
    },
    step(time, dt, player, car, crossings) {
      const t = position(time);
      const p = sample(t, 0);
      // Skip avoidance for distant walkers. Entering a new tile or
      // returning after fast travel resumes the same survey path.
      let neighbor: Point | undefined;
      if (crossings?.length) {
        for (const path of crossings) {
          const other = path.at(time);
          if ((other.x - p.x) ** 2 + (other.z - p.z) ** 2 < 2.5 ** 2) {
            neighbor = [other.x, other.z];
            break;
          }
        }
      }
      const ref = neighbor ?? player ?? car?.p ?? origin;
      if (
        !shift &&
        (p.x - ref[0]) ** 2 + (p.z - ref[1]) ** 2 > 10 ** 2 &&
        (!car || (p.x - car.p[0]) ** 2 + (p.z - car.p[1]) ** 2 > 10 ** 2)
      ) {
        stamp = time;
        current = p;
        return current;
      }
      // Prefer the building side. If the player already occupies that
      // side, use the remaining pavement between the path and the curb.
      function offset([x, z]: Point, reach: number, width: number) {
        const u = x - p.x,
          v = z - p.z;
        const cross = u * nx + v * nz;
        if (Math.abs(u * dx + v * dz) >= reach || Math.abs(cross) >= width) return 0;
        return cross > 0.46 ? Math.max(-0.56, cross - width) : cross + width;
      }
      const goal =
        (car && offset(car.p, 6, 1.88)) ||
        (player && offset(player, 3.4, 0.94)) ||
        (neighbor && offset(neighbor, 2.4, 0.87)) ||
        0;
      const stride = 1.45 * dt;
      const lateral = shift + Math.max(-stride, Math.min(stride, goal - shift));
      const blocked = (q: typeof p) =>
        (player && (q.x - player[0]) ** 2 + (q.z - player[1]) ** 2 < passingDistance ** 2) ||
        (car && besideCar(car, q));
      let next = sample(t, lateral);
      if ((lateral && !clear(next)) || blocked(next)) next = sample(t, shift);
      else shift = lateral;
      if (blocked(next) || (shift && !clear(next))) {
        // Reflect the path at the last free position on a narrow sidewalk.
        // Reversing phase keeps the walk continuous when the car stays put.
        if (stamp >= 0 && time - stamp <= dt + 0.00001 && !blocked(current)) {
          const reflected = span - position(stamp);
          phase = (((reflected - time * speed) % span) + span) % span;
          next = sample(reflected, shift);
        } else {
          // A newly streamed walker may start at a teleport destination.
          shift = 0;
          for (let d = 0; d <= run; d += 0.4) {
            const q = sample(d, 0);
            if (!blocked(q)) {
              phase = (((d - time * speed) % span) + span) % span;
              next = q;
              break;
            }
          }
        }
      }
      // Turn the shoulders toward the actual diagonal step while yielding.
      if (stamp >= 0 && time - stamp <= dt + 1e-5) {
        const u = next.x - current.x,
          v = next.z - current.z;
        if (u * u + v * v > 1e-8) {
          const turn = Math.atan2(u, v) - current.yaw;
          next.yaw = current.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-13 * dt));
        }
      }
      stamp = time;
      current = next;
      return current;
    },
  };
}

// Survey lines can end in a junction, meet an oblique side road partway
// along a block, or run beside another carriageway. Test the whole route
// against the asphalt of every nearby street, including wider cross streets.
function trace(city: City, { id, path, name }: Street) {
  const routes: Walker[] = [];
  const width = city.roadWidth(name);
  if (width < 5 || /interstate|tunnel|ramp/i.test(name)) return routes;
  for (let k = 1; k < path.length; k++) {
    const a = path[k - 1],
      b = path[k];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (span < 14) continue;
    const dx = (b[0] - a[0]) / span,
      dz = (b[1] - a[1]) / span;
    for (let d = 3; d < span - 10; d += 40) {
      const side = (Math.floor(d / 40) + k) % 2 ? 1 : -1;
      const offset = side * (width / 2 + 1.14);
      const ox = a[0] + dx * d - dz * offset,
        oz = a[1] + dz * d + dx * offset;
      const at = (u: number): Point => [ox + dx * u, oz + dz * u];
      const end = Math.min(36, span - d - 2);
      // Keep the longest continuous run. A blocked starting point near
      // a junction must not discard the rest of the sidewalk.
      let start = 0,
        best = 0,
        run = 0;
      for (let u = 0; u <= end; u += 0.6) {
        const p = at(u);
        if (!city.clearOfRoad(...p, 0.82) || !city.walkable(p)) start = u + 0.6;
        else if (u - start > run) {
          best = start;
          run = u - start;
        }
      }
      if (run < 8) continue;
      const uid = id + '-' + k + '-' + d;
      routes.push(walker(city, uid, at(best), dx, dz, side, run, ox));
      if (city.v007 && run >= 17 && Math.abs(Math.floor(oz + ox)) % 4 === 0) {
        const group = [at(best)[0] - side * dz * 1.06, at(best)[1] + side * dx * 1.06] as Point;
        let clear = true;
        for (let u = 0; u <= run; u += 0.52) {
          const p: Point = [group[0] + dx * u, group[1] + dz * u];
          if (!city.walkable(p) || !city.clearOfRoad(...p, 0.75)) {
            clear = false;
            break;
          }
        }
        if (clear) routes.push(walker(city, uid + '-pair', group, dx, dz, side, run, ox));
      }
    }
  }
  return routes;
}

export function sidewalks(city: City, fleet: TrafficCar[] = []) {
  const junctions = city.v007 ? signals(city) : undefined;
  const cache = new WeakMap<Street, Walker[]>();
  const seats: Walker[] = city.v007
    ? city.trees.filter(occupied).map(({ x, z, yaw }) => {
        const pose = { x, z, yaw, seated: true, moving: false };
        return { id: 'seat-' + x + '-' + z, speed: 0, at: () => pose, step: () => pose };
      })
    : [];
  const routes: Walker[] = [];
  const crossings: Walker[] = [];
  let px = Infinity,
    pz = Infinity;
  function update(x: number, z: number) {
    if ((x - px) ** 2 + (z - pz) ** 2 < 60 ** 2) return;
    px = x;
    pz = z;
    routes.length = 0;
    crossings.length = 0;
    for (const seat of seats) {
      const p = seat.at(0);
      if ((p.x - x) ** 2 + (p.z - z) ** 2 < 170 ** 2) routes.push(seat);
    }
    for (const street of city.nearStreets(x, z, 180)) {
      let paths = cache.get(street);
      if (!paths) {
        paths = trace(city, street);
        const ends = junctions?.get(street);
        if (ends)
          for (const arm of [ends.start, ends.end]) {
            if (!arm || !arm.incoming) continue;
            const crossing = crossingWalker(city, arm, fleet);
            if (crossing) paths.push(crossing);
          }
        if (city.v007) paths = paths.map((p) => withImpacts(p, city, fleet));
        cache.set(street, paths);
      }
      for (const path of paths) {
        const p = path.at(0);
        if ((p.x - x) ** 2 + (p.z - z) ** 2 < 210 ** 2) {
          routes.push(path);
          if (path.id.startsWith('cross-')) crossings.push(path);
        }
      }
    }
  }
  return { routes, update, crossings };
}

export function occupied({ x, z, kind }: { x: number; z: number; kind: string }) {
  return kind === 'bench' && Math.abs(Math.floor(x * 3 + z * 2)) % 3 === 0;
}
