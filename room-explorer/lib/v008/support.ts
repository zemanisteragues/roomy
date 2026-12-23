import { clamp, step as dt, type Point } from '../navigation';
import type { Height } from '../v006/terrain';

const gravity = 9.81;

// Match the four contact patches in World. The heights include the raised
// sidewalk or the current level of the interchange, not the base DEM alone.
export class RoadSupport {
  readonly rough = [false, false, false, false];
  private readonly patch = [0, 0, 0, 0];
  private y = NaN;
  private contactY = NaN;
  private vertical = 0;
  private roadSpeed = 0;
  private previousClearance = 0;
  clearance = 0;
  grade = 0;
  bank = 0;
  twist = 0;
  normal = 1;
  landingSpeed = 0;
  landing?: { id: number; speed: number; time: number; kind: 'landing' };
  private sequence = 0;

  constructor(
    private ground: Height,
    private soft: (x: number, z: number) => boolean,
    private foundation?: Height,
  ) {}

  get airborne() {
    return this.clearance > 0;
  }

  reset() {
    this.y = this.contactY = NaN;
    this.landing = undefined;
    this.vertical = this.roadSpeed = this.clearance = this.previousClearance = this.landingSpeed = 0;
    this.grade = this.bank = this.twist = 0;
    this.normal = 1;
    this.rough.fill(false);
  }

  // Render between the same two fixed steps as the horizontal pose.
  lift(fraction: number) {
    return this.previousClearance + (this.clearance - this.previousClearance) * clamp(fraction, 0, 1);
  }

  sample(p: Point, yaw: number, speed: number) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    // A step up a sidewalk compresses the tire and spring. Use the
    // continuous surface below the curb to compute launch velocity so a
    // 112 mm step in a single tick never acts as a steep takeoff ramp.
    let y = 0;
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -0.81 : 0.81,
        end = i < 2 ? 1.38 : -1.38;
      const x = p[0] + c * side + s * end,
        z = p[1] + s * side - c * end;
      this.patch[i] = this.ground(x, z);
      y += 0.25 * (this.foundation ? this.foundation(x, z) : this.patch[i]);
      this.rough[i] = this.soft(x, z);
    }
    const [fl, fr, rl, rr] = this.patch;
    const contactY = (fl + fr + rl + rr) * 0.25;
    const grade = (fl + fr - rl - rr) / 5.52;
    const bank = (fr + rr - fl - rl) / 3.24;
    this.twist = (fl + rr - fr - rl) * 0.25;
    this.previousClearance = this.clearance;
    this.landingSpeed *= 0.78;
    if (this.landing && (this.landing.time += dt) > 0.2) this.landing = undefined;

    if (Number.isFinite(this.y)) {
      const groundVelocity = (y - this.y) / dt;
      const contactVelocity = (contactY - this.contactY) / dt;
      const next = this.clearance + this.vertical * dt - 0.5 * gravity * dt * dt + this.y - y;
      // Short pavement seams fit within the tire's travel. When the crest
      // drops away faster than gravity, carry the actual takeoff velocity.
      if (next > 0 && (this.airborne || (next > 0.018 && speed > 5))) {
        this.vertical -= gravity * dt;
        this.clearance = next;
        this.grade *= 0.988;
        this.bank *= 0.986;
        this.normal = 0;
      } else {
        if (this.airborne) {
          this.landingSpeed = clamp(groundVelocity - this.vertical, 0, 8);
          this.normal = 1 + Math.min(0.58, this.landingSpeed * 0.16);
          // Negative IDs keep landing sounds independent of collision IDs.
          if (this.landingSpeed > 1.35)
            this.landing = { id: --this.sequence, speed: this.landingSpeed, time: 0, kind: 'landing' };
        } else {
          // Filter road velocity before differentiating it. A curb can
          // briefly unload the tires without launching the whole chassis.
          const acceleration = clamp((contactVelocity - this.roadSpeed) / dt, -21, 22);
          this.normal += (clamp(1 + acceleration / gravity, 0.36, 1.44) - this.normal) * 0.26;
        }
        this.clearance = 0;
        // On contact, discard downward speed. Only a sustained climb
        // builds upward momentum after a landing.
        if (this.previousClearance) this.vertical = Math.min(0, groundVelocity);
        this.vertical += (clamp(groundVelocity, -6, 6) - this.vertical) * 0.32;
      }
      this.roadSpeed = contactVelocity;
    }
    if (!this.airborne) {
      this.grade = grade;
      this.bank = bank;
    }
    this.y = y;
    this.contactY = contactY;
  }
}
