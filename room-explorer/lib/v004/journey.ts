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
import { Handling, pivot } from './handling';
import { Visit } from './visit';

const approach = (a: number, b: number, rate: number) => a + clamp(b - a, -rate * dt, rate * dt);
const turn = (a: number, b: number, k: number) => a + k * Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const start: Point = [-8.58, -6.55];
export type Mode = 'walk' | 'drive' | 'visit' | 'room' | 'photo';
export class Journey {
  readonly traffic = new TrafficSimulation();
  readonly input = newInput();
  private readonly handling = new Handling();
  get impact() {
    return this.handling.impact;
  }
  get contactImpulse() {
    return this.handling.impulse;
  }
  get roadSpeed() {
    return Math.hypot(this.speed, this.handling.slide);
  }
  mode: Mode = 'walk';
  pos: Point = [...start];
  yaw = 2.54;
  pitch = 0.145;
  speed = 0;
  steer = 0;
  sprint = false;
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
  constructor(public home: Home) {}
  get front() {
    return frontOf(this.home);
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
    return this.distance < 3.6 && this.mode === 'walk' && openLine(this.pos, this.front.step);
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
    return roadName(nearest(this.pos));
  }
  get preview() {
    if (this.path.length) return [this.pos, ...this.path];
    if (this.arrived || this.inside || this.visit) return [];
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
    if (this.arrived || (this.driving && this.distance < 14)) return this.distance;
    return tripLength(this.preview);
  }
  get hint() {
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
    this.pos = [...start];
    this.mode = 'walk';
    this.yaw = 2.54;
    this.pitch = 0.145;
    this.visit = this.nav = this.parked = null;
  }
  select(home: Home) {
    if (this.inside || this.visit) return;
    this.cancel();
    this.home = home;
  }
  go(p: Point) {
    if (this.mode === 'room') return this.nav!.goTo(...p);
    if (this.mode !== 'walk' || length(this.pos, p) > 80 || !openLine(this.pos, p)) return false;
    this.cancel();
    this.path = [p];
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
    this.path = smooth(walkRoute(this.pos, this.front), 0.26);
    this.path.shift();
    this.trip = 'walk';
    if (!this.path.length) this.land();
  }
  vehicle() {
    if (this.inside || this.visit) return;
    this.cancel();
    this.clear();
    this.handling.reset();
    this.speed = this.steer = 0;
    this.sprint = false;
    const r = nearest(this.pos),
      u = station(r, this.pos);
    if (this.driving) {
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
    if (!this.driving) this.vehicle();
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
    this.vehicle();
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
      const f = frontOf(home);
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
        openLine(this.pos, f.step)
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
    if (this.driving && this.distance < 14) {
      this.park();
      return;
    }
    if (this.driving || this.distance > 110) this.drive();
    else this.walk();
  }
  private walkable(p: Point) {
    const [x, z] = p,
      ix = grid.indexX(x),
      iz = grid.indexZ(z),
      dx = Math.abs(grid.crossX(ix) - x),
      dz = Math.abs(grid.crossZ(iz) - z);
    if (this.traffic.blocked(x, z, 0.25)) return false;
    if (blocked(x, z) || outsideBlocked(x, z)) return false;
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
      this.waiting = this.traffic.blocked(...p, 0.25);
      if (this.waiting) {
        this.speed = 0;
        return;
      }
      if (blocked(...p) || outsideBlocked(...p)) {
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
    this.pitch = clamp(this.pitch + i.tilt, drive ? -0.32 : -1.35, drive ? 0.26 : 1.35);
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
