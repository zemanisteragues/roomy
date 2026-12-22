import type { Campus } from './columbia';
import { detour } from './detour';
import { outsideBlocked } from './outskirts';
import { clamp, newInput, step as dt, type Point } from '../navigation';
import { Motion } from '../v001/motion';
import type { TrafficCar } from '../v002/traffic';
import {
  grid,
  blocked,
  length,
  heading,
  frontOf,
  nearest,
  center,
  position,
  station,
  direction,
  roadName,
  type Home,
} from './site';
import { lane, openLine, smooth, streetRoute, tripLength, walkRoute } from './routes';
import { TrafficSimulation } from './traffic';
import { contact, Handling, pivot } from './handling';
import { Visit } from '../v004/visit';

const approach = (a: number, b: number, rate: number) => a + clamp(b - a, -rate * dt, rate * dt);
const turn = (a: number, b: number, k: number) => a + k * Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const start: Point = [-8.28, -7.55];
export type Mode = 'walk' | 'drive' | 'visit' | 'room' | 'photo';
export class Journey {
  readonly traffic: TrafficSimulation;
  readonly input = newInput();
  private readonly handling = new Handling();
  get yielding() {
    return this.driving && this.handling.yielding;
  }
  get impact() {
    return this.handling.impact;
  }
  get soundImpact() {
    const hit = this.impact;
    return hit ? { ...hit, kind: hit.kind === 'solid' ? ('curb' as const) : hit.kind } : null;
  }
  get contactImpulse() {
    return this.handling.impulse;
  }
  get roadSpeed() {
    return Math.hypot(this.speed, this.handling.slide);
  }
  mode: Mode = 'walk';
  pos: Point = [...start];
  yaw = 2.88;
  pitch = 0;
  speed = 0;
  steer = 0;
  thirdPerson = true;
  sprint = false;
  get offRoad() {
    if (this.campus) return this.campus.offRoad(this.pos);
    const road = nearest(this.pos);
    return Math.abs(this.pos[road.vertical ? 0 : 1] - center(road)) > 6;
  }
  camera() {
    if (this.mode !== 'walk') return;
    this.thirdPerson = !this.thirdPerson;
    this.pitch = 0;
  }
  // The map can target a facade, a parked car or a road sign. Show the
  // actual landing spot before the player confirms the move.
  landing(p: Point): Point {
    if (this.walkable(p)) return p;
    for (let r = 0.75; r < 12; r += 0.75) {
      const count = Math.ceil(r * 6);
      for (let i = 0; i < count; i++) {
        const a = (i * Math.PI * 2) / count;
        const q: Point = [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)];
        if (this.walkable(q)) return q;
      }
    }
    if (this.campus) return this.pos;
    const road = nearest(p);
    const side = Math.sign(p[road.vertical ? 0 : 1] - center(road)) || 1;
    return position(road, station(road, p), 7.9 * side);
  }
  explore(p: Point, yaw?: number) {
    if (this.inside || this.visit) return;
    const destination = this.landing(p);
    this.reset();
    this.pos = destination;
    if (this.campus) {
      this.yaw = yaw ?? this.campus.yaw(destination);
      return;
    }
    const road = nearest(this.pos);
    const flow = direction(road.vertical, road.index);
    this.yaw = road.vertical ? (flow === 1 ? Math.PI : 0) : (flow * Math.PI) / 2;
  }
  fastTravel(home = this.home) {
    if (this.inside || this.visit) return;
    this.select(home);
    this.clear();
    this.handling.reset();
    this.pos = [...this.front.step];
    this.parked = null;
    this.speed = this.steer = this.pitch = 0;
    this.sprint = false;
    this.rate = 1;
    this.room();
  }
  rate = 1;
  path: Point[] = [];
  visit: Visit | null = null;
  nav: Motion | null = null;
  waiting = false;
  parked: { p: Point; yaw: number } | null = null;
  private assist = '';
  private merging = false;
  private stalled = 0;
  private passing?: TrafficCar;
  private face = 0;
  homes: Home[] = [];
  private previewKey = '';
  private trip = '';
  private lastPoint: Point = start;
  private lastRoute: Point[] = [];
  constructor(
    public home: Home,
    readonly campus?: Campus,
  ) {
    this.traffic = campus?.traffic() ?? new TrafficSimulation();
    if (campus) this.reset();
  }
  get resolve() {
    const campus = this.campus;
    return campus ? (home: Home) => campus.fronts.get(home.buildingId)! : frontOf;
  }
  get sight() {
    return this.campus?.visible ?? openLine;
  }
  ground(x: number, z: number) {
    return this.campus ? (this.campus.ground?.(x, z) ?? 0) : grid.groundLevel(x, z);
  }
  get front() {
    return this.resolve(this.home);
  }
  get distance() {
    return length(this.pos, this.front.door);
  }
  get inside() {
    return this.mode === 'photo' || this.mode === 'room';
  }
  get driving() {
    return this.mode === 'drive';
  }
  get arrived() {
    return this.distance < 3.6 && this.mode === 'walk' && this.sight(this.pos, this.front.step);
  }
  get doorOpen() {
    return this.visit?.ride.entry ?? 0;
  }
  get approaching() {
    return this.face > 0;
  }
  get walkingFast() {
    return this.sprint || this.input.keys.has('ShiftLeft') || this.input.keys.has('ShiftRight');
  }
  get auto() {
    return this.path.length > 0 && this.trip !== '';
  }
  get street() {
    return this.campus?.areaName(this.pos) ?? roadName(nearest(this.pos));
  }
  get preview() {
    if (this.path.length) return [this.pos, ...this.path];
    if (this.arrived || this.inside || this.visit) return [];
    if (this.campus?.route) {
      if (this.previewKey !== this.home.id || length(this.pos, this.lastPoint) > 8) {
        this.lastRoute = this.campus.route(this.pos, this.front.step);
        this.lastPoint = this.pos;
        this.previewKey = this.home.id;
      }
      return this.lastRoute;
    }
    if (this.campus) return [];
    const id = this.home.id + (this.driving ? 'd' : 'w');
    if (this.lastRoute.length === 0 || this.previewKey !== id || length(this.pos, this.lastPoint) > 5) {
      this.lastRoute =
        this.driving || this.distance > 110
          ? streetRoute(this.pos, this.front)
          : walkRoute(this.pos, this.front);
      this.previewKey = id;
      this.lastPoint = this.pos;
    }
    return this.lastRoute;
  }
  get remaining() {
    if (this.path.length) return tripLength([this.pos, ...this.path]);
    if (this.campus || this.arrived || (this.driving && this.distance < 14)) return this.distance;
    return tripLength(this.preview);
  }
  get hint() {
    if (this.yielding) return 'Yielding to pedestrian';
    if (this.driving && this.assist) return this.assist;
    if (this.waiting) return this.driving ? 'Waiting for traffic' : 'Crossing · waiting for traffic';
    if (this.auto && this.driving) {
      let span = 0,
        p = this.pos;
      for (const target of this.path) {
        if (length(p, target) < 0.01) continue;
        const d = heading(p, target) - this.yaw;
        if (Math.abs(Math.sin(d)) > 0.4)
          return (
            (Math.sin(d) > 0 ? 'Right' : 'Left') + (span > 5 ? ' in ' + Math.round(span) + ' m' : ' turn')
          );
        span += length(p, target);
        p = target;
      }
      return 'Continue straight';
    }
    return this.auto ? 'Follow the route' : this.street;
  }
  clear() {
    this.input.keys.clear();
    this.input.stick = [0, 0];
    this.input.turn = this.input.tilt = 0;
  }
  cancel() {
    this.path = [];
    this.trip = '';
    this.assist = '';
    this.merging = false;
    this.stalled = 0;
    this.passing = undefined;
    this.face = 0;
    this.waiting = false;
    this.nav?.cancel();
  }
  reset() {
    this.clear();
    this.cancel();
    this.rate = 1;
    this.traffic.resetCollisions();
    this.handling.reset();
    this.speed = this.steer = 0;
    this.sprint = false;
    this.pos = [...(this.campus?.stops[0].pos ?? start)];
    this.mode = 'walk';
    this.yaw = this.campus?.stops[0].yaw ?? 2.88;
    this.pitch = 0;
    this.visit = this.nav = this.parked = null;
  }
  select(home: Home) {
    if (this.inside || this.visit) return;
    this.cancel();
    this.home = home;
  }
  go(p: Point) {
    if (this.mode === 'room') return this.nav!.goTo(...p);
    if (this.mode !== 'walk') return false;
    const route = detour(this.pos, p, (point) => this.walkable(point, false));
    if (route.length < 2) return false;
    this.cancel();
    this.path = route.slice(1);
    return true;
  }
  walk(fromCurb = false) {
    if (this.inside || this.visit) return;
    if (this.driving) this.vehicle();
    this.cancel();
    if (!fromCurb && this.arrived) {
      this.enter();
      return;
    }
    if (this.campus) {
      if (this.go(this.front.step)) this.trip = 'walk';
      return;
    }
    // From a courtyard the nearest sidewalk may be behind a row of buildings.
    const route = walkRoute(this.pos, this.front);
    // Once on a sidewalk the first waypoint can already be across town.
    const road = nearest(this.pos);
    const offset = Math.abs(this.pos[road.vertical ? 0 : 1] - center(road));
    const link =
      route.length > 1 && Math.abs(offset - 7.9) > 0.03
        ? detour(this.pos, route[1], (p) => this.walkable(p, false))
        : route.slice(0, 2);
    if (!link.length) return;
    this.path =
      link.length > 2 ? [...link.slice(0, -1), ...smooth(route.slice(1), 0.26)] : smooth(route, 0.26);
    this.path.shift();
    this.trip = 'walk';
    if (!this.path.length) this.land();
  }
  vehicle(guided = false) {
    if (this.inside || this.visit) return;
    this.cancel();
    this.clear();
    this.handling.reset();
    this.speed = this.steer = 0;
    this.sprint = false;
    const r = nearest(this.pos),
      u = station(r, this.pos);
    if (this.driving) {
      if (this.campus || (this.offRoad && !guided)) {
        // Step out where we stopped. Try each side before the bumpers.
        const [x, z] = this.pos;
        for (const [u, v] of [
          [-1.65, 0],
          [1.65, 0],
          [0, 2.8],
          [0, -2.8],
        ]) {
          const p: Point = [
            x + u * Math.cos(this.yaw) + v * Math.sin(this.yaw),
            z + u * Math.sin(this.yaw) - v * Math.cos(this.yaw),
          ];
          if (!this.walkable(p) || !this.sight(this.pos, p)) continue;
          this.parked = { p: this.pos, yaw: this.yaw };
          this.pos = p;
          this.pitch = 0;
          this.mode = 'walk';
          return;
        }
      }
      if (this.campus) {
        // On a narrow path the doors and bumpers may all be blocked.
        // Stow the car and leave the player in its clear centre.
        this.mode = 'walk';
        this.pitch = 0;
        this.parked = null;
        return;
      }
      const f = this.front,
        at = length(f.curb, this.pos) < 14;
      const side = at
        ? Math.sign(f.curb[r.vertical ? 0 : 1] - center(r))
        : Math.sign(this.pos[r.vertical ? 0 : 1] - center(r)) || 1;
      const cross = (a: number) => (r.vertical ? grid.crossZ(grid.indexZ(a)) : grid.crossX(grid.indexX(a)));
      // Pick a curb outside the crossing and a gap in the parked row.
      let atCurb = u;
      const parked = this.traffic.grid.parkingNear(grid.indexX(this.pos[0]), grid.indexZ(this.pos[1]));
      for (let i = 0; i < 130; i++) {
        const t = u + Math.ceil(i / 2) * (i % 2 ? -0.7 : 0.7);
        const p = position(r, t, 4.55 * side);
        if (Math.abs(t - cross(t)) > 11.6 && !parked.some((c) => length([c.x, c.z], p) < 5.1)) {
          this.parked = {
            p,
            yaw: r.vertical
              ? direction(true, r.index) > 0
                ? Math.PI
                : 0
              : (direction(false, r.index) * Math.PI) / 2,
          };
          break;
        }
      }
      if (Math.abs(u - cross(u)) < 7.9) atCurb = cross(u) + 7.9 * (Math.sign(u - cross(u)) || 1);
      this.pos = at ? f.curb : position(r, atCurb, 7.9 * side);
      this.mode = 'walk';
      this.pitch = 0.04;
      this.yaw = heading(this.pos, f.door);
    } else {
      const parked = this.parked;
      const here = parked && length(parked.p, this.pos) < 3 ? parked : { p: this.pos, yaw: this.yaw };
      if (this.campus) {
        // Try the parked orientation first. Fit the car to the available
        // space when the walker is standing immediately beside a wall.
        for (const delta of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
          const yaw = here.yaw + delta;
          for (const d of [0, 1.6, -1.6, 3, -3]) {
            const p: Point = [here.p[0] + Math.sin(yaw) * d, here.p[1] - Math.cos(yaw) * d];
            if (
              !this.campus.walkable(p) ||
              !this.sight(this.pos, p) ||
              this.traffic.pedestrians?.blocksCar(p, yaw) ||
              contact(p, yaw, this.traffic)
            )
              continue;
            this.pos = p;
            this.yaw = yaw;
            this.pitch = 0;
            this.mode = 'drive';
            this.parked = null;
            return;
          }
        }
        return;
      }
      const onPavement = Math.abs(this.pos[r.vertical ? 0 : 1] - center(r)) <= 8.45;
      if (!guided && (here === parked || !onPavement) && !contact(here.p, here.yaw, this.traffic)) {
        this.pos = here.p;
        this.yaw = here.yaw;
        this.pitch = 0;
        this.mode = 'drive';
        this.parked = null;
        return;
      }
      const v = direction(r.vertical, r.index);
      let p = position(r, u, lane(r) - center(r));
      const yaw = r.vertical ? (v > 0 ? Math.PI : 0) : (v * Math.PI) / 2;
      for (let i = 0; i < 20 && this.traffic.room(p, yaw, false, 0).distance === 0; i++)
        p = position(r, u - v * (i + 1), lane(r) - center(r));
      this.pos = p;
      this.yaw = yaw;
      this.pitch = 0;
      this.mode = 'drive';
      this.parked = null;
    }
  }
  drive() {
    if (this.visit || this.inside) return;
    if (this.campus) {
      if (!this.driving) this.vehicle();
      return;
    }
    // Explicit guidance starts in a clear travel lane. Free driving never
    // constrains the car to road geometry.
    if (this.driving && (this.offRoad || this.traffic.room(this.pos, this.yaw, false, 0).distance === 0))
      this.mode = 'walk';
    if (!this.driving) this.vehicle(true);
    this.cancel();
    this.clear();
    this.handling.reset();
    this.speed = Math.max(0, this.speed);
    this.steer = 0;
    const p = streetRoute(this.pos, this.front);
    // Rejoin the route ahead of the car, never by driving sideways to
    // the lane centre at the current station.
    if (p.length > 1 && length(p[0], this.pos) > 0.01) {
      const [a, b] = p;
      const k = Math.min(
        0.75,
        Math.max(8, this.speed, 5 * length(a, this.pos)) / Math.max(0.01, length(a, b)),
      );
      p[0] = [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
      p.unshift(this.pos);
    }
    this.path = smooth(p, 5.6);
    if (length(this.path[0], this.pos) < 0.1) this.path.shift();
    this.trip = 'drive';
    if (!this.path.length) this.park();
  }
  private park() {
    this.vehicle(true);
    this.walk(true);
  }
  private land() {
    this.cancel();
    this.speed = 0;
    if (this.arrived) this.face = 0.56;
  }
  private room() {
    this.visit = null;
    this.mode = 'room';
    this.nav = new Motion(this.home.plan);
  }
  enter() {
    if (!this.arrived) return;
    this.cancel();
    this.clear();
    this.speed = 0;
    this.sprint = false;
    this.visit = new Visit(this.home.floor, false, Math.max(0.32, this.distance));
    this.mode = 'visit';
  }
  // Walking parallel to a building or backing up to it shouldn't start a tour.
  // At a shared address give priority to the unit selected on the map.
  private approachDoor() {
    const match = (home: Home) => {
      const f = this.resolve(home);
      if (length(this.pos, f.door) > 2.15) return false;
      const dx = this.pos[0] - f.door[0],
        dz = this.pos[1] - f.door[1];
      const x = dx * Math.cos(f.yaw) - dz * Math.sin(f.yaw);
      const z = dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw);
      return (
        z > 0 &&
        Math.abs(x) < 0.82 &&
        Math.cos(this.yaw + f.yaw) > 0.68 &&
        Math.cos(this.yaw - heading(this.pos, f.door)) > 0.62 &&
        this.sight(this.pos, f.step)
      );
    };
    const home = match(this.home) ? this.home : this.homes.find(match);
    if (home) {
      if (home !== this.home) this.select(home);
      this.enter();
    }
  }
  private streetExit() {
    this.visit = null;
    this.nav = null;
    this.mode = 'walk';
    this.speed = 0;
    this.pos = this.front.step;
    this.yaw = heading(this.front.door, this.pos);
    this.pitch = 0;
    this.clear();
  }
  leave() {
    if (!this.inside) return;
    this.clear();
    this.cancel();
    this.visit = new Visit(this.home.floor, true, length(this.front.door, this.front.step));
    this.mode = 'visit';
  }
  skip() {
    if (!this.visit) return;
    if (this.visit.returning) this.streetExit();
    else this.room();
  }
  photo() {
    if (!this.inside) return;
    this.clear();
    this.cancel();
    if (this.mode === 'photo') this.mode = 'room';
    else {
      this.mode = 'photo';
      this.yaw = 0;
      this.pitch = 0;
    }
  }
  action() {
    if (this.visit) {
      this.skip();
      return;
    }
    if (this.inside) {
      this.leave();
      return;
    }
    if (this.path.length) {
      this.cancel();
      return;
    }
    if (this.campus) {
      if (this.arrived) this.enter();
      else this.toEntrance();
      return;
    }
    if (this.driving && this.distance < 14) {
      this.park();
      return;
    }
    if (this.driving || this.distance > 110) this.drive();
    else this.walk();
  }
  toEntrance() {
    if (!this.campus || this.inside || this.visit) return;
    this.explore(this.front.step, heading(this.front.step, this.front.door));
  }
  private walkable(p: Point, checkTraffic = true) {
    const [x, z] = p,
      ix = grid.indexX(x),
      iz = grid.indexZ(z),
      dx = Math.abs(grid.crossX(ix) - x),
      dz = Math.abs(grid.crossZ(iz) - z);
    if (checkTraffic && this.traffic.blocksStep(p)) return false;
    if (this.parked) {
      const { p, yaw } = this.parked,
        u = x - p[0],
        v = z - p[1];
      if (
        Math.abs(u * Math.sin(yaw) - v * Math.cos(yaw)) < 2.48 &&
        Math.abs(u * Math.cos(yaw) + v * Math.sin(yaw)) < 1.32
      )
        return false;
    }
    if (this.campus) return this.campus.walkable(p);
    if (blocked(x, z) || outsideBlocked(x, z)) return false;
    if (Math.min(dx, dz) > 7.5) return true;
    const fx = grid.fixturesNear(ix, iz);
    if (
      this.traffic.grid.parkingNear(ix, iz).some((c) => {
        const vertical = c.yaw === Math.PI || c.yaw === 0;
        return (
          Math.abs(c.x - x) < (vertical ? 1 : 2.4) + 0.25 && Math.abs(c.z - z) < (vertical ? 2.4 : 1) + 0.25
        );
      })
    )
      return false;
    if (
      fx.trees.some((t) => length(p, t) < 0.44) ||
      fx.lamps.some((t) => length(p, t) < 0.33) ||
      fx.hydrants.some((t) => length(p, t) < 0.35) ||
      Math.hypot(dx - 6.55, dz - 6.55) < 0.41
    )
      return false;
    return true;
  }
  // Give the right lane time to yield before crossing it to turn.
  private get turning() {
    if (!this.auto) return Math.abs(this.steer) > 0.025;
    for (const point of this.path) {
      const d = length(this.pos, point);
      if (d > 28) return false;
      if (d > 0.001 && Math.sin(heading(this.pos, point) - this.yaw) > 0.12) return true;
    }
    return false;
  }

  private guidedLimit(yaw: number) {
    this.assist = '';
    this.waiting = false;
    let limit = Infinity;
    const brake = (distance: number, reason: string) => {
      // Plan for 5.5 m/s² service braking and a small standstill gap.
      const cap = Math.sqrt(Math.max(0, 11 * (distance - 0.02)));
      if (cap >= limit) return;
      limit = cap;
      if (cap < Math.abs(this.speed) + 0.15) this.assist = reason;
    };
    const { distance, moving } = this.traffic.room(this.pos, yaw);
    if (distance < 25) brake(Math.max(0, distance - 0.22), moving ? 'Yielding to traffic' : 'Obstacle ahead');
    // Straight roads need no speed change at junctions. Guided trips slow for
    // the next curve in the route, and yield to other vehicles.
    if (this.path.length > 1) {
      const bend = Math.max(0, length(this.pos, this.path[0]) - 1.2);
      limit = Math.min(limit, Math.sqrt(36 + 11 * bend));
    }
    if (this.traffic.crossingGap < Infinity) brake(this.traffic.crossingGap, 'Yielding to traffic');
    this.waiting = limit === 0;
    return { limit, distance, moving };
  }

  // When taking over beside parked cars, the front or rear corner can be
  // too close to turn in place. Ease out toward the open lane before
  // resuming steering. Never move through a car occupying that gap.
  private pullOut(fromSpeed = this.speed) {
    const road = nearest(this.pos);
    const axis = road.vertical ? 0 : 1;
    const gap = lane(road) - this.pos[axis];
    if (Math.abs(gap) < 0.05) return false;
    const p: Point = [...this.pos];
    const speed = approach(fromSpeed, 1.2, 6);
    p[axis] += clamp(gap, -speed * dt, speed * dt);
    if (this.traffic.room(p, this.yaw, false, 0).distance === 0) return false;
    this.pos = p;
    this.speed = speed;
    this.waiting = false;
    this.assist = 'Rejoining lane';
    this.merging = true;
    return true;
  }

  // After a spin, a stopped car beside us may be waiting for the same
  // space we need to turn. Straighten up and leave its lane clear first.
  private makeSpace() {
    if (!this.passing) {
      this.stalled = this.speed < 0.2 ? this.stalled + dt : 0;
      if (this.stalled < 1.1) return false;
      this.passing = this.traffic.cars.find(
        (c) => c.speed < 0.2 && Math.hypot(c.x - this.pos[0], c.z - this.pos[1]) < 5.6,
      );
    }
    const car = this.passing;
    if (!car) return false;
    this.stalled += dt;
    if (this.stalled > 5 || Math.hypot(car.x - this.pos[0], car.z - this.pos[1]) > 6) {
      this.passing = undefined;
      this.stalled = 0;
      return false;
    }
    const vertical = car.street === 'Exeter';
    const axis = vertical ? 0 : 1;
    const gap = this.pos[axis] - (vertical ? car.x : car.z);
    const heading = vertical ? 0 : Math.PI / 2;
    const parallel = heading + Math.round((this.yaw - heading) / Math.PI) * Math.PI;
    const yaw = approach(this.yaw, parallel, 1);
    const p: Point = [...this.pos];
    if (Math.abs(gap) < 3) p[axis] += (Math.sign(gap) || 1) * dt;
    const safe = pivot(p, yaw, this.traffic);
    if (!safe) return false;
    this.yaw = yaw;
    this.pos = safe;
    this.speed = 0;
    this.assist = 'Making space';
    return true;
  }

  private follow() {
    if (this.driving && this.makeSpace()) return;
    if (this.merging) {
      if (this.pullOut()) return;
      this.drive();
      return;
    }
    const next = this.path[0],
      d = length(this.pos, next),
      drive = this.driving;
    const target = heading(this.pos, next);
    const yaw = drive
      ? this.yaw + clamp(turn(this.yaw, target, 0.19) - this.yaw, -0.043, 0.043)
      : turn(this.yaw, target, 0.12);
    this.pitch = approach(this.pitch, drive ? 0 : -0.022, 0.55);
    const [x, z] = this.pos;
    const road = drive ? this.guidedLimit(yaw) : null;
    const max = road ? Math.min(14, road.limit) : this.walkingFast ? 6.5 : 2.85;
    const speed = Math.min(
      max,
      Math.sqrt(11 * (drive ? this.remaining : this.path.length === 1 ? d : Infinity)),
    );
    const initialSpeed = this.speed;
    this.speed = approach(this.speed, speed, drive ? (this.speed > speed ? 10 : 5.8) : 7);
    const t = d < 0.001 ? 1 : Math.min(1, (dt * this.speed) / d);
    const p: Point = [x + (next[0] - x) * t, z + (next[1] - z) * t];
    if (road) {
      const room = this.traffic.room(p, yaw, false, 0);
      if (max === 0 && road.distance <= 0.24 && !road.moving && this.pullOut(initialSpeed)) return;
      if (room.distance === 0) {
        if (!room.moving && this.pullOut(initialSpeed)) return;
        const adjustment = clamp(yaw - this.yaw, -0.016, 0.016);
        if (Math.abs(adjustment) > 1e-5) {
          const safe = pivot(this.pos, this.yaw + adjustment, this.traffic);
          if (safe) {
            this.yaw += adjustment;
            this.pos = safe;
            this.speed = approach(initialSpeed, 0, 9);
            this.assist = 'Rejoining lane';
            return;
          }
        }
        this.assist = room.moving ? 'Yielding to traffic' : 'Obstacle ahead';
        this.waiting = true;
        this.speed = approach(initialSpeed, 0, 10);
        return;
      }
    }
    this.yaw = yaw;
    if (!drive) {
      this.waiting = this.traffic.blocksStep(p);
      if (this.waiting) {
        this.speed = 0;
        return;
      }
      if (!this.walkable(p, false)) {
        this.cancel();
        this.speed = 0;
        return;
      }
    }
    this.pos = p;
    if (t === 1) {
      this.path.shift();
      if (!this.path.length) {
        if (drive) this.park();
        else if (this.trip) this.land();
        else this.speed = 0;
      }
    }
  }
  advance() {
    this.traffic.parkedPlayer = this.parked;
    const i = this.input,
      k = (code: string) => Number(i.keys.has(code));
    if (this.visit) {
      this.visit.advance(dt);
      if (this.visit.streetDepth > -12)
        this.traffic.advance(dt, { x: this.pos[0], z: this.pos[1], radius: 0.28 });
      if (this.visit.done) this.skip();
      return;
    }
    if (this.mode === 'room') {
      this.nav!.advance(i, 'walk', this.walkingFast ? 3.8 : 1.7);
      return;
    }
    const f = clamp(k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') - i.stick[1], -1, 1);
    const side = clamp(k('KeyD') - k('KeyA') + i.stick[0], -1, 1);
    const spin = k('ArrowRight') - k('ArrowLeft'),
      drive = this.driving;
    if (this.mode === 'photo') {
      this.yaw += i.turn + (spin + side) * dt * 1.5;
      this.pitch = clamp(this.pitch + i.tilt + f * dt, -1.5, 1.5);
      i.turn = i.tilt = 0;
      return;
    }
    if (drive) this.traffic.drive(dt, this.pos, this.yaw, this.turning, this.speed);
    else this.traffic.advance(dt, { x: this.pos[0], z: this.pos[1], radius: 0.28 });
    if (f || side || spin || k('Space')) this.cancel();
    if (this.path.length) {
      i.turn = i.tilt = 0;
      this.follow();
      return;
    }
    if (this.face > 0) {
      this.yaw = turn(this.yaw, heading(this.pos, this.front.door), 0.17);
      this.pitch = approach(this.pitch, 0, 0.6);
      if ((this.face -= dt) <= 0) this.enter();
      return;
    }
    this.waiting = false;
    this.pitch = clamp(
      this.pitch + i.tilt,
      drive ? -0.32 : this.thirdPerson ? -0.78 : -1.35,
      drive ? 0.26 : this.thirdPerson ? 0.35 : 1.35,
    );
    const look = i.turn;
    i.turn = i.tilt = 0;
    if (drive) {
      const input = clamp(side + spin, -1, 1);
      const lock = Math.min(0.54, Math.atan((2.55 * 9) / Math.max(1, this.speed ** 2)));
      this.steer += (-input * lock - this.steer) * 0.17;
      if (Math.abs(this.steer) < 1e-4) this.steer = 0;
      const target = f * (f > 0 ? 15 - 8 * Math.abs(input) : 4);
      const car = this.handling.advance(
        this.traffic,
        this.pos,
        this.yaw,
        this.speed,
        this.steer,
        target,
        !!k('Space'),
      );
      this.pos = car.pos;
      this.yaw = car.yaw;
      this.speed = car.speed;
    } else {
      const [x, z] = this.pos;
      this.yaw += look + spin * dt * 1.84;
      if (f > 0.2 && Math.abs(side) < f) {
        this.approachDoor();
        if (this.visit) return;
      }
      const v = ((this.walkingFast ? 6.5 : 2.55) * dt) / Math.max(1, Math.hypot(side, f)),
        c = Math.cos(this.yaw),
        s = Math.sin(this.yaw);
      const u = x + (s * f + c * side) * v,
        w = z + (s * side - c * f) * v;
      if (this.walkable([u, w])) this.pos = [u, w];
      else if (this.walkable([x, w])) this.pos = [x, w];
      else if (this.walkable([u, z])) this.pos = [u, z];
      this.speed = length(this.pos, [x, z]) / dt;
    }
  }
}
