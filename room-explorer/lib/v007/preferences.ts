export const levels = ['Low', 'Medium', 'High'] as const;
export type Quality = (typeof levels)[number];
export const preferences: { quality: Quality } = { quality: 'Medium' };

// Medium is the original adaptive v007 renderer. High can supersample even
// on a 1× display. Limit the total area of the HDR and depth attachments.
export const profiles = {
  Low: { ao: 4, glow: 3, shadow: 1024, touchShadow: 768, range: 54, touchRange: 45, room: 768 },
  Medium: { ao: 8, glow: 6, shadow: 2048, touchShadow: 1280, range: 82, touchRange: 68, room: 1024 },
  High: { ao: 16, glow: 10, shadow: 3072, touchShadow: 1792, range: 99, touchRange: 78, room: 2048 },
} as const;

export function qualityScale(automatic: number, pixels: number, coarse = false, indoor = false) {
  const q = preferences.quality;
  if (q === 'Medium') return automatic;
  const limit = q === 'Low' ? 640000 : coarse ? 1850000 : 3600000;
  const scale = Math.min(q === 'Low' ? 0.8 : 1.25, Math.sqrt(limit / Math.max(1, pixels)));
  // The original indoor renderer already runs at the canvas resolution.
  // Preserve every pixel of large panoramas when switching up from Medium.
  return indoor && q === 'High' ? Math.max(1, scale) : scale;
}

// Keep all High effects in motion. Only shed extra samples after two
// sustained slow intervals. A tile upload or brief stop at a light should
// never resize the HDR buffer. Return to full detail for a parked view.
export function driveSampling() {
  let scale = 1,
    seconds = 0,
    frames = 0,
    slow = 0,
    fast = 0,
    stopped = 0;
  return (dt: number, driving: boolean, moving: boolean, active: boolean) => {
    if (!driving) {
      scale = 1;
      seconds = frames = slow = fast = stopped = 0;
    } else if (active && dt > 0 && dt < 0.12) {
      if (!moving) {
        stopped += dt;
        if (stopped >= 2.5) {
          scale = 1;
          seconds = frames = slow = fast = 0;
        }
      } else {
        stopped = 0;
        seconds += dt;
        frames++;
        if (seconds >= 0.85) {
          const ms = (1000 * seconds) / frames;
          slow = ms > 20.5 ? slow + 1 : 0;
          fast = ms < 17.4 ? fast + 1 : 0;
          if (slow >= 2) {
            scale = ms > 24 || scale < 1 ? 0.8 : 0.9;
            slow = 0;
          }
          if (fast >= 10) {
            scale = scale < 0.9 ? 0.9 : 1;
            fast = 0;
          }
          frames = seconds = 0;
        }
      }
    }
    return scale;
  };
}

export function shadows(q: Quality, coarse: boolean, maxTextureSize: number) {
  const profile = profiles[q];
  return {
    // The two sunlight cascades sit side by side in a single atlas.
    size: Math.min(coarse ? profile.touchShadow : profile.shadow, Math.floor(maxTextureSize / 2)),
    range: coarse ? profile.touchRange : profile.range,
    room: Math.min(profile.room, maxTextureSize),
  };
}

export function savedQuality(value: string | null): Quality {
  if (value === 'Low') return value;
  if (value === 'High' || value === 'Ultra') return 'High';
  return 'Medium';
}

export function setup() {
  let value = null;
  try {
    value = localStorage.getItem('roam.graphics');
  } catch {}
  preferences.quality = savedQuality(value);
}

export function setQuality(q: Quality) {
  preferences.quality = q;
  try {
    localStorage.setItem('roam.graphics', q);
    return true;
  } catch {
    return false;
  }
}
