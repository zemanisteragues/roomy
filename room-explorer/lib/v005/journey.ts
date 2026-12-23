import { isCity } from '../v006/isCity';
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
import {
  approachPoint,
  doorDepth,
  doorways,
  EXIT,
  facesDoor,
  sill,
  throughDoor,
  walkBoundary,
  type Passage,
} from '../v007/suite';
import { garage } from '../v007/vehicle';
import { steerWheel } from '../v007/dynamics';
import { lookDown, lookUp } from '../v007/walkCamera';
import { RoadSupport } from '../v008/support';
import { BostonDrive, steering } from '../v008/drive';
import { WaterDrive } from '../v008/water';
import { WalkVisit } from '../v007/lift';
import { Visit } from '../v004/visit';

const approach = (a: number, b: number, rate: number) => a + clamp(b - a, -rate * dt, rate * dt);
const turn = (a: number, b: number, k: number) => a + k * Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const start: Point = [-8.28, -7.55];
export type Mode = 'walk' | 'drive' | 'visit' | 'room' | 'photo';
export class Journey {
  readonly traffic: TrafficSimulation;
  readonly input = newInput();
  private readonly handling: Handling;
  private readonly dynamics?: BostonDrive;
  get suspensionRoad() {
    return this.dynamics?.road;
  }
  get airborne() {
    return this.suspensionRoad?.airborne ?? false;
  }
  get landingSpeed() {
    return this.suspensionRoad?.landingSpeed ?? 0;
  }
  get wheelLoad() {
    return this.dynamics?.loads;
  }
  private readonly water?: WaterDrive;
  get immersion() {
    return this.water?.hit;
  }
  recover() {
    if (!this.immersion || !this.water) return;
    const safe = this.water.landing(this);
    if (!safe) return this.reset();
    this.water.reset();
    this.clear();
    this.cancel();
    this.handling.reset();
    this.speed = this.steer = this.pitch = 0;
    this.pos = safe.pos;
    this.yaw = safe.yaw;
    if (isCity(this.campus)) this.campus.decks?.track(this.pos);
  }
  get yielding() {
    return this.driving && this.handling.yielding;
  }
  get impact() {
    return this.handling.impact;
  }
  get soundImpact() {
    const hit = this.impact;
    const landing = this.suspensionRoad?.landing;
    if (landing && (!hit || hit.time > 0.24)) return landing;
    return hit ? { ...hit, kind: hit.kind === 'solid' ? ('curb' as const) : hit.kind } : null;
  }
  get contactImpulse() {
    return this.handling.impulse;
  }
  get driftAngle() {
    return (
      clamp(Math.atan2(this.handling.slide, Math.max(3, this.speed)), -0.65, 0.65) *
      clamp(this.speed / 3, 0, 1)
    );
  }
  get lateralAcceleration() {
    return this.handling.drivetrain.lateral;
  }
  get longitudinalAcceleration() {
    return this.handling.drivetrain.longitudinal;
  }
  get tireSlip() {
    return this.handling.drivetrain.slip;
  }
  get handbrake() {
    return this.handling.drivetrain.handbrake;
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
  walkZoom = 1;
  walkShoulder = 1;
  sprint = false;
  get offRoad() {
    if (this.campus) return this.campus.offRoad(this.pos);
    const road = nearest(this.pos);
    return Math.abs(this.pos[road.vertical ? 0 : 1] - center(road)) > 6;
  }
  camera() {
    if (this.mode !== 'walk') return;
    this.thirdPerson = !this.thirdPerson;
    if (!isCity(this.campus) || !this.campus.v007) this.pitch = 0;
  }
  // The map can target a facade, a parked car or a road sign. Show the
  // actual landing spot before the player confirms the move.
  landing(p: Point): Point {
    if (isCity(this.campus) && this.campus.decks) {
      const at = this.campus.decks.project(...p);
      if (at?.ramp && at.dist < 4) return p;
    }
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
    if (this.immersion && destination === this.pos) return;
    const parked = isCity(this.campus) && this.campus.v007 ? this.parked : null;
    this.reset();
    this.parked = parked;
    this.pos = destination;
    if (isCity(this.campus)) this.campus.decks?.track(destination, true);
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
    this.water?.reset();
    this.clear();
    this.handling.reset();
    this.pos = [...this.front.step];
    if (!isCity(this.campus) || !this.campus.v007) this.parked = null;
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
    if (isCity(campus) && campus.v008) {
      this.water = new WaterDrive(campus);
      this.dynamics = new BostonDrive(
        new RoadSupport(
          (x, z) => this.ground(x, z),
          (x, z) => !campus.decks?.upper && campus.clearOfRoad(x, z, 2),
          (x, z) => (campus.decks?.upper ? campus.decks.height(x, z) : campus.ground(x, z)),
        ),
      );
    }
    this.handling = new Handling(this.dynamics);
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
    if (isCity(this.campus) && this.campus.decks) return this.campus.decks.playerGround(x, z);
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
    this.doorTarget = null;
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
    this.water?.reset();
    this.nav?.dispose();
    if (this.home.layout && this.roomIndex)
      this.home = { ...this.home, plan: this.home.layout.rooms[0].plan };
    this.roomIndex = 0;
    this.portals = [];
    this.clear();
    this.cancel();
    this.rate = 1;
    this.traffic.resetCollisions();
    this.handling.reset();
    this.speed = this.steer = 0;
    this.sprint = false;
    this.pos = [...(this.campus?.stops[0].pos ?? start)];
    if (isCity(this.campus)) this.campus.decks?.track(this.pos);
    this.mode = 'walk';
    this.yaw = this.campus?.stops[0].yaw ?? 2.88;
    this.pitch = 0;
    this.visit = this.nav = this.parked = null;
  }
  select(home: Home) {
    if (this.inside || this.visit) return;
    this.cancel();
    if (home.id !== this.home.id || home.layout !== this.home.layout) this.adjusted.clear();
    this.home = home;
  }
  go(p: Point) {
    if (this.mode === 'room') {
      this.doorTarget = null;
      return this.nav!.goTo(...p);
    }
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
    if (this.inside || this.visit || this.immersion || this.airborne) return;
    if (this.water && this.driving && !this.campus!.onLand(...this.pos)) return;
    this.water?.reset();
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
            this.suspensionRoad?.sample(this.pos, this.yaw, 0);
            this.water?.observe(this, 0, 0);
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
  roomIndex = 0;
  windowVisible = false;
  private windowTicks = 0;
  portals: Passage[] = [];
  private adjusted = new Map<number, Motion['plan']>();
  doorTarget: Passage | null = null;
  private doorTime = 0;
  private doorPlan?: Motion['plan'];
  private room() {
    this.visit = null;
    this.prepareRoom(0);
    this.mode = 'room';
    this.yaw = this.pitch = 0;
  }
  switchRoom(index: number, fromDoor?: Passage) {
    if (!this.inside || (!this.home.layout?.rooms[index] && index !== 0)) return;
    this.prepareRoom(index, fromDoor);
    this.mode = 'room';
    this.yaw = this.pitch = 0;
  }
  private prepareRoom(index: number, fromDoor?: Passage, preserveInput = false) {
    const layout = this.home.layout;
    const pin = layout?.rooms[index];
    const previous = this.nav;
    this.cancel();
    if (!fromDoor && !preserveInput) this.clear();
    previous?.dispose();
    this.roomIndex = index;
    if (pin) this.home = { ...this.home, plan: pin.plan };
    this.nav = new Motion(this.adjusted.get(index) ?? this.home.plan);
    this.refreshDoors(true);
    if (previous && fromDoor?.next) {
      const { rotation, x, z } = throughDoor(fromDoor, fromDoor.next.entry, previous.pose);
      this.nav.continueFrom(previous, rotation, x, z);
    }
  }
  refreshDoors(force = false) {
    if (!this.nav || (!force && this.nav.plan === this.doorPlan)) return;
    this.doorPlan = this.nav.plan;
    this.adjusted.set(this.roomIndex, this.nav.plan);
    const layout = this.home.layout;
    const exit =
      isCity(this.campus) && this.campus.v007 && !this.home.venue
        ? this.home.floor > 1
          ? 'Elevator'
          : 'Outside'
        : undefined;
    const doorsAt = (index: number, nav: Motion) =>
      doorways(layout, index, nav, index === 0 ? exit : undefined);
    this.doorTarget = null;
    this.portals = doorsAt(this.roomIndex, this.nav).flatMap((p): Passage[] => {
      if (p.to === EXIT || !layout) return [p];
      const plan = this.adjusted.get(p.to) ?? layout.rooms[p.to].plan;
      const other = new Motion(plan);
      const doors = doorsAt(p.to, other);
      other.dispose();
      const entry = doors.find((q) => q.to === this.roomIndex);
      // A one-way opening would lead into a solid wall. Keep the floor
      // plan shortcut available for a room without a usable return wall.
      return entry ? [{ ...p, next: { plan, doors, entry } }] : [];
    });
    const links = this.portals.filter((p) => p.next);
    this.nav.setBoundary(links.length ? walkBoundary(this.nav.plan, links) : this.nav.plan.boundary);
  }
  get openDoor() {
    if (this.mode !== 'room' || !this.nav) return;
    const pose = this.nav.pose;
    // Keep a straddled doorway open in either direction, even when looking
    // away or backing through it. Only one adjoining room is drawn at once.
    let nearest: Passage | undefined,
      distance = 1.12;
    for (const p of this.portals) {
      if (!p.next) continue;
      const d = Math.hypot(pose.x - p.x, pose.z - p.z);
      if (d < distance) {
        nearest = p;
        distance = d;
      }
    }
    if (nearest) return nearest;
    if (this.doorTarget?.next) return this.doorTarget;
    return this.portals.find((p) => p.next && facesDoor(p, pose, 2.4));
  }
  nearPortal(limit = 1.6) {
    if (this.mode !== 'room' || !this.nav) return;
    const pose = this.nav.pose;
    return this.portals.find((p) => facesDoor(p, pose, limit));
  }
  useDoor(door: Passage) {
    if (this.mode !== 'room' || !this.nav || !this.portals.includes(door)) return false;
    if (door === this.doorTarget) return true;
    this.cancel();
    if (!this.nav.goTo(...approachPoint(door, door.next ? -sill : 0.4))) return false;
    this.doorTarget = door;
    this.doorTime = 0;
    return true;
  }
  get manualVisit() {
    return this.visit instanceof WalkVisit ? this.visit : null;
  }
  private beginVisit(returning: boolean, distance: number, exit?: Passage) {
    const manual = isCity(this.campus) && this.campus.v007 && this.home.floor > 1;
    this.cancel();
    if (!manual || (returning && !exit)) this.clear();
    if (manual) {
      // Prepare the apartment while on the ground so the hall can look
      // through its actual entrance before the player steps inside.
      const visit = new WalkVisit(this.home.floor, returning, distance);
      if (exit && this.nav) {
        const { x, z, yaw, pitch } = this.nav.pose;
        visit.fromApartment(
          doorDepth(exit, this.nav.pose),
          (x - exit.x) * Math.cos(exit.yaw) + (z - exit.z) * Math.sin(exit.yaw),
          exit.yaw - yaw,
          pitch,
        );
      } else {
        this.prepareRoom(0, undefined, true);
        if (returning) visit.fromApartment(-0.85, 0, 0, 0);
      }
      this.visit = visit;
    } else this.visit = new Visit(this.home.floor, returning, distance);
    this.mode = 'visit';
  }
  landingPose(v: WalkVisit) {
    const exit = this.portals.find((p) => p.to === EXIT);
    const { spawn, heading } = this.home.plan;
    const yaw = exit ? exit.yaw + Math.PI : heading;
    const [x, z] = exit ? approachPoint(exit, 0.48) : spawn;
    const offset = clamp(v.camera.x, -0.24, 0.24);
    const back = 0.48 - v.roomDepth;
    return {
      x: x - Math.sin(yaw) * back - Math.cos(yaw) * offset,
      z: z + Math.cos(yaw) * back - Math.sin(yaw) * offset,
      yaw: yaw + Math.PI - v.camera.yaw,
      pitch: v.camera.pitch,
    };
  }
  enter() {
    if (!this.arrived) return;
    this.speed = 0;
    this.sprint = false;
    this.beginVisit(false, Math.max(0.32, this.distance));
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
    if (this.home.layout) this.home = { ...this.home, plan: this.home.layout.rooms[0].plan };
    this.roomIndex = 0;
    this.portals = [];
    this.speed = 0;
    this.pos = this.front.step;
    this.yaw = heading(this.front.door, this.pos);
    this.pitch = 0;
    this.clear();
  }
  leave(exit?: Passage) {
    if (!this.inside) return;
    this.beginVisit(true, length(this.front.door, this.front.step), exit);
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
      if (this.manualVisit) this.manualVisit.activate();
      else this.skip();
      return;
    }
    if (this.inside) {
      if (this.home.layout || (isCity(this.campus) && this.campus.v007 && !this.home.venue)) {
        if (this.mode === 'photo') return this.photo();
        const door = this.nearPortal(5);
        if (door) this.useDoor(door);
      } else this.leave();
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
    if (isCity(this.campus) && this.campus.decks) {
      const deck = this.campus.decks;
      if (!deck.footpath(p)) return false;
      if (deck.upper && deck.over(...p)) return true;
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
    if (isCity(this.campus)) this.campus.decks?.track(this.pos);
    this.traffic.parkedPlayer = this.parked;
    const i = this.input,
      k = (code: string) => Number(i.keys.has(code));
    if (this.visit) {
      const manual = this.manualVisit;
      if (manual) manual.walk(i, dt, this.walkingFast);
      else this.visit.advance(dt);
      if (this.visit.streetDepth > -12)
        this.traffic.advance(dt, { x: this.pos[0], z: this.pos[1], radius: 0.28 });
      if (manual?.destination === 'street') {
        this.streetExit();
        this.yaw = -this.front.yaw - manual.camera.yaw;
        this.pitch = manual.camera.pitch;
      } else if (manual?.destination === 'room') {
        this.visit = null;
        this.mode = 'room';
        const pose = this.landingPose(manual);
        if (this.nav!.isFree(pose.x, pose.z)) Object.assign(this.nav!.pose, pose);
        else this.nav!.reset();
      } else if (this.visit.done) this.skip();
      return;
    }
    if (this.mode === 'room') {
      // A visible window keeps the street simulation alive at 30 Hz. No
      // background catch-up on returning from a panorama or looking away.
      if (this.windowVisible && ++this.windowTicks === 2) {
        this.windowTicks = 0;
        this.traffic.advance(2 * dt, { x: this.pos[0], z: this.pos[1], radius: 0 });
      }
      const nav = this.nav!;
      // Manual input always wins over a queued tap, even on the last step.
      if (
        this.doorTarget &&
        ((i.keys.size && [...i.keys].some((key) => !key.startsWith('Shift'))) ||
          Math.hypot(...i.stick) > 0.08 ||
          Math.hypot(i.turn, i.tilt) > 0.012)
      )
        this.cancel();
      nav.advance(i, 'walk', this.walkingFast ? 3.8 : 1.7);
      const target = this.doorTarget;
      const crossing = this.portals.find(
        (p) =>
          p.next &&
          doorDepth(p, nav.pose) <= -sill / 2 &&
          Math.hypot(nav.pose.x - p.x, nav.pose.z - p.z) < 0.5,
      );
      if (crossing?.next) {
        this.switchRoom(crossing.to, crossing);
        if (target === crossing) this.nav!.goTo(...approachPoint(crossing.next.entry, 0.52));
        return;
      }
      if (target) {
        this.doorTime += dt;
        const pose = nav.pose;
        const distance = Math.hypot(pose.x - target.x, pose.z - target.z);
        if (distance < 0.86) pose.yaw = turn(pose.yaw, target.yaw, 0.16);
        if (!nav.route.length) {
          if (target.next || distance > 0.55) this.cancel();
          else if (this.doorTime > 0.4 && Math.cos(pose.yaw - target.yaw) > 0.96) this.leave(target);
        }
        return;
      }
      const through = this.nearPortal(0.46);
      if (through?.to === EXIT && (k('KeyW') || k('ArrowUp') || i.stick[1] < -0.2)) this.leave(through);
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
    if (this.immersion) {
      this.water!.advance(this);
      return;
    }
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
    const modern = isCity(this.campus) && !!this.campus.v007;
    this.pitch = clamp(
      this.pitch + i.tilt,
      drive ? -0.32 : modern ? lookDown : this.thirdPerson ? -0.78 : -1.35,
      drive ? 0.26 : modern ? lookUp : this.thirdPerson ? 0.35 : 1.35,
    );
    const look = i.turn;
    i.turn = i.tilt = 0;
    if (drive) {
      const input = clamp(side + spin, -1, 1);
      let grade = 0;
      if (this.dynamics) {
        this.steer = steering(this.steer, input, this.speed, garage().vehicle);
        grade = this.dynamics.road.grade;
      } else if (modern) {
        const vehicle = garage().vehicle;
        this.steer = steerWheel(this.steer, input, this.speed, vehicle);
        const [x, z] = this.pos;
        const dx = 1.35 * Math.sin(this.yaw),
          dz = -1.35 * Math.cos(this.yaw);
        grade = (this.ground(x + dx, z + dz) - this.ground(x - dx, z - dz)) / 2.7;
      } else {
        const lock = Math.min(0.54, Math.atan((2.55 * 9) / Math.max(1, this.speed ** 2)));
        this.steer += (-input * lock - this.steer) * 0.17;
        if (Math.abs(this.steer) < 1e-4) this.steer = 0;
      }
      const target = f * (f > 0 ? (modern ? 15 : 15 - 8 * Math.abs(input)) : 4);
      const car = this.handling.advance(
        this.traffic,
        this.pos,
        this.yaw,
        this.speed,
        this.steer,
        target,
        !!k('Space'),
        modern && !!(k('ShiftLeft') || k('ShiftRight') || k('Handbrake')),
        grade,
        modern && !this.dynamics && this.offRoad,
      );
      this.pos = car.pos;
      this.yaw = car.yaw;
      this.speed = car.speed;
      this.suspensionRoad?.sample(this.pos, this.yaw, this.roadSpeed);
      if (this.water) {
        this.water.observe(this, this.handling.slide, this.handling.spin);
        if (this.immersion) {
          this.cancel();
          this.clear();
          this.handling.reset();
          this.steer = 0;
        }
      }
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
