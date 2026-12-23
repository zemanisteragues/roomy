import type { Bone } from 'three';
import { fallMotion, type Fall } from '../../lib/v007/fall';
import type { CrowdActor } from '../v003/Pedestrians';

const smooth = (t: number) => {
  const a = Math.max(0, Math.min(1, t));
  return a * a * (3 - 2 * a);
};

// Turn toward the route, allowing a bumper corner to carry the shoulders
// past it. The spin settles before the feet start pushing off the ground.
export function reactionYaw(yaw: number, { dx, dz, age, duration, strength, spin = 0 }: Fall) {
  const turn = Math.atan2(-dx, -dz) - yaw;
  const weight =
    strength < 0.25
      ? 0.24 * smooth(age / 0.33) + 0.76 * smooth(1 - (duration - age) / 0.43)
      : smooth(age / 0.36);
  const twist = spin * smooth(age / 0.37) * (1 - smooth((age - 0.37) / 0.55));
  return yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) * weight + 0.61 * twist;
}

type Place = (
  bone: Bone,
  u: number,
  y: number,
  v: number,
  pitch: number,
  twist?: number,
  lean?: number,
) => void;

// Pose the existing skeleton in its local forward (+Z) frame. Keep the three
// contact patches and the same limb lengths as the normal walking solver.
export function reactToCar(
  actor: CrowdActor,
  index: number,
  fall: Fall,
  place: Place,
  shade: (bone: Bone, w: number, d: number) => void,
  pavement: (u: number, v: number) => number,
) {
  const { age, duration, strength, spin = 0 } = fall;
  const left = duration - age;
  const stumble = strength < 0.25;
  const side = Math.sign(spin) || (index % 2 ? -1 : 1);
  const { drop, landing, rebound } = fallMotion(fall);
  const release = smooth((left - 0.24) / 0.55);
  const down = stumble ? 0 : smooth(age / landing) * release;
  const recline = stumble ? 0 : smooth((age - 0.025) / landing) * smooth((left - 0.63) / 0.57);
  const brace = smooth(age / 0.14) * smooth(left / 0.32);
  const catchStep = stumble ? brace : 0;
  const crouch = stumble ? 0 : smooth((1 - left) / 0.38) * smooth((left - 0.16) / 0.45);
  const air = stumble ? 0 : smooth(age / 0.2) * (1 - smooth((age - 0.52 * landing) / (0.48 * landing)));
  const kick = stumble ? 0 : smooth(age / 0.32) * (1 - smooth((age - landing) / 0.28));
  const hip = 0.898 - drop * release - 0.098 * catchStep;
  // A backpack props up the shoulders. Follow the grade beneath the back
  // even when the hips and shoulders straddle a raised curb.
  const lean = side * (0.092 * (brace - recline) + 0.15 * air - 1.1 * rebound);
  const c = Math.cos(lean),
    sLean = Math.sin(lean);
  const supportHeight = Math.max(pavement(0, -0.56), pavement(-0.594 * sLean, -0.594 * c));
  const slope = Math.atan2(supportHeight, 0.56);
  const support = index % 3 === 1 ? 0.41 : 0.035;
  const pitch =
    0.045 +
    (support + slope - Math.PI / 2 - 0.045) * recline +
    0.58 * crouch +
    1.35 * rebound -
    catchStep * (0.21 + 0.19 * Math.cos(age * 7));
  // Roll about the spine in flight. Pavement stops the roll on the low
  // shoulder and the head trails the shoulders through the first rebound.
  const roll = spin * (0.95 * air + 0.25 * recline - 5.6 * rebound + 0.47 * catchStep);
  const headPitch = pitch + 0.22 * brace - 0.25 * air;
  const cos = Math.cos(pitch),
    sin = Math.sin(pitch);
  place(actor.body, 0, hip, 0, pitch, 0, lean);
  actor.body.rotateY(roll);
  place(
    actor.head,
    -0.594 * sLean,
    hip + 0.594 * c * cos,
    0.594 * c * sin,
    headPitch,
    side * 0.12 * brace,
    lean,
  );
  actor.head.rotateY(roll * 0.59);
  shade(actor.body, 0.78 + 0.19 * down, 1.03 + 1.16 * down);
  for (const { s, thigh, shin, foot, arm, wrist } of actor.limbs) {
    const lead = s === side;
    const t = (age / duration) * Math.PI * 2;
    const u = 0.09 * s;
    const stride = (lead ? 1 : -1) * catchStep;
    const v =
      s * 0.045 +
      down * (lead ? 0.68 : 0.746) * (1 - (lead ? 0.42 : 0.75) * crouch) +
      stride * Math.cos(t) * 0.27;
    const spreadFoot = s * (lead ? 0.09 : 0.16) * (down + 0.55 * air);
    const footX = u + spreadFoot;
    const footGrade = Math.atan2(pavement(footX, v + 0.12) - pavement(footX, v - 0.12), 0.24);
    const toe = (lead ? 0.69 : 1.13) * down * (1 - crouch);
    const lift =
      kick * (lead ? 0.105 : 0.255) * (0.42 + 0.82 * strength) + 0.094 * Math.max(0, stride * Math.sin(t));
    // Solve the two links in the leg plane. Lift a trailing foot when
    // the rising hips take it out of reach, even over a curb edge.
    const bank = Math.asin(spreadFoot / 0.852);
    const leg = 0.426 * Math.cos(bank);
    const reachY = Math.sqrt(Math.max(0, 4 * leg * leg - v * v));
    const ankle = Math.max(
      hip - reachY,
      Math.min(hip + reachY, 0.084 + pavement(footX, v) + 0.037 * Math.sin(toe) + lift),
    );
    const dy = hip - ankle;
    const bend = Math.acos(Math.min(1, Math.hypot(dy, v) / (2 * leg)));
    const upper = Math.atan2(v, dy) + bend;
    place(thigh, u, hip, 0, -upper, 0, bank);
    place(
      shin,
      u + spreadFoot / 2,
      hip - leg * Math.cos(upper),
      leg * Math.sin(upper),
      2 * bend - upper,
      0,
      bank,
    );
    place(foot, footX, ankle, v, -toe - footGrade, s * (0.065 + 0.13 * down));
    shade(foot, 0.31, 0.46);

    // Rotate each shoulder socket with the full torso. The leading arm
    // tucks and the other swings out before the elbow catches the ground.
    const shoulder = s * (actor.w + 0.01);
    const offset = shoulder * Math.cos(roll);
    const reach = 0.475 * c + offset * sLean;
    const x = offset * c - 0.475 * sLean;
    const zOffset = -shoulder * Math.sin(roll);
    const y = hip + reach * cos - zOffset * sin,
      z = reach * sin + zOffset * cos;
    const spread =
      s * (0.086 + brace * (lead ? 0.48 : 0.74) + 0.22 * catchStep + air * (lead ? -0.24 : 0.44));
    const length = 0.309 * Math.cos(spread);
    const elbowX = x + 0.309 * Math.sin(spread);
    const swing = air * (lead ? 0.54 : -0.62) * strength;
    const start = -0.14 - pitch + brace * (lead ? 0.06 : 0.27) + 0.95 * crouch + 0.28 * catchStep + swing;
    const minAngle = (available: number, length: number) =>
      Math.acos(Math.max(-1, Math.min(1, available / length)));
    const floor = pavement(elbowX, z + length * Math.sin(start));
    const upperArm = Math.max(
      start,
      y - floor < length + 0.065 ? minAngle(y - floor - 0.065, length) : start,
    );
    const elbowY = y - length * Math.cos(upperArm),
      elbowZ = z + length * Math.sin(upperArm);
    const forearm = upperArm + 0.38 + brace * (lead ? -0.21 : 0.29) + air * (lead ? 0.66 : -0.18);
    const wristTurn = -s * (0.16 + 0.29 * recline);
    const wristSpread = spread * (0.65 - 0.5 * recline);
    const handReach = 0.37 * Math.cos(wristSpread);
    const handSide = 0.37 * Math.sin(wristSpread);
    const ux = Math.cos(wristTurn),
      uz = Math.sin(wristTurn);
    let lowerArm = forearm;
    // A wrist rotation can put the palm on the other side of a curb.
    // Recheck once if raising the forearm moved the point of support.
    for (let i = 0; i < 2; i++) {
      const ahead = handReach * Math.sin(lowerArm);
      const handFloor = pavement(elbowX + handSide * ux + ahead * uz, elbowZ + ahead * ux - handSide * uz);
      const limit = minAngle(elbowY - handFloor - 0.04, handReach);
      if (limit <= lowerArm) break;
      lowerArm = limit;
    }
    place(arm, x, y, z, -upperArm, 0, spread);
    place(wrist, elbowX, elbowY, elbowZ, -lowerArm, wristTurn, wristSpread);
  }
}
