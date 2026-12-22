import { buildings, bounds, grid, type Building } from './site';

type Plot = { left: number; top: number; right: number; bottom: number };
const occupied = new Map<string, Plot[]>();
const cache = new Map<string, Plot[]>();
const tag = (i: number, j: number) => i + ':' + j;
function block(x: number, z: number) {
  const col = grid.indexX(x),
    row = grid.indexZ(z);
  return [col - Number(x < grid.crossX(col)), row - Number(z < grid.crossZ(row))];
}

// Some peripheral GIS outlines continue beyond the displayed map.
// Keep a conservative envelope around each one before filling gaps.
function indexBuildings() {
  for (const { path } of buildings) {
    const xs = path.map((p) => p[0]),
      zs = path.map((p) => p[1]);
    const [i, j] = block(xs[0], zs[0]);
    const key = tag(i, j);
    if (!occupied.has(key)) occupied.set(key, []);
    occupied
      .get(key)!
      .push({ left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...zs), bottom: Math.max(...zs) });
  }
}

export function outskirts(i: number, j: number) {
  const key = tag(i, j);
  const prev = cache.get(key);
  if (prev) return prev;
  if (!occupied.size) indexBuildings();
  const lots: Plot[] = [];
  const neighbors = occupied.get(key) ?? [];
  const left = grid.crossX(i) + 11.6,
    right = grid.crossX(i + 1) - 11.6;
  const top = grid.crossZ(j) + 11.6,
    bottom = grid.crossZ(j + 1) - 11.6;
  const cols = Math.max(1, Math.round((right - left) / 15));
  const rows = Math.max(1, Math.round((bottom - top) / 22));
  const width = (right - left) / cols,
    depth = (bottom - top) / rows;
  for (let a = 0; a < cols; a++)
    for (let b = 0; b < rows; b++) {
      const x = left + a * width,
        z = top + b * depth;
      // No inferred lots on the surveyed part of the district. Keep the
      // central avenue median clear along the simulated extension too.
      if (
        j === -2 ||
        (x < bounds.right && x + width > bounds.left && z < bounds.bottom && z + depth > bounds.top)
      )
        continue;
      if (
        neighbors.some(
          (n) => n.left < x + width + 2 && n.right > x - 2 && n.top < z + depth + 2 && n.bottom > z - 2,
        )
      )
        continue;
      // Leave a through alley and service courts in generated blocks.
      if (b === Math.floor(rows / 2) && rows > 2) continue;
      lots.push({ left: x + 0.55, top: z + 2, right: x + width - 0.55, bottom: z + depth - 2 });
    }
  if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  cache.set(key, lots);
  return lots;
}

export function outsideBlocked(x: number, z: number) {
  if (x > bounds.left && x < bounds.right && z > bounds.top && z < bounds.bottom) return false;
  const [i, j] = block(x, z);
  return outskirts(i, j).some(
    (p) => x >= p.left - 0.32 && x <= p.right + 0.32 && z >= p.top - 0.32 && z <= p.bottom + 0.32,
  );
}

export function outsideBuildings(i: number, j: number): Building[] {
  return outskirts(i, j).map(({ left, top, right, bottom }, k) => {
    const seed = (Math.imul(13171, i) ^ Math.imul(21431, j) ^ Math.imul(62819, k)) >>> 0;
    return {
      id: 'generated:' + tag(i, j) + ':' + k,
      height: seed % 37 === 0 ? 37 + (seed % 21) : 10.25 + (seed % 5) * 3.28,
      path: [
        [left, top],
        [left, bottom],
        [right, bottom],
        [right, top],
      ],
    };
  });
}
