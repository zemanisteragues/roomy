import { clamp, type Point } from '../navigation';
import { trafficMass, type Displacement } from '../v007/trafficImpact';
import type { Driver } from '../v007/trafficLanes';

type Contact = { x: number; z: number; nx: number; nz: number };

// Resolve both vehicles at the same contact patch. Velocities and impulses
// are in world coordinates, normalized by the player's mass. Traffic stores
// its velocity in the lane frame, even when its body has spun out of line.
export function vehicleCollision(
  c: Driver,
  player: { mass: number; inertia: number },
  { x, z, nx, nz }: Contact,
  pos: Point,
  vx: number,
  vz: number,
  spin: number,
) {
  const d = c.displacement;
  const axis = c.yaw + (d?.turn ?? 0);
  const s = Math.sin(axis),
    co = Math.cos(axis);
  const across = d?.speed ?? 0,
    omega = d?.spin ?? 0;
  const dx = -s * c.speed + co * across - vx;
  const dz = -co * c.speed - s * across - vz;

  // Lever arms for the normal and tangent (-nz, nx) of each body.
  const pn = (x - pos[0]) * nz - (z - pos[1]) * nx;
  const pt = (x - pos[0]) * nx + (z - pos[1]) * nz;
  const on = (x - c.x) * nz - (z - c.z) * nx;
  const ot = (x - c.x) * nx + (z - c.z) * nz;
  const closing = dx * nx + dz * nz + omega * on - spin * pn;
  if (closing <= 0) return { closing, normal: 0, tangent: 0, rotation: 0, forward: 0 };
  const slip = dz * nx - dx * nz + omega * ot - spin * pt;
  const ratio = player.mass / trafficMass(c);
  const a = 1 / player.inertia;
  const b = (ratio * 12) / (c.width ** 2 + c.length ** 2);
  const kn = 1 + ratio + a * pn ** 2 + b * on ** 2;
  const kt = 1 + ratio + a * pt ** 2 + b * ot ** 2;
  const cross = a * pn * pt + b * on * ot;
  // Solve the coupled 2x2 impulse system. If sticking would require more
  // force than the body panels can transmit, slide at the friction limit.
  const restitution = closing < 0.95 ? 0 : clamp(0.27 - 0.008 * closing, 0.09, 0.25);
  const bounce = (1 + restitution) * closing;
  const stick = (slip * kn - cross * bounce) / (kn * kt - cross * cross);
  const friction = 0.24;
  const limit = (friction * bounce) / (kn + Math.sign(stick) * friction * cross);
  const tangent = clamp(stick, -limit, limit);
  const normal = (bounce - cross * tangent) / kn;
  const rotation = a * (pn * normal + pt * tangent);

  // Equal and opposite reaction. The traffic controller applies the
  // forward component along its road and checks the swept pose for safety.
  const qx = ratio * (nx * normal - nz * tangent);
  const qz = ratio * (nz * normal + nx * tangent);
  const forward = s * qx + co * qz;
  const lateral = s * qz - co * qx;
  const turn = -b * (on * normal + ot * tangent);
  if (Math.abs(lateral) + Math.abs(turn) > 0.01 || Math.abs(forward) > 0.45) {
    const state = (c.displacement ??= { offset: 0, turn: 0, speed: 0, spin: 0 });
    state.speed = clamp(across + lateral, -15, 15);
    state.spin = clamp(omega + turn, -3.6, 3.6);
    const kick = Math.hypot(qx, qz);
    if (kick > 1.2) state.skid = Math.max(state.skid ?? 0, Math.min(0.65, 0.1 + 0.045 * kick));
  }
  return { closing, normal, tangent, rotation, forward };
}

// For a moment after a crash the tyres scrub sideways under the vehicle's
// inertia. Feed steering back in progressively as traction returns. Keep
// bridge skids inside the parapet and stop pushing into the displacement cap.
export function recoverLane(d: Displacement, dt: number, elevated: boolean, grip: number, evade = 0) {
  const skid = Math.max(0, (d.skid ?? 0) - dt);
  const steer = 1 - clamp(skid / 0.24, 0, 1);
  const width = elevated ? 0.72 : 4.55;
  const angle = elevated ? 0.39 : 1.22;
  const speed =
    d.speed - clamp(1.55 * d.speed + steer * (3.6 * d.speed + 6.5 * (d.offset - evade)), -8, 8) * grip * dt;
  const aim = clamp((evade - d.offset) * 0.14, -0.38, 0.38);
  const spin = d.spin - (1.7 * d.spin + steer * (4.2 * d.spin + 10 * (d.turn - aim))) * grip * dt;
  const offset = clamp(d.offset + speed * dt, -width, width);
  const turn = clamp(d.turn + spin * dt, -angle, angle);
  if (!skid && Math.abs(turn) + Math.abs(offset) + Math.abs(speed) + Math.abs(spin) < 0.002) return;
  return {
    offset,
    turn,
    speed: Math.abs(offset) === width ? 0 : speed,
    spin: Math.abs(turn) === angle ? 0 : spin,
    skid,
  };
}
