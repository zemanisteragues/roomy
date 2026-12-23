// All lengths are local to the crowd skeleton. The simulation and every
// render pass sample this trajectory by age, so a second camera or a
// dropped frame cannot inject energy or advance the reaction twice.
export type Fall = {
  age: number;
  duration: number;
  strength: number;
  dx: number;
  dz: number;
  spin: number;
};

const gravity = 9.81;
const hipDrop = 0.735;

export function fallMotion({ age, strength, spin = 0 }: Fall) {
  if (strength < 0.25) {
    const t = Math.min(1, age / 0.57);
    return { progress: t * (2 - t), drop: 0, landing: 0, rebound: 0 };
  }
  // A glancing blow puts more of the impulse into rotation. Solve for
  // the first ground contact, then dissipate most of the normal velocity.
  const lift = (strength - 0.25) * (1.6 - 0.52 * Math.abs(spin));
  const incoming = Math.sqrt(lift * lift + 2 * gravity * hipDrop);
  const landing = (lift + incoming) / gravity;
  const air = Math.min(age, landing);
  const elapsed = Math.max(0, age - landing);
  const bounce = incoming * (0.08 + 0.15 * strength);
  const rebound = Math.max(0, elapsed * (bounce - 0.5 * gravity * elapsed));
  const drop = air * (0.5 * gravity * air - lift) - rebound;

  // Constant horizontal speed in flight. Pavement takes a fraction of
  // the momentum at contact and sliding friction removes the remainder.
  const slideTime = 0.12 + strength * 0.33;
  const t = Math.min(elapsed, slideTime);
  const retention = 0.55;
  const progress =
    (air + retention * t * (1 - (0.5 * t) / slideTime)) / (landing + 0.5 * retention * slideTime);
  return { progress, drop, landing, rebound };
}
