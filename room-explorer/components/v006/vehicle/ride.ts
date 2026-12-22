import * as T from 'three';
import type { Height } from '../../../lib/v006/terrain';

const { clamp, damp } = T.MathUtils;

// The rigid chassis already follows the plane between the two axles.
// Let the sprung shell alone take up longitudinal and lateral load.
export function suspension(axle: number, track: number) {
  let speed = NaN;
  let pitch = 0,
    bank = 0;
  function update(body: T.Object3D, velocity: number, steering: number, dt: number, reset = false) {
    if (reset || !Number.isFinite(speed)) {
      speed = velocity;
      pitch = bank = 0;
    }
    if (dt <= 0) return;
    const acceleration = clamp((velocity - speed) / dt, -10, 7);
    const lateral = clamp((velocity ** 2 * Math.tan(steering)) / (2 * axle), -9, 9);
    speed = velocity;
    pitch = damp(pitch, acceleration * 0.00145, 10.5, dt);
    bank = damp(bank, -lateral * 0.00265, 8.5, dt);
    // Reserve a little room inside the arches when steering under brakes.
    const limit = 0.023 / Math.max(0.023, Math.abs(pitch) * axle + Math.abs(bank) * track);
    body.rotation.set(pitch * limit, 0, bank * limit);
    // Pivot near the roll centre, above the contact patches.
    body.position.set(0.37 * body.rotation.z, 0, -0.37 * body.rotation.x);
  }
  return { update };
}

// Sample the ground in the chassis frame so crossing a crown diagonally
// compresses the individual springs without rocking the entire body.
export function wheelTravel(pose: T.Matrix4, x: number, z: number, ground: Height) {
  const m = pose.elements;
  const y = ground(m[12] + x * m[0] + z * m[8], m[14] + x * m[2] + z * m[10]);
  const offset = (y - m[13] - x * m[1] - z * m[9]) / Math.max(0.3, m[5]);
  return clamp(offset + 0.004, -0.063, 0.048);
}

// With the steering rack turned, the inside wheel follows the tighter arc.
export function wheelAngle(steering: number, x: number, wheelbase: number) {
  const t = Math.tan(steering);
  return Math.atan2(t, 1 + (x * t) / wheelbase);
}
