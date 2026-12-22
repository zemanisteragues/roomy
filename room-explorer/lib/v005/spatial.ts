import type { Point } from '../navigation';
export const cell = 26;
const index = (x: number, z: number) => Math.floor(x / cell) * 10000 + Math.floor(z / cell);
export function spatial<T>() {
  const items = new Map<number, T[]>(),
    empty: T[] = [];
  return {
    add(item: T, points: Point[], pad = 4) {
      const xs = points.map((p) => p[0]),
        zs = points.map((p) => p[1]);
      const right = Math.floor((Math.max(...xs) + pad) / cell),
        bottom = Math.floor((Math.max(...zs) + pad) / cell);
      for (let i = Math.floor((Math.min(...xs) - pad) / cell); i <= right; i++)
        for (let k = Math.floor((Math.min(...zs) - pad) / cell); k <= bottom; k++) {
          const id = i * 10000 + k;
          if (!items.has(id)) items.set(id, []);
          items.get(id)!.push(item);
        }
    },
    near: (x: number, z: number) => items.get(index(x, z)) ?? empty,
  };
}
