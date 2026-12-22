// Track sustained frame pressure. A single tile upload, tab switch or
// teleport shouldn't resize the multisampled colour and depth buffers.
export function frameBudget(coarse: boolean) {
  const limit = coarse ? 1180000 : 2150000;
  const levels = [1, 0.88, 0.76, 0.66];
  let level = 0,
    seconds = 0,
    frames = 0,
    recovery = 0,
    pressure = 0;
  return (dt: number, pixels: number, playing: boolean) => {
    if (playing && dt > 0 && dt < 0.12) {
      seconds += dt;
      frames++;
      if (seconds >= 0.85) {
        const ms = (1000 * seconds) / frames;
        pressure = ms > 21 ? pressure + 1 : 0;
        recovery = ms < 17.4 ? recovery + 1 : 0;
        if (pressure >= 2 && level < levels.length - 1) {
          level++;
          pressure = 0;
        }
        if (recovery >= 9 && level > 0) {
          level--;
          recovery = 0;
        }
        seconds = frames = 0;
      }
    }
    return levels[level] * Math.min(1, Math.sqrt(limit / Math.max(1, pixels)));
  };
}
