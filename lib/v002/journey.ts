import { clamp, newInput, step, type Point, type Input } from '../navigation';
import type { Plan } from '../v001/types';
import { Motion } from '../v001/motion';
import { TrafficSimulation } from './traffic';
import { apartmentDoor, entry, highFloor, makeSite, limit, curb, parking, groundLevel } from './site';

export type Place = 'street' | 'lobby' | 'lift' | 'hall' | 'apartment';
type Trip = 'idle' | 'centering' | 'closing' | 'moving' | 'opening';
const easing = (v: number) => v * v * (3 - 2 * v);
const toward = (v: number, target: number, speed: number) => v + clamp(target - v, -speed, speed);
const turn = (yaw: number, target: number, k: number) =>
  yaw + Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw)) * k;

export class Journey {
  readonly input: Input = newInput();
  readonly traffic: TrafficSimulation;
  readonly ride = { entry: 0, lift: 0, unit: 0, height: 0, floor: 1 };
  readonly nav: Motion;
  private sites: [Plan, Plan];
  private from = 0;
  private elapsed = 0;
  private boarding = { yaw: 0, pitch: 0, time: 0, duration: 0 };
  private face = 0;
  private rest = 0;
  private braking = false;
  private destination: Point | null = null;
  protected carYaw = 0;
  protected carSpeed = 0;
  protected steer = 0;
  driving = false;
  guided = false;
  returning = false;
  upper = false;
  trip: Trip = 'idle';
  waiting = false;
  constructor(room: Plan, nav?: Motion, traffic = new TrafficSimulation()) {
    this.sites = [nav?.plan ?? makeSite(room, false), makeSite(room, true)];
    this.traffic = traffic;
    this.nav = nav ?? new Motion(this.sites[0]);
    this.reset();
  }
  get pose() {
    return this.nav.pose;
  }
  get place(): Place {
    const { x } = this.pose;
    if (this.driving || (!this.upper && Math.abs(this.pose.z - 24) > 5)) return 'street';
    if (this.trip !== 'idle' || x > 21.44) return 'lift';
    if (this.upper) return x < apartmentDoor ? 'apartment' : 'hall';
    return x < entry[0] ? 'street' : 'lobby';
  }
  get level() {
    return this.place === 'street' ? groundLevel(this.pose.x, this.pose.z) : 0.14 + this.ride.height;
  }
  get route() {
    return this.nav.route;
  }
  get car() {
    return { speed: this.carSpeed / 6.4, steering: this.steer };
  }
  get action() {
    if (this.driving) return 'Park & walk';
    if (this.trip !== 'idle') return this.from ? 'Going down' : 'Going up';
    if (this.place === 'lift') return this.upper ? 'Ride to lobby' : 'Ride to floor 7';
    if (this.place === 'street') return 'Walk to lobby';
    if (this.place === 'lobby') return this.returning ? 'Exit building' : 'Enter elevator';
    if (this.place === 'hall') return this.returning ? 'Enter elevator' : 'Enter apartment';
    return 'Return to elevator';
  }
  reset() {
    this.driving = this.returning = this.upper = this.guided = this.waiting = false;
    this.trip = 'idle';
    this.carSpeed = this.steer = this.elapsed = this.face = this.rest = 0;
    this.destination = null;
    Object.assign(this.ride, { entry: 0, lift: 0, unit: 0, height: 0, floor: 1 });
    Object.assign(this.input, newInput());
    this.nav.updatePlan(this.sites[0]);
    this.nav.reset();
    this.pose.pitch = 0.165;
  }
  cancel() {
    this.guided = false;
    this.destination = null;
    this.face = this.rest = 0;
    this.nav.cancel();
  }
  go(x: number, z: number) {
    if (this.trip !== 'idle' || this.driving) return false;
    this.cancel();
    return this.nav.goTo(x, z);
  }
  private walk(x: number, z: number) {
    this.rest = 0;
    this.destination = [x, z];
    if (this.place === 'street' && x === 13.2 && this.approachLobby()) {
      this.route.push([x, z]);
      return;
    }
    if (!this.nav.goTo(x, z)) this.cancel();
  }
  protected approachLobby() {
    // Front-on approach under the awning instead of brushing the glass.
    const { x: px, z: pz } = this.pose;
    if (px < -6 && pz < -6 && this.traffic.signal('Exeter') === 'green' && this.nav.goTo(-8.55, 8.4)) {
      this.route.push([8.58, 8.4], [8.58, 24]);
      return true;
    }
    if (px < 0 && pz < -6 && this.nav.goTo(8.58, -8)) {
      this.route.push([8.58, 24]);
      return true;
    }
    return this.nav.goTo(8.58, 24);
  }
  tour() {
    if (this.guided) {
      this.cancel();
      return;
    }
    if (this.driving) this.drive();
    this.guided = true;
    this.returning = this.place === 'apartment' || (this.upper && this.place === 'lift');
    this.next();
  }
  next() {
    if (this.trip !== 'idle') return;
    if (this.driving) {
      this.drive();
      return;
    }
    switch (this.place) {
      case 'street':
        this.returning = false;
        this.walk(13.2, 24);
        break;
      case 'lobby':
        this.walk(this.returning ? 8.6 : 22.25, 24);
        break;
      case 'lift':
        this.nav.cancel();
        this.destination = null;
        this.returning = this.upper;
        this.from = this.upper ? highFloor : 0;
        // Finish facing the display before the car accelerates, even when
        // boarding after looking away from the doors or down at the street.
        const { yaw, pitch } = this.pose;
        const angle = Math.abs(turn(yaw, Math.PI / 2, 1) - yaw);
        this.boarding = { yaw, pitch, time: 0, duration: Math.max(0.8, (1.9 * angle) / Math.PI) };
        this.trip = 'centering';
        this.elapsed = 0;
        break;
      case 'hall':
        this.walk(this.returning ? 22.25 : 15.94, this.returning ? 24 : 24.18);
        break;
      case 'apartment':
        this.returning = true;
        this.walk(22.25, 24);
        break;
    }
  }
  // The street car has a larger wheelbase and a dedicated road envelope.
  // Walking and driving transfer at the nearest unoccupied curbside position.
  drive() {
    if (this.place !== 'street') return false;
    const p = this.pose;
    this.cancel();
    const vertical = Math.abs(p.z) >= Math.abs(p.x);
    const side = Math.sign(vertical ? p.x : p.z) || 1;
    const base = vertical ? p.z : p.x;
    for (let i = 0; i <= 64; i++) {
      const a = clamp(base + Math.ceil(i / 2) * (i % 2 ? -1 : 1), -limit + 3, limit - 3);
      const b = side * (this.driving ? 8.55 : 1.35);
      const [x, z] = vertical ? [b, a] : [a, b];
      if (this.driving ? Math.abs(a) < curb + 0.5 || !this.nav.isFree(x, z) : !this.roadFree(x, z)) continue;
      this.waiting = false;
      this.driving = !this.driving;
      this.carYaw = this.driving ? (vertical ? Math.PI : -Math.PI / 2) : Math.atan2(11 - x, z - 24);
      this.carSpeed = this.steer = 0;
      Object.assign(p, { x, z, yaw: this.carYaw, pitch: 0, speed: 0 });
      Object.assign(this.input, newInput());
      return true;
    }
    return false;
  }
  protected roadFree(x: number, z: number) {
    if (Math.max(Math.abs(x), Math.abs(z)) > limit - 1.95 || Math.min(Math.abs(x), Math.abs(z)) > 4.05)
      return false;
    if (this.traffic.blocked(x, z, 1.92)) return false;
    return !parking.some((p) => {
      const dx = Math.max(0, Math.abs(x - p.x) - (p.yaw === Math.PI ? 1 : 2.58));
      const dz = Math.max(0, Math.abs(z - p.z) - (p.yaw === Math.PI ? 2.58 : 1));
      return dx * dx + dz * dz < 1.92 ** 2;
    });
  }
  get heading() {
    return this.driving ? this.carYaw : this.pose.yaw;
  }
  private driveTick() {
    const p = this.pose,
      i = this.input,
      key = (s: string) => Number(i.keys.has(s));
    const f = clamp(key('KeyW') + key('ArrowUp') - key('KeyS') - key('ArrowDown') - i.stick[1], -1, 1);
    const s = clamp(key('KeyD') + key('ArrowRight') - key('KeyA') - key('ArrowLeft') + i.stick[0], -1, 1);
    this.steer += (-s * 0.52 - this.steer) * 0.16;
    this.braking = !!key('Space');
    this.carSpeed = toward(
      this.carSpeed,
      this.braking ? 0 : f * (f > 0 ? 9 : 3.4),
      step * (this.braking ? 12 : f ? 4.25 : 3),
    );
    this.carYaw -= ((Math.tan(this.steer) * this.carSpeed) / 2.19) * step;
    const x = p.x + Math.sin(this.carYaw) * this.carSpeed * step,
      z = p.z - Math.cos(this.carYaw) * this.carSpeed * step;
    this.waiting = !this.roadFree(x, z);
    if (this.waiting) this.carSpeed = 0;
    else {
      p.x = x;
      p.z = z;
    }
    p.speed = Math.abs(this.carSpeed);
    p.yaw += i.turn;
    if (!i.turn && p.speed > 0.05) p.yaw = turn(p.yaw, this.carYaw, 0.11);
    p.pitch = clamp(p.pitch + i.tilt, -0.51, 0.24);
    i.turn = i.tilt = 0;
  }
  private elevator() {
    const r = this.ride,
      p = this.pose,
      look = this.boarding,
      up = !this.from;
    look.time = Math.min(look.time + step, look.duration);
    switch (this.trip) {
      case 'centering':
        p.x = toward(p.x, 22.23, step * 1.6);
        p.z = toward(p.z, 24, step * 1.6);
        r.lift = toward(r.lift, 1, step * 1.5);
        if (p.x === 22.23 && p.z === 24 && r.lift === 1 && look.duration - look.time <= 0.8)
          this.trip = 'closing';
        break;
      case 'closing':
        r.lift = toward(r.lift, 0, step * 1.25);
        if (!r.lift) this.trip = 'moving';
        break;
      case 'moving': {
        this.elapsed += step;
        const u = Math.min(1, this.elapsed / 4.75);
        r.height = this.from + (up ? 1 : -1) * highFloor * easing(u);
        r.floor = 1 + Math.round((6 * r.height) / highFloor);
        if (u === 1) {
          this.upper = up;
          this.nav.updatePlan(this.sites[up ? 1 : 0]);
          this.trip = 'opening';
        }
        break;
      }
      case 'opening':
        r.lift = toward(r.lift, 1, step * 1.2);
        if (r.lift === 1) {
          this.trip = 'idle';
          this.walk(up ? 18.65 : 17.68, 24);
        }
        break;
    }
    // Keep the floor display in view, then ease through a half turn before
    // arrival. A sudden 180° target change used to whip the view sideways.
    const exit = easing(clamp((this.elapsed - 2.4) / 1.9, 0, 1));
    const focus = easing(look.time / look.duration);
    p.yaw = turn(look.yaw, Math.PI / 2, focus) - Math.PI * exit;
    p.pitch = look.pitch * (1 - focus) + 0.1 * focus - 0.11 * exit;
    this.input.turn = this.input.tilt = p.speed = 0;
  }
  advance() {
    const p = this.pose,
      i = this.input,
      r = this.ride;
    if (i.reset) {
      this.reset();
      return;
    }
    this.traffic.advance(
      step,
      this.upper || this.place !== 'street' ? null : { x: p.x, z: p.z, radius: this.driving ? 1.92 : 0.28 },
    );
    if (this.driving) {
      this.driveTick();
      return;
    }
    r.entry = toward(
      r.entry,
      !this.upper && Math.abs(p.x - 11) < 2.35 && Math.abs(p.z - 24) < 2.55 ? 1 : 0,
      step * 1.55,
    );
    r.unit = toward(
      r.unit,
      this.upper && Math.abs(p.x - apartmentDoor) < 1.55 && Math.abs(p.z - 24) < 1.6 ? 1 : 0,
      step * 1.48,
    );
    if (this.trip !== 'idle') {
      this.elevator();
      return;
    }
    r.lift = toward(r.lift, p.x > 18.3 && p.x < 24 && Math.abs(p.z - 24) < 2 ? 1 : 0, step * 1.12);
    const manual =
      i.stick.some(Boolean) ||
      [...i.keys].some((k) => k.startsWith('Arrow') || ['KeyA', 'KeyD', 'KeyS', 'KeyW', 'Space'].includes(k));
    if (manual) this.cancel();
    if (i.turn || i.tilt) this.face = 0;
    if (this.face > 0) {
      this.face -= step;
      const yaw =
        this.place === 'apartment'
          ? -1.373
          : this.place === 'hall' || (this.returning && this.place !== 'lift')
            ? -Math.PI / 2
            : Math.PI / 2;
      p.yaw = turn(p.yaw, yaw, 0.065);
      p.pitch += ((this.place === 'apartment' ? -0.212 : 0) - p.pitch) * 0.07;
    }
    const { x, z } = p;
    this.nav.advance(i, 'walk');
    const near = (at: number, opening: number) =>
      Math.abs(p.x - at) < 0.23 && Math.abs(p.z - 24) < 1.62 && Math.abs(p.z - 24) + 0.22 > opening;
    const blocked =
      (this.upper ? near(apartmentDoor, r.unit * 0.8) : near(11, r.entry * 1.4)) ||
      (Math.abs(p.z - 24) < 1.21 && near(21, r.lift * 1.1));
    const enteringCrossing =
      this.guided &&
      !this.upper &&
      ((Math.abs(x) >= 6 && Math.abs(p.x) < 6 && !this.traffic.walk('Newbury')) ||
        (Math.abs(z) >= 6 && Math.abs(p.z) < 6 && !this.traffic.walk('Exeter')));
    this.waiting = enteringCrossing || (!this.upper && this.traffic.blocked(p.x, p.z, 0.23));
    if (this.route.length && this.place === 'street' && !i.tilt) p.pitch += (-0.014 - p.pitch) * 0.035;
    if (blocked || this.waiting) {
      p.x = x;
      p.z = z;
      p.speed = 0;
    }
    if (this.destination && !this.route.length) {
      this.destination = null;
      this.face = 0.76;
      if (this.guided) {
        if (this.place === 'apartment' || (this.returning && this.place === 'street')) this.guided = false;
        else this.rest = 0.75;
      }
    }
    if (this.guided && this.rest > 0 && (this.rest -= step) <= 0) this.next();
    if (this.place === 'street' && !this.route.length && !this.guided) this.returning = false;
  }
}
