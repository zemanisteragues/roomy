import { atmosphere } from '../v006/atmosphere';

export const views = ['Chase', 'Close chase', 'Cockpit', 'Hood', 'Cinematic'] as const;
export type DrivingView = (typeof views)[number];
export const vehicles = {
  gt: {
    name: 'Boston GT',
    body: 'Sport coupe',
    acceleration: 7.8,
    braking: 15.8,
    eye: 1.16,
    top: 18,
    cylinders: 6,
  },
  sedan: {
    name: 'Beacon',
    body: 'Touring sedan',
    acceleration: 6.1,
    braking: 15,
    eye: 1.23,
    top: 16.5,
    cylinders: 4,
  },
  suv: {
    name: 'Summit',
    body: 'Compact SUV',
    acceleration: 5.6,
    braking: 14.5,
    eye: 1.4,
    top: 15,
    cylinders: 6,
  },
} as const;
export type Vehicle = keyof typeof vehicles;
export const paints = {
  Garnet: '#be2935',
  Atlantic: '#245380',
  Pearl: '#d5d6d0',
  Graphite: '#424850',
  Amber: '#df8e32',
  Spruce: '#26655c',
} as const;
export type Paint = keyof typeof paints;
export type Preferences = { vehicle: Vehicle; paint: Paint; view: DrivingView; mirrors: boolean };
const initial: Preferences = { vehicle: 'gt', paint: 'Garnet', view: 'Chase', mirrors: true };
const key = 'roam.garage7';

export function parseGarage(text: string | null): Preferences {
  try {
    const { vehicle, paint, view, mirrors } = JSON.parse(text ?? '{}');
    return {
      vehicle:
        typeof vehicle === 'string' && Object.hasOwn(vehicles, vehicle)
          ? (vehicle as Vehicle)
          : initial.vehicle,
      paint: typeof paint === 'string' && Object.hasOwn(paints, paint) ? (paint as Paint) : initial.paint,
      view: views.includes(view) ? view : initial.view,
      mirrors: typeof mirrors === 'boolean' ? mirrors : initial.mirrors,
    };
  } catch {
    return initial;
  }
}

function saved() {
  try {
    return parseGarage(localStorage.getItem(key));
  } catch {
    return initial;
  }
}

// The physics step and the render loop read the same immutable snapshot.
let current = saved();
const listeners = new Set<() => void>();
export function subscribeGarage(action: () => void) {
  listeners.add(action);
  return () => {
    listeners.delete(action);
  };
}
export function garage() {
  return current;
}
export function defaultGarage() {
  return initial;
}
export function changeGarage(patch: Partial<Preferences>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(key, JSON.stringify(current));
  } catch {}
  listeners.forEach((update) => update());
}
export function driveCameraKey(code: string) {
  const index =
    code === 'KeyC'
      ? (views.indexOf(current.view) + 1) % views.length
      : /^(?:Digit|Numpad)[1-5]$/.test(code)
        ? Number(code.slice(-1)) - 1
        : -1;
  if (index < 0) return false;
  changeGarage({ view: views[index] });
  return true;
}

// Weather is blended by the sky simulation. The SUV loses less traction
// on snow. The pedestrian clearance pass still clamps speed independently.
export function traction(car: Vehicle, wet = atmosphere.wet.value, snow = atmosphere.snow.value) {
  return Math.max(0.47, 1 - 0.19 * wet - (car === 'suv' ? 0.21 : 0.37) * snow);
}

// The rev counter and engine harmonics share gear changes in both views.
export function transmission(speed: number, vehicle: Vehicle) {
  const v = Math.abs(speed),
    step = vehicle === 'gt' ? 1.06 : vehicle === 'suv' ? 0.88 : 1;
  const gear =
    speed < -0.04 ? -1 : v < 0.04 ? 0 : v < 5.5 * step ? 1 : v < 10.8 * step ? 2 : v < 15 * step ? 3 : 4;
  const rate = [0, 655, 360, 245, 175][Math.abs(gear)];
  return { gear, rpm: Math.min(6400, 850 + (v * rate) / step) };
}

// Updated once per visible vehicle frame. Sound is sampled more slowly.
export const roadNoise = { slip: 0, rough: false };
