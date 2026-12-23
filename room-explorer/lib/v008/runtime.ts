import type { Quality } from '../v007/preferences';

export type FrameTarget = 60 | 120;
export type Runtime = {
  terrain: 'wasm-simd' | 'js';
  lighting: 'webgpu' | 'cpu' | 'pending' | 'none';
  target: FrameTarget;
  refresh: number;
  fps: number;
  width: number;
  height: number;
  hud: boolean;
};

export function runtime(terrain: Runtime['terrain']): Runtime {
  const state: Runtime = {
    terrain,
    lighting: 'none',
    target: 60,
    refresh: 60,
    fps: 0,
    width: 0,
    height: 0,
    hud: false,
  };
  try {
    if (localStorage.getItem('roam.fps8') === '120') state.target = 120;
    state.hud = localStorage.getItem('roam.stats8') === 'on';
  } catch {
    /* Storage may be restricted. */
  }
  return state;
}

export function save(state: Runtime) {
  try {
    localStorage.setItem('roam.fps8', String(state.target));
    localStorage.setItem('roam.stats8', state.hud ? 'on' : 'off');
  } catch {
    /* Retain the choice in memory. */
  }
}

// Estimate the browser's presentation ceiling while the map downloads.
// Never lower quality to chase a 120 Hz target on a 60 Hz display.
export function refreshRate(times: number[]) {
  const valid = times.filter((t) => t >= 3 && t <= 50).sort((a, b) => a - b);
  if (valid.length < 6) return 60;
  const hz = 1000 / valid[Math.floor(valid.length / 4)];
  return [120, 100, 90, 75, 60].find((rate) => hz >= rate * 0.96) ?? 60;
}
export function observeRefresh(set: (rate: number) => void) {
  let last = 0,
    id = 0;
  const times: number[] = [];
  const tick = (t: number) => {
    if (last) times.push(t - last);
    last = t;
    if (times.length < 24) id = requestAnimationFrame(tick);
    else set(refreshRate(times));
  };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
}

// Integrate frame intervals over short windows. Ignore stalls while the tab is
// hidden or a scene is changing. A slow run can shed samples quickly. Require
// several good windows before another buffer allocation to recover detail.
export function framePacing() {
  let level = 0,
    count = 0,
    elapsed = 0,
    slow = 0,
    fast = 0;
  let last = '';
  const steps = [1, 0.92, 0.84, 0.76, 0.68];
  return (
    state: Runtime,
    quality: Quality,
    pixels: number,
    coarse: boolean,
    outdoor: boolean,
    playing: boolean,
    dt: number,
  ) => {
    const target = Math.min(state.refresh, state.target);
    const mode = quality + target + outdoor;
    if (last !== mode) {
      level = slow = fast = count = elapsed = 0;
      last = mode;
    }
    if (!playing || dt >= 0.15) {
      count = elapsed = slow = fast = 0;
    } else if (dt > 0) {
      count++;
      elapsed += dt;
      if (elapsed >= 0.55) {
        const ms = (1000 * elapsed) / count;
        state.fps = Math.round(count / elapsed);
        const budget = 1000 / target;
        slow = ms > budget * 1.095 ? slow + 1 : 0;
        fast = ms < budget * 1.03 ? fast + 1 : 0;
        if (slow >= 2 && level < steps.length - 1) {
          level++;
          slow = fast = 0;
        } else if (fast >= 12 && level > 0) {
          level--;
          slow = fast = 0;
        }
        count = elapsed = 0;
      }
    }
    const high = quality === 'High',
      low = quality === 'Low';
    // Indoor views have less geometry and small text in source photos. Keep
    // their native pixels even when the last street view needed a lower scale.
    const cap = low ? 730000 : coarse ? (high ? 2030000 : 1340000) : high ? 4100000 : 2280000;
    const initial = Math.min(high ? 1.2 : low ? 0.8 : 1, Math.sqrt(cap / Math.max(1, pixels)));
    if (!outdoor && !low) return Math.max(1, initial);
    return initial * steps[level];
  };
}
