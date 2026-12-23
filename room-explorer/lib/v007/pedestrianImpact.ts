import type { Point } from '../navigation';
import type { TrafficCar } from '../v002/traffic';
import type { City } from '../v006/city';
import { besideCar, passingDistance, type Vehicle } from '../v006/clearance';
import type { Walker } from '../v006/sidewalks';
import { fallMotion } from './fall';

type Pose = ReturnType<Walker['at']>;
type Reaction = {
  origin: Pose;
  pose: Pose;
  fall: NonNullable<Pose['fall']>;
  distance: number;
  travel: number;
};

// Keep the original route and reserve its place while the walker regains
// their feet. Both street and window cameras sample the same simulation pose.
export function withImpacts(path: Walker, city: City, fleet: TrafficCar[]): Walker {
  let reaction: Reaction | undefined;
  let stamp = -1;

  function occupied(x: number, z: number) {
    return fleet.some((c) => {
      if (Math.abs(c.x - x) > 6 || Math.abs(c.z - z) > 6 || (c.elevated && city.decks?.over(c.x, c.z)))
        return false;
      const s = Math.sin(c.yaw),
        co = Math.cos(c.yaw);
      return (
        Math.abs((x - c.x) * co - (z - c.z) * s) < c.width / 2 + 0.38 &&
        Math.abs((x - c.x) * s + (z - c.z) * co) < c.length / 2 + 0.38
      );
    });
  }

  function strike(car: Vehicle, vx: number, vz: number) {
    if (reaction) return false;
    const speed = Math.hypot(vx, vz);
    if (speed < 1e-5) return false;
    const origin = path.at(stamp);
    const u = vx / speed,
      v = vz / speed;
    const side = (origin.z - car.p[1]) * u - (origin.x - car.p[0]) * v;
    const stumble = speed < 3;
    const strength = stumble ? speed / 12 : Math.min(1, 0.25 + (speed - 3) / 20);
    // The contact velocity includes the rotating bumper. The offset across
    // its direction gives opposite shoulder turns for opposite corners.
    const offset = Math.max(-1, Math.min(1, side / 1.5));
    const spin = offset * (0.32 + 0.68 * strength);
    const duration = stumble ? 0.85 : 2.3 + 0.7 * strength;
    const across = stumble
      ? Math.max(0.52, 1.68 - Math.abs(side))
      : Math.max(0.75, 1.92 - Math.abs(side)) + 0.26 * strength;
    const forward = stumble ? 0.24 : 0.38 + strength * (1.6 - 0.53 * Math.abs(offset));
    const distance = Math.hypot(across, forward);
    const lateral = side < 0 ? -across : across;
    const dx = (forward * u - lateral * v) / distance,
      dz = (forward * v + lateral * u) / distance;
    // Walk the short displacement in small increments so a narrow wall,
    // tree or stationary vehicle cannot be skipped even at full speed.
    let travel = 0;
    const n = Math.ceil(distance / 0.14);
    for (let i = 1; i <= n; i++) {
      const d = (i * distance) / n,
        x = origin.x + d * dx,
        z = origin.z + d * dz;
      if (!city.walkable([x, z]) || occupied(x, z)) break;
      travel = d;
    }
    const fall = { age: 0, duration, strength, dx, dz, spin };
    const pose = { ...origin, moving: false, fall };
    reaction = { origin, pose, fall, distance, travel };
    return true;
  }

  function recover(r: Reaction, dt: number, player: Point | null, car: Vehicle | null) {
    const { origin, pose, fall } = r;
    const { dx, dz, strength, duration } = fall;
    const blocked = (x: number, z: number) =>
      occupied(x, z) ||
      (player && Math.hypot(x - player[0], z - player[1]) < passingDistance) ||
      (car && besideCar(car, { x, z }));
    // If a car moves over an actor during recovery, ease them back down.
    const rest = duration - 1.2;
    if (
      pose.fall &&
      strength >= 0.25 &&
      fall.age >= rest &&
      (occupied(pose.x, pose.z) || (car && besideCar(car, pose)))
    )
      fall.age = Math.max(rest, fall.age - dt);
    else fall.age += dt;
    if (fall.age < duration) {
      // A wall truncates the path without slowing the airborne motion
      // before contact. Never backtrack if traffic blocks the landing.
      const d = Math.min(r.travel, r.distance * fallMotion(fall).progress);
      const x = origin.x + dx * d,
        z = origin.z + dz * d;
      if (occupied(x, z)) r.travel = Math.hypot(pose.x - origin.x, pose.z - origin.z);
      else {
        pose.x = x;
        pose.z = z;
      }
      return pose;
    }
    // Walk back along the swept path. Wait if someone has parked on it.
    pose.fall = undefined;
    const distance = Math.hypot(pose.x - origin.x, pose.z - origin.z);
    const step = Math.min(distance, dt * path.speed);
    const x = pose.x - step * dx,
      z = pose.z - step * dz;
    pose.moving = !blocked(x, z);
    pose.yaw = Math.atan2(-dx, -dz);
    if (pose.moving) {
      pose.x = x;
      pose.z = z;
      // Turn smoothly into the original walk as the route is regained.
      const angle = origin.yaw - pose.yaw;
      const blend = 1 - Math.min(1, (distance - step) / Math.max(0.01, Math.min(0.55, r.travel)));
      pose.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * blend;
      pose.distance = (pose.distance ?? 0) + step;
      if (distance <= step + 0.001) reaction = undefined;
    }
    return pose;
  }

  return {
    id: path.id,
    speed: path.speed,
    strike,
    at(time) {
      return reaction?.pose ?? path.at(time);
    },
    step(time, dt, player, car, crossings) {
      // A streamed-out route must not replay an old fall on returning.
      if (time - stamp > dt + 1e-5) reaction = undefined;
      stamp = time;
      if (!reaction) return path.step(time, dt, player, car, crossings);
      path.hold?.(time, dt);
      return recover(reaction, dt, player, car);
    },
  };
}
