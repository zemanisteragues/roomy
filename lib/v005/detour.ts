import type { Point } from '../navigation';

type Cell = { p: Point; id: number; cost: number; score: number; parent?: Cell };

// The open set is usually small on a sidewalk, but can grow considerably
// when the nearest opening in a block is around the other side.
class Frontier {
  cells: Cell[] = [];

  push(cell: Cell) {
    let i = this.cells.length;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.cells[parent].score <= cell.score) break;
      this.cells[i] = this.cells[parent];
      i = parent;
    }
    this.cells[i] = cell;
  }

  pop() {
    const first = this.cells[0];
    const last = this.cells.pop()!;
    if (!this.cells.length) return first;
    let i = 0;
    while (2 * i + 1 < this.cells.length) {
      let child = 2 * i + 1;
      if (this.cells[child + 1]?.score < this.cells[child].score) child++;
      if (this.cells[child].score >= last.score) break;
      this.cells[i] = this.cells[child];
      i = child;
    }
    this.cells[i] = last;
    return first;
  }
}

// This search joins the walker to a nearby destination or the sidewalk
// network. The citywide route stays on the much smaller street graph.
export function detour(from: Point, to: Point, free: (p: Point) => boolean): Point[] {
  const span = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (!Number.isFinite(span) || !free(to) || !free(from)) return [];
  if (!span) return [from];

  // A local click may have to round a small object, while a long approach
  // from an alley can span half a block before reaching a clear sidewalk.
  const local = span < 12;
  const step = local ? 0.48 : 0.65;
  const reach = 144;
  const radius = Math.ceil(reach / step);
  const width = radius * 2 + 1;
  const directions = [1, -1, width, -width];
  let budget = local ? 12000 : 48000;
  const open = (p: Point) => --budget >= 0 && free(p);

  // Probe either side of shortcuts so grazing a rotated bumper between
  // samples doesn't leave the walker caught at the corner. Both endpoints
  // are already clear and may be closer to a wall than the extra padding.
  function clear(a: Point, b: Point, pad = true) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const n = Math.ceil(Math.hypot(dx, dz) / (pad ? 0.12 : 0.03));
    if (!n) return true;
    const ox = dz / (2 * n),
      oz = -dx / (2 * n);
    for (let i = pad && a !== from ? 0 : 1; i < n; i++) {
      const x = a[0] + (dx * i) / n,
        z = a[1] + (dz * i) / n;
      if (!open([x, z]) || (pad && (!open([x + ox, z + oz]) || !open([x - ox, z - oz])))) return false;
    }
    return true;
  }
  if (clear(from, to)) return [from, to];
  if (Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])) > reach) return [];

  function simplify(end: Cell) {
    // Fold collinear cells before trying longer shortcuts so a long, straight
    // alley is checked once instead of once per cell.
    const turns: Point[] = [to];
    let direction = 0;
    for (let node: Cell | undefined = end; node; node = node.parent) {
      const d = node.parent ? node.id - node.parent.id : 0;
      if (d !== direction && (node !== end || node.p[0] !== to[0] || node.p[1] !== to[1])) turns.push(node.p);
      direction = d;
    }
    const route = [from];
    let i = turns.length - 1;
    while (i > 0) {
      let j = i - 1;
      while (j > 0 && clear(turns[i], turns[j - 1])) j--;
      // Long searches only probed midpoints. Validate any unshortened
      // sections at walking resolution before handing them to the follower.
      if (j === i - 1 && !local && !clear(turns[i], turns[j], false)) return [];
      route.push(turns[j]);
      i = j;
    }
    return route;
  }

  // Weighted best-first search with Manhattan distance on a four-way grid.
  // Only enqueue each cell once to keep work bounded for unreachable clicks.
  const frontier = new Frontier();
  const seen = new Set<number>();
  const start = radius * width + radius;
  frontier.push({ p: from, id: start, cost: 0, score: 0 });
  seen.add(start);
  while (frontier.cells.length && budget > 0) {
    const cell = frontier.pop();
    const [x, z] = cell.p;
    if (Math.hypot(x - to[0], z - to[1]) < step * 1.5 && clear(cell.p, to)) {
      return simplify(cell);
    }

    // Four-way movement avoids jumping diagonally through a corner.
    for (const d of directions) {
      const id = cell.id + d;
      const cost = cell.cost + 1;
      if (seen.has(id)) continue;
      const i = (id % width) - radius,
        j = Math.floor(id / width) - radius;
      if (Math.abs(i) >= radius || Math.abs(j) >= radius) continue;
      const p: Point = [from[0] + i * step, from[1] + j * step];
      if (!open(p)) {
        seen.add(id);
        continue;
      }
      if (local ? !clear(cell.p, p) : !open([(x + p[0]) / 2, (z + p[1]) / 2])) continue;
      const h = Math.abs(p[0] - to[0]) + Math.abs(p[1] - to[1]);
      seen.add(id);
      frontier.push({ p, id, cost, score: cost + (1.25 * h) / step, parent: cell });
    }
  }
  return [];
}
