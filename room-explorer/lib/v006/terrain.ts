import type { Point } from '../navigation';

type Extent = { left: number; right: number; top: number; bottom: number };

// Match the diagonals of the 2 m terrain grid. Use the same coordinates for the
// surface, camera, player, building entrances and the four vehicle wheels.
export function elevation(bounds: Extent, data: ArrayBuffer | Int16Array) {
  const width = (bounds.right - bounds.left) / 2 + 1;
  const height = (bounds.bottom - bounds.top) / 2 + 1;
  if (data.byteLength !== width * height * 2) throw Error('Incomplete terrain grid');
  // v008 hands over an already decoded view. Keep it live so tunnel
  // excavation and collision queries work against exactly the same grid.
  const grid = data instanceof Int16Array ? data : new Int16Array(data);
  if (!(data instanceof Int16Array))
    for (let i = 0; i < grid.length; i += width)
      for (let k = i + 1; k < i + width; k++) grid[k] += grid[k - 1];
  return (x: number, z: number) => {
    const u = Math.max(0, Math.min(width - 1, (x - bounds.left) * 0.5));
    const v = Math.max(0, Math.min(height - 1, (z - bounds.top) * 0.5));
    const a = Math.min(width - 2, Math.floor(u)),
      b = Math.min(height - 2, Math.floor(v));
    const i = a + b * width,
      fx = u - a,
      fz = v - b;
    const nw = grid[i],
      ne = grid[i + 1],
      sw = grid[i + width],
      se = grid[i + width + 1];
    return (
      (fx + fz <= 1
        ? nw + fx * (ne - nw) + fz * (sw - nw)
        : se + (1 - fx) * (sw - se) + (1 - fz) * (ne - se)) * 0.01
    );
  };
}
export type Height = ReturnType<typeof elevation>;

// Cast against the height field instead of projecting clicks onto a sea-level plane.
export function groundPick(
  ground: Height,
  eye: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
): Point | null {
  let low = 0;
  const gap = (t: number) => eye.y + t * dir.y - ground(eye.x + t * dir.x, eye.z + t * dir.z);
  for (let t = 0.25; t <= 300; t += 0.5) {
    if (gap(t) <= 0) {
      let high = t;
      for (let n = 0; n < 9; n++) {
        const mid = (low + high) / 2;
        if (gap(mid) > 0) low = mid;
        else high = mid;
      }
      return [eye.x + high * dir.x, eye.z + high * dir.z];
    }
    low = t;
  }
  return null;
}
