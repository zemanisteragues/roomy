// Stage only the incoming strip of a square terrain grid. The live grid and
// its outer seam fans move together once the entire next window is present.
// A diagonal move adds at most 4 * radius + 1 patches, never a second grid.
export function terrainStream<T>(
  size: number,
  radius: number,
  build: (x: number, z: number) => T,
  release: (tile: T) => void,
) {
  const staged = new Map<number, { u: number; v: number; tile: T }>();
  const pending: [number, number][] = [];
  let nextX = Infinity,
    nextZ = Infinity;
  let lastX = Infinity,
    lastZ = Infinity;

  function discard() {
    for (const { tile } of staged.values()) release(tile);
    staged.clear();
    pending.length = 0;
    nextX = nextZ = Infinity;
  }

  const stream = {
    x: Infinity,
    z: Infinity,
    take(i: number, j: number) {
      const key = tileKey(i, j);
      const tile = staged.get(key)?.tile;
      staged.delete(key);
      return tile;
    },
    dispose() {
      discard();
      stream.x = stream.z = lastX = lastZ = Infinity;
    },
    // Returns true if this frame already spent its spare work on a patch.
    advance(x: number, z: number, refining = false) {
      const dx = x - lastX,
        dz = z - lastZ;
      lastX = x;
      lastZ = z;
      const a = Math.floor(x / size),
        b = Math.floor(z / size);
      const cx = stream.x,
        cz = stream.z;
      // On first load and large jumps the old grid doesn't cover the new
      // neighbourhood. Let the normal cold-load path fill it immediately.
      if (Math.abs(a - cx) > 1 || Math.abs(b - cz) > 1) {
        discard();
        stream.x = a;
        stream.z = b;
        return false;
      }
      const crossing = cx !== a || cz !== b;
      // Look about half a block ahead. A parked camera keeps any partially
      // warmed strip without starting another one or thrashing at a corner.
      let i = a,
        j = b;
      if (!crossing) {
        const travel = Math.hypot(dx, dz);
        if (travel < 0.01) {
          if (!pending.length || refining) return false;
          i = nextX;
          j = nextZ;
        } else {
          i = Math.floor(x / size + (0.46 * dx) / travel);
          j = Math.floor(z / size + (0.46 * dz) / travel);
          if (i === cx && j === cz) return false;
        }
      }
      if (i !== nextX || j !== nextZ) {
        // Retain common tiles if a turn changes an axial strip to a diagonal.
        for (const [id, { u, v, tile }] of staged) {
          if (Math.abs(u - i) > radius || Math.abs(v - j) > radius) {
            release(tile);
            staged.delete(id);
          }
        }
        pending.length = 0;
        nextX = i;
        nextZ = j;
        for (let u = i - radius; u <= i + radius; u++)
          for (let v = j - radius; v <= j + radius; v++)
            if ((Math.abs(u - cx) > radius || Math.abs(v - cz) > radius) && !staged.has(tileKey(u, v)))
              pending.push([u, v]);
      }
      if (!crossing && refining) return false;
      const patch = pending.pop();
      if (patch) staged.set(tileKey(...patch), { u: patch[0], v: patch[1], tile: build(...patch) });
      if (!pending.length && crossing) {
        stream.x = a;
        stream.z = b;
        // The caller takes all staged tiles synchronously at this boundary.
        nextX = nextZ = Infinity;
      }
      return !!patch;
    },
  };
  return stream;
}

// The bounded survey uses fewer than 200 tiles per axis.
export const tileKey = (i: number, j: number) => i * 10000 + j;
