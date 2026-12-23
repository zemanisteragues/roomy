import { clamp } from '../navigation';

// Scale effects by ground speed, including lateral travel. A stationary
// wheel lock makes no noise, and a fast turn with grip leaves no rubber.
export function tireFeedback(
  speed: number,
  slip: number,
  handbrake: boolean,
  rough: boolean,
  wet: number,
  snow: number,
) {
  const moving = clamp((speed - 1) / 4, 0, 1);
  const scrub = clamp((slip - 0.06) / 0.94, 0, 1) * moving;
  const lock = handbrake ? 0.28 : 0.42;
  const slide = Math.max(0, (scrub - lock) / (1 - lock));
  const asphalt = rough ? 0 : (1 - snow) * (1 - wet * 0.82);
  const spray = Math.max(snow, wet) * clamp((speed - 3) / 11, 0, 1);
  const smoke = slide * slide * (rough ? 0.58 : 1) * (1 - wet) * (1 - snow);
  return {
    noise: scrub * (rough ? 0.28 : 0.16 + 0.84 * asphalt),
    mark: asphalt * slide,
    cloud: Math.max(smoke, spray),
    smoke,
  };
}
