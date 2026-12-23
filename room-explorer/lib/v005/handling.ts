import { clamp, step as dt, type Point } from '../navigation';
import type { Parked } from '../v003/district';
import { grid, nearbyBuildings } from './site';
import { garage, traction } from '../v007/vehicle';
import { trafficContact } from '../v007/trafficImpact';
import { vehicleCollision } from '../v008/collision';
import type { Driver } from '../v007/trafficLanes';
import { chassis, Drivetrain } from '../v007/dynamics';
import { outskirts } from './outskirts';
import {
  bounds,
  carBounds,
  halfLength,
  halfWidth,
  isTraffic,
  verticalCar,
  type TrafficSimulation,
} from './traffic';

type Body = ReturnType<typeof bounds>;
type Contact = {
  kind: 'solid' | 'parked' | 'traffic';
  nx: number;
  nz: number;
  x: number;
  z: number;
};
export type Impact = Contact & { id: number; speed: number; time: number };
type Hit = Contact & { penetration: number; other?: Parked };

// Find the smallest separation on the four box axes. The direction points
// back towards the player. At an angled hit only a corner may touch.
function carHit(p: Body, car: Parked): Hit | null {
  const x = p.x - car.x,
    z = p.z - car.z;
  if (Math.abs(x) > 6 || Math.abs(z) > 6) return null;
  const { w, h } = carBounds(car);
  return boxHit(p, x, z, w, h, isTraffic(car) ? 'traffic' : 'parked', car);
}

function boxHit(
  p: Body,
  x: number,
  z: number,
  w: number,
  h: number,
  kind: Contact['kind'],
  other?: Parked,
): Hit | null {
  const { fx, fz } = p,
    rx = -fz,
    rz = fx;
  const dx = p.halfX + w - Math.abs(x),
    dz = p.halfZ + h - Math.abs(z);
  if (dx <= 0 || dz <= 0) return null;
  const fore = x * fx + z * fz,
    side = x * rx + z * rz;
  const df = halfLength + w * Math.abs(fx) + h * Math.abs(fz) - Math.abs(fore);
  const ds = halfWidth + w * Math.abs(rx) + h * Math.abs(rz) - Math.abs(side);
  const penetration = Math.min(dx, dz, df, ds);
  if (penetration <= 0) return null;
  let nx = 0,
    nz = 0;
  if (penetration === dx) nx = Math.sign(x);
  else if (penetration === dz) nz = Math.sign(z);
  else if (penetration === df) {
    nx = Math.sign(fore) * fx;
    nz = Math.sign(fore) * fz;
  } else {
    nx = Math.sign(side) * rx;
    nz = Math.sign(side) * rz;
  }
  // Project the two touching features onto the contact tangent. Use the
  // shared part of parallel bumpers, or the incident corner for a sideswipe.
  const tx = -nz,
    tz = nx;
  let mid = 0,
    span = 0;
  for (const [u, v, r] of [
    [fx, fz, halfLength],
    [rx, rz, halfWidth],
  ]) {
    const n = u * nx + v * nz,
      t = u * tx + v * tz;
    if (Math.abs(n) < 0.035) span += Math.abs(t) * r;
    else mid -= Math.sign(n) * t * r;
  }
  const bx = Math.abs(nx) < 0.035,
    bz = Math.abs(nz) < 0.035;
  const center = ((bx ? 0 : Math.sign(nx) * w) - x) * tx + ((bz ? 0 : Math.sign(nz) * h) - z) * tz;
  const size = (bx ? w * Math.abs(tx) : 0) + (bz ? h * Math.abs(tz) : 0);
  const along = (Math.max(mid - span, center - size) + Math.min(mid + span, center + size)) / 2;
  const width = Math.abs(nx * fx + nz * fz) * halfLength + Math.abs(nx * rx + nz * rz) * halfWidth;
  return {
    x: p.x - nx * width + tx * along,
    z: p.z - nz * width + tz * along,
    nx,
    nz,
    penetration,
    kind,
    other,
  };
}

// Project one wall segment onto the vehicle axes and its own normal.
// Testing edges separately keeps concave courtyards and alley mouths open.
function wall(p: Body, a: Point, b: Point, angular = false): Hit | null {
  const ax = a[0] - p.x,
    az = a[1] - p.z,
    bx = b[0] - p.x,
    bz = b[1] - p.z;
  if (
    Math.min(ax, bx) > p.halfX ||
    Math.max(ax, bx) < -p.halfX ||
    Math.min(az, bz) > p.halfZ ||
    Math.max(az, bz) < -p.halfZ
  )
    return null;
  const dx = bx - ax,
    dz = bz - az,
    size = Math.hypot(dx, dz);
  if (size < 1e-6) return null;
  const { fx, fz } = p;
  let nx = 0,
    nz = 0,
    penetration = Infinity;
  for (const [u, v] of [
    [fx, fz],
    [-fz, fx],
    [-dz / size, dx / size],
  ]) {
    const radius = halfLength * Math.abs(u * fx + v * fz) + halfWidth * Math.abs(v * fx - u * fz);
    const first = ax * u + az * v,
      last = bx * u + bz * v;
    const plus = radius + Math.max(first, last),
      minus = radius - Math.min(first, last);
    if (plus <= 0 || minus <= 0) return null;
    if (Math.min(plus, minus) < penetration) {
      penetration = Math.min(plus, minus);
      nx = plus < minus ? u : -u;
      nz = plus < minus ? v : -v;
    }
  }
  // A glancing blow acts at the leading corner. Use the centre of the
  // touching edge for a square-on impact so it does not cause a spin.
  let px = 0,
    pz = 0;
  if (angular) {
    const f = nx * fx + nz * fz,
      r = nz * fx - nx * fz;
    const fore = Math.abs(f) < 0.04 ? 0 : -Math.sign(f) * halfLength;
    const side = Math.abs(r) < 0.04 ? 0 : -Math.sign(r) * halfWidth;
    px = fore * fx - side * fz;
    pz = fore * fz + side * fx;
  }
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (size * size), 0, 1);
  return { kind: 'solid', x: a[0] + t * dx, z: a[1] + t * dz, nx, nz, penetration };
}

export function contact(pos: Point, yaw: number, traffic: TrafficSimulation) {
  const p = bounds(pos, yaw);
  const ix = grid.indexX(p.x),
    iz = grid.indexZ(p.z);
  let hit: Hit | null = null;
  const check = (test: Hit | null) => {
    if (test && (!hit || test.penetration > hit.penetration)) hit = test;
  };
  if (traffic.terrain) {
    for (const [a, b] of traffic.terrain.edges(p.x, p.z))
      check(wall(p, a, b, 'v007' in traffic && !!traffic.v007));
    for (const { x, z, r } of traffic.terrain.props(p.x, p.z))
      check(boxHit(p, p.x - x, p.z - z, r, r, 'solid'));
    // Test in the other car's local frame on curved streets, then
    // transform the impulse and contact point back to world coordinates.
    for (const c of traffic.cars) {
      if (Math.abs(c.x - p.x) > 8 || Math.abs(c.z - p.z) > 8 || traffic.separate?.(c)) continue;
      const cs = Math.cos(c.yaw),
        s = Math.sin(c.yaw),
        x = p.x - c.x,
        z = p.z - c.z;
      const local = bounds([x * cs - z * s, x * s + z * cs], yaw + c.yaw);
      const h = boxHit(local, local.x, local.z, c.width / 2 + 0.09, c.length / 2 + 0.06, 'traffic', c);
      if (h)
        check({
          ...h,
          nx: h.nx * cs + h.nz * s,
          nz: -h.nx * s + h.nz * cs,
          x: c.x + h.x * cs + h.z * s,
          z: c.z - h.x * s + h.z * cs,
        });
    }
    return hit as Hit | null;
  }
  const cx = grid.crossX(ix),
    cz = grid.crossZ(iz);
  // The raised pavement is terrain. Only actual walls and street
  // fixtures can stop a vehicle after it leaves the asphalt.
  if (Math.abs(cx - p.x) + p.halfX > 6 && Math.abs(cz - p.z) + p.halfZ > 6) {
    for (const { path } of nearbyBuildings(p.x, p.z)) {
      for (let i = 0; i < path.length; i++) check(wall(p, path[i], path[(i + 1) % path.length]));
    }
    const i = ix - Number(p.x < cx),
      j = iz - Number(p.z < cz);
    for (const box of outskirts(i, j)) {
      const { left, right, top, bottom } = box;
      check(
        boxHit(
          p,
          p.x - (left + right) / 2,
          p.z - (top + bottom) / 2,
          (right - left) / 2,
          (bottom - top) / 2,
          'solid',
        ),
      );
    }
    const fixtures = grid.fixturesNear(ix, iz);
    const pole = (x: number, z: number, r: number) => {
      if (Math.abs(p.x - x) < 3 && Math.abs(p.z - z) < 3) check(boxHit(p, p.x - x, p.z - z, r, r, 'solid'));
    };
    for (const [x, z] of fixtures.trees) pole(x, z, 0.18);
    for (const [x, z] of fixtures.lamps) pole(x, z, 0.13);
    for (const [x, z] of fixtures.hydrants) pole(x, z, 0.13);
    pole(cx + Math.sign(p.x - cx) * 6.55, cz + Math.sign(p.z - cz) * 6.55, 0.14);
  }
  for (const car of traffic.grid.parkingNear(ix, iz)) check(carHit(p, car));
  for (const car of traffic.cars) check(carHit(p, car));
  return hit as Hit | null;
}

// Let guidance pivot away from a tight spot after a manual impact. Only
// move by the clearance the next small rotation actually needs.
export function pivot(pos: Point, yaw: number, traffic: TrafficSimulation) {
  const p: Point = [...pos];
  for (let k = 0; k < 5; k++) {
    const hit = contact(p, yaw, traffic);
    if (!hit) return p;
    p[0] += hit.nx * (hit.penetration + 0.002);
    p[1] += hit.nz * (hit.penetration + 0.002);
    if (Math.hypot(p[0] - pos[0], p[1] - pos[1]) > 0.05) return null;
  }
  return null;
}

const inertia = (halfWidth ** 2 + halfLength ** 2) / 3;
const approach = (a: number, b: number, rate: number) => a + clamp(b - a, -rate * dt, rate * dt);

// A centred hit has no natural glancing direction. When the driver is
// still pushing into a bumper, skid toward the centre of the road. On
// a door or fender, follow the street in the direction of travel.
function deflect(other: Parked, { nx, nz }: Contact, laneNormal: number, angle: number, target: number) {
  const gear = Math.sign(target);
  const fx = Math.sin(angle) * gear,
    fz = -Math.cos(angle) * gear;
  if (fx * nx + fz * nz >= -0.12) return;
  const vertical = verticalCar(other);
  const side = vertical
    ? grid.crossX(grid.indexX(other.x)) - other.x
    : grid.crossZ(grid.indexZ(other.z)) - other.z;
  const along = Math.sign(vertical ? fz : fx) || 1;
  // The contact tangent is (-nz, nx). Choose its sign for this street.
  const acrossStreet = vertical ? -nz : nx;
  const downStreet = vertical ? nx : -nz;
  const bumper = Math.abs(laneNormal) > 0.68;
  const dir = Math.sign(bumper ? side * acrossStreet : along * downStreet) || 1;
  return {
    dir,
    gear,
    other,
    yaw: vertical ? (along * gear > 0 ? Math.PI : 0) : (along * gear * Math.PI) / 2,
    time: 0.5,
    outward: Math.sign(side) * along * (vertical ? -1 : 1),
  };
}

// Speeds are in metres per second. Normal steering follows the bicycle
// model. During an impact the tyres can slip independently of the heading.
export class Handling {
  impact: Impact | null = null;
  yielding = false;
  impulse = 0;
  slide = 0;
  spin = 0;
  constructor(readonly drivetrain = new Drivetrain()) {}
  private sequence = 0;
  private deflection?: ReturnType<typeof deflect>;
  reset() {
    this.drivetrain.reset();
    this.yielding = false;
    this.impact = null;
    this.deflection = undefined;
    this.spin = this.slide = this.impulse = 0;
  }

  advance(
    traffic: TrafficSimulation,
    pos: Point,
    yaw: number,
    speed: number,
    steer: number,
    target: number,
    brake: boolean,
    handbrake = false,
    grade = 0,
    rough = false,
  ) {
    if (this.impact && (this.impact.time += dt) > 1.5) this.impact = null;
    this.impulse = 0;
    const recoil = this.impact?.kind === 'solid' && this.impact.time < 0.16 && this.impact.speed > 3;
    const car = 'v007' in traffic && traffic.v007 ? garage().vehicle : undefined;
    if (car) {
      const next = this.drivetrain.step(
        car,
        speed,
        this.slide,
        this.spin,
        steer,
        target,
        brake,
        handbrake,
        traction(car),
        grade,
        rough,
        !!recoil,
      );
      speed = next.speed;
      this.slide = next.slide;
      this.spin = next.spin;
    } else if (brake) speed = approach(speed, 0, 15);
    else if (!recoil) speed = approach(speed, target, target ? 6 : 4);
    this.yielding = false;
    const people = traffic.pedestrians;
    if (people?.nearby.length && speed) {
      const limit = people.speedLimit(pos, yaw, speed < 0, !!car);
      if (Math.abs(speed) > limit) {
        this.yielding = true;
        speed = Math.sign(speed) * limit;
      }
    }
    // Earlier maps use kinematic steering with a separate impact spin.
    // In v007 spin already includes the torque from both axles.
    let steeringRate = 0;
    if (!car) {
      if (this.deflection) {
        this.deflection.time -= dt;
        if (brake || this.deflection.gear !== Math.sign(target) || this.deflection.time <= 0)
          this.deflection = undefined;
      }
      // Recover grip as the bumper clears. Otherwise the sideways impulse
      // can carry us across the free lane into the next row of cars.
      const other = this.deflection?.other;
      const offset = other && (verticalCar(other) ? pos[0] - other.x : pos[1] - other.z);
      const grip = offset === undefined ? 3.6 : Math.abs(offset) > 2.35 ? 8 : 0.95;
      this.slide *= Math.exp(-dt * (brake ? 9 : grip));
      this.spin *= Math.exp(-dt * (brake ? 8 : 3.4));
      // The rendered wheels turn around +Y, while the driver's yaw is measured
      // clockwise from north.
      steeringRate = (-speed * Math.tan(steer)) / 2.55;
      if (this.deflection) {
        const d = this.deflection.yaw - yaw;
        // Let the driver steer out of the skid immediately.
        const correction = clamp(6 * Math.atan2(Math.sin(d), Math.cos(d)), -1.7, 1.7);
        if (steeringRate * this.deflection.outward <= 0 || Math.abs(correction) > Math.abs(steeringRate))
          steeringRate = correction;
      }
    }
    const drift = this.slide;
    const heading = yaw + steeringRate * dt;
    let vx = Math.sin(heading) * speed + Math.cos(heading) * drift;
    let vz = -Math.cos(heading) * speed + Math.sin(heading) * drift;
    // Limit the displacement of a bumper between checks. A second contact,
    // such as a car beside a wall, is resolved in the same physics step.
    const moment = car ? chassis[car].inertia : inertia;
    const steps = Math.max(
      1,
      Math.ceil(((Math.hypot(vx, vz) + 2.55 * Math.abs(steeringRate + this.spin)) * dt) / 0.13),
    );
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const next: Point = [pos[0] + vx * h, pos[1] + vz * h];
      const angle = yaw + clamp(steeringRate + this.spin, -2.5, 2.5) * h;
      let hit = contact(next, angle, traffic);
      for (let k = 0; hit && k < 6; k++) {
        const { nx, nz, x, z, kind, other } = hit;
        const lever = (x - next[0]) * nz - (z - next[1]) * nx;
        next[0] += nx * (hit.penetration + 0.001);
        next[1] += nz * (hit.penetration + 0.001);
        const laneNormal = other ? -Math.sin(other.yaw) * nx - Math.cos(other.yaw) * nz : 0;
        const driver = other && isTraffic(other) && 'lane' in other ? (other as Driver) : undefined;
        const collision =
          car && driver && 'v008' in traffic && traffic.v008
            ? vehicleCollision(driver, chassis[car], hit, next, vx, vz, this.spin)
            : undefined;
        const response =
          car && driver && !collision ? trafficContact(driver, chassis[car].mass, x, z, nx, nz) : undefined;
        const closing =
          collision?.closing ??
          (response?.speed ?? (other ? traffic.longitudinalSpeed(other) * laneNormal : 0)) -
            (vx * nx + vz * nz + (this.spin + steeringRate) * lever);
        if (closing > 0) {
          // Resolve the normal impulse at the contact point on both bodies.
          // Earlier traffic only moves along its own lane.
          const mobility = response?.mobility ?? 1.35 * laneNormal ** 2;
          const restitution = closing < 0.95 ? 0 : car ? (other ? 0.16 : 0.19) : other ? 0.22 : 0.31;
          const impulse =
            collision?.normal ?? ((1 + restitution) * closing) / (1 + (lever * lever) / moment + mobility);
          this.impulse += impulse;
          const drag = collision?.tangent ?? clamp(vx * nz - vz * nx, -impulse * 0.11, impulse * 0.11);
          vx += impulse * nx - drag * nz;
          vz += impulse * nz + drag * nx;
          this.spin = collision
            ? clamp(this.spin + collision.rotation, -2.5, 2.5)
            : clamp(this.spin + (impulse * lever) / moment, -1.95, 1.95);
          if (other) {
            if (collision) traffic.push(other, collision.forward);
            else if (response) traffic.push(other, response.apply(impulse));
            else if (Math.abs(laneNormal) > 0.01) traffic.push(other, -impulse * laneNormal * 1.35);
            const skid = !brake && !traffic.terrain && deflect(other, hit, laneNormal, angle, target);
            if (skid) {
              const tangent = skid.dir * (-nz * vx + nx * vz);
              // Redirect some of the impact along the body, then let the
              // throttle feed the slide if the next bumper blocks the push.
              const kick = Math.min(7, closing * 0.48);
              const pass = Math.min(Math.abs(target), Math.max(kick, tangent + 7 * h));
              const slip = clamp(pass - tangent, 0, closing + 7 * h) * skid.dir;
              vx -= nz * slip;
              vz += nx * slip;
              this.spin *= 0.32;
              this.deflection = skid;
            }
          }
          if (closing > 1.2 && (!this.impact || this.impact.time > 0.22 || closing > this.impact.speed * 1.6))
            this.impact = { id: ++this.sequence, time: 0, speed: closing, x, z, nx, nz, kind };
        }
        hit = contact(next, angle, traffic);
      }
      if (!hit) {
        // Retain the last safe pose around seated people and older maps.
        // Active v007 walkers respond at the actual swept bumper instead.
        if (people?.blocksCar(next, angle, !!car)) {
          this.yielding = true;
          vx = vz = this.spin = 0;
          break;
        }
        if (car && people?.nearby.length && people.contact) {
          const drag = people.contact(next, angle, vx, vz, (angle - yaw) / h);
          vx *= 1 - drag;
          vz *= 1 - drag;
        }
        pos = next;
        yaw = angle;
      }
    }
    // Restore grip gradually after a skid. Bound secondary hits when squeezed
    // between a moving car and a static object.
    const limit = 'v008' in traffic && traffic.v008 ? 33 : car ? 23 : 18;
    const scale = Math.min(1, limit / (Math.hypot(vx, vz) || 1));
    this.slide = (vx * Math.cos(yaw) + vz * Math.sin(yaw)) * scale;
    speed = (vx * Math.sin(yaw) - vz * Math.cos(yaw)) * scale;
    if (Math.abs(this.slide) < 1e-5) this.slide = 0;
    if (Math.abs(this.spin) < 1e-5) this.spin = 0;
    if (Math.abs(speed) < 1e-5) speed = 0;
    return { pos, yaw, speed };
  }
}
