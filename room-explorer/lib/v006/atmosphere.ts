// The sky, street materials and vehicles share uniform references for the
// lifetime of the Boston canvas. Changing weather never recompiles a shader.
export const atmosphere = {
  night: { value: 0 },
  dusk: { value: 0 },
  wet: { value: 0 },
  rain: { value: 0 },
  snow: { value: 0 },
  cloud: { value: 0 },
  fog: { value: 0 },
};

export const weathers = ['clear', 'cloudy', 'rain', 'fog', 'snow'] as const;
export type Weather = (typeof weathers)[number];
export type Conditions = { hour: number; weather: Weather; cycle: boolean };
export const defaults: Conditions = { hour: 15, weather: 'clear', cycle: false };
export const skySettings = { ...defaults };
const key = 'roam.sky';

export function parseSky(data: string | null): Conditions {
  try {
    const { hour, weather, cycle } = JSON.parse(data ?? '{}');
    return {
      hour: typeof hour === 'number' && hour >= 0 && hour < 24 ? hour : defaults.hour,
      weather: weathers.includes(weather) ? weather : defaults.weather,
      cycle: cycle === true,
    };
  } catch {
    return { ...defaults };
  }
}

export function setSky(change: Partial<Conditions>) {
  Object.assign(skySettings, change);
  try {
    localStorage.setItem(key, JSON.stringify(skySettings));
  } catch {
    // Storage can be disabled in a private tab.
  }
}

export function initSky() {
  let data = null;
  try {
    data = localStorage.getItem(key);
  } catch {}
  Object.assign(skySettings, parseSky(data));
  advanceSky(0, true);
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

// A compressed day takes twelve minutes of play. Weather is artistic and
// user-controlled. Interpolate the materials, light and particles together.
export function advanceSky(elapsed: number, reset = false, frozen = false) {
  if (skySettings.cycle && !frozen) skySettings.hour = (skySettings.hour + elapsed / 30) % 24;
  const { hour, weather } = skySettings;
  const k = reset ? 1 : 1 - Math.exp(-elapsed * 4.2);
  const ease = (u: { value: number }, target: number) => {
    u.value += (target - u.value) * k;
    if (Math.abs(u.value - target) < 0.0001) u.value = target;
  };
  const a = atmosphere;
  const twilight = Math.abs(hour - 12) - 6.1;
  ease(a.night, smooth((twilight + 0.15) / 1.55));
  ease(a.dusk, 1 - smooth(Math.abs(twilight) / 1.82));
  ease(a.rain, weather === 'rain' ? 1 : 0);
  ease(a.snow, weather === 'snow' ? 1 : 0);
  ease(a.wet, weather === 'rain' ? 1 : weather === 'snow' ? 0.35 : weather === 'fog' ? 0.21 : 0);
  ease(a.fog, weather === 'fog' ? 1 : weather === 'snow' ? 0.43 : weather === 'rain' ? 0.22 : 0);
  ease(a.cloud, weather === 'clear' ? 0 : weather === 'cloudy' ? 0.76 : 1);
}
