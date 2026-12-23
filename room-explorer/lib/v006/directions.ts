import type { Point } from '../navigation';
import type { City, Street } from './city';

type Node = {
  p: Point;
  neighbors: { node: Node; cost: number }[];
  component: number;
  distance: number;
  toward?: Node;
};
type Edge = { a: Node; b: Node; cost: number };
type Snap = { edge: Edge; p: Point; t: number };

function network(city: City) {
  const nodes = new Map<string, Node>();
  const edges = new Map<Street, Edge[]>();
  function vertex(p: Point) {
    const id = p.join(',');
    let node = nodes.get(id);
    if (!node) {
      node = { p, neighbors: [], component: 0, distance: Infinity };
      nodes.set(id, node);
    }
    return node;
  }

  for (const street of city.streets) {
    const width = city.roadWidth(street.name);
    // Highway hints can join the street network only through shared
    // survey endpoints. A visual crossing under the deck isn't a turn.
    const highway = city.v007 && /^Interstate 93 (North|South)$/.test(street.name);
    if (
      width < 4 ||
      (!highway && /\b(private|ramp|tunnel|interstate|expressway|footway|path)\b/i.test(street.name))
    )
      continue;
    const segments: Edge[] = [];
    edges.set(street, segments);
    // Some home doors face public alleys. Keep those accessible but avoid
    // using them as shortcuts. Ignore one-way codes, as in manual driving.
    const narrow = width < 6;
    for (let i = 1; i < street.path.length; i++) {
      const p = street.path[i - 1],
        q = street.path[i];
      const dx = q[0] - p[0],
        dz = q[1] - p[1];
      const length = Math.hypot(dx, dz);
      if (!length) continue;
      // Discs cover the space between survey vertices. Split at obstructions
      // so a blocked alley can still be approached from its open end.
      const steps = Math.ceil(length / (narrow ? 1.4 : 4));
      const at = (k: number): Point =>
        k === 0 ? p : k === steps ? q : [p[0] + (dx * k) / steps, p[1] + (dz * k) / steps];
      let first = 0;
      for (let k = 0; k <= steps; k++) {
        const x = p[0] + (dx * k) / steps,
          z = p[1] + (dz * k) / steps;
        // The importer validates road centrelines against the full coastline.
        const blocked = city.blocked(x, z, narrow ? 1.3 : 2.5) || city.ground(x, z) <= 0.08;
        if (!blocked && k < steps) continue;
        const last = blocked ? k - 1 : k;
        if (last > first) {
          const a = vertex(at(first)),
            b = vertex(at(last));
          const cost = ((length * (last - first)) / steps) * (narrow ? 2 : 1);
          a.neighbors.push({ node: b, cost });
          b.neighbors.push({ node: a, cost });
          segments.push({ a, b, cost });
        }
        first = k + 1;
      }
    }
  }

  // Exclude disconnected fragments before snapping, especially at the coast.
  let component = 0,
    main = 0,
    longest = 0;
  for (const first of nodes.values()) {
    if (first.component) continue;
    first.component = ++component;
    const pending = [first];
    let total = 0;
    while (pending.length) {
      for (const { node, cost } of pending.pop()!.neighbors) {
        total += cost;
        if (!node.component) {
          node.component = component;
          pending.push(node);
        }
      }
    }
    if (total > longest) {
      longest = total;
      main = component;
    }
  }

  function snap([x, z]: Point, upper = false, component: number | null = main) {
    if (!city.onLand(x, z)) return;
    // A player can be off road in a park. Limit the reach of a hint so that
    // distant islands don't snap all the way across the harbor.
    const radius = 250;
    let best = radius ** 2,
      found: Snap | undefined;
    for (const street of city.nearStreets(x, z, radius)) {
      if (city.decks && upper !== (street.id === city.decks.id)) continue;
      for (const edge of edges.get(street) ?? []) {
        if (component !== null && edge.a.component !== component) continue;
        const [u, v] = edge.a.p;
        const dx = edge.b.p[0] - u,
          dz = edge.b.p[1] - v;
        const t = Math.max(0, Math.min(1, ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz)));
        const px = u + t * dx,
          pz = v + t * dz;
        const distance = (x - px) ** 2 + (z - pz) ** 2;
        if (distance >= best) continue;
        // A nearby road can be on the opposite bank. Never put the
        // beginning or end of a route across water from its requested point.
        const steps = Math.ceil(Math.sqrt(distance) / 3);
        let sameShore = true;
        for (let i = 1; i < steps; i++) {
          if (!city.onLand(x + ((px - x) * i) / steps, z + ((pz - z) * i) / steps)) {
            sameShore = false;
            break;
          }
        }
        if (sameShore) {
          best = distance;
          found = { edge, p: [px, pz], t };
        }
      }
    }
    return found;
  }
  return { nodes, snap };
}

// Run Dijkstra from the selected home once. Following the route from a new
// player position only needs a local road lookup and a chain of pointers.
function routeTo(nodes: Iterable<Node>, end: Snap) {
  for (const node of nodes) {
    node.distance = Infinity;
    node.toward = undefined;
  }
  const queue: { node: Node; distance: number }[] = [];
  function relax(node: Node, distance: number, toward?: Node) {
    if (distance >= node.distance) return;
    node.distance = distance;
    node.toward = toward;
    // Keep the small active frontier ordered, with the shortest distance last.
    let lo = 0,
      hi = queue.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (queue[mid].distance > distance) lo = mid + 1;
      else hi = mid;
    }
    queue.splice(lo, 0, { node, distance });
  }
  relax(end.edge.a, end.edge.cost * end.t);
  relax(end.edge.b, end.edge.cost * (1 - end.t));
  while (queue.length) {
    const { node, distance } = queue.pop()!;
    if (distance !== node.distance) continue;
    for (const next of node.neighbors) relax(next.node, distance + next.cost, node);
  }
}

export function directions(city: City): (from: Point, to: Point) => Point[] {
  const { nodes, snap } = network(city);
  let goal: Point | undefined, end: Snap | undefined;
  return (from, to) => {
    if (!goal || goal[0] !== to[0] || goal[1] !== to[1]) {
      goal = [...to];
      // A home across the harbor may still have a local road network.
      // Prefer the largest network for downtown and reject tiny broken
      // spans there. Fall back to local roads only on isolated shores.
      end = snap(to) ?? (city.v007 ? snap(to, false, null) : undefined);
      if (end) routeTo(nodes.values(), end);
    }
    if (!end) return [];
    const above = city.decks?.upper && !!city.decks.project(...from);
    let start = snap(from, above, end.edge.a.component);
    if (!start && city.v007) {
      // A disconnected driveway at the destination need not prevent a
      // hint along another nearby road on that same shore.
      const local = snap(from, above, null);
      const alternate = local && snap(to, false, local.edge.a.component);
      if (alternate) {
        routeTo(nodes.values(), alternate);
        end = alternate;
        start = local;
      }
    }
    if (!start) return [];
    const points: Point[] = [];
    function add([x, z]: Point) {
      const previous = points.at(-1);
      if (!previous || Math.hypot(x - previous[0], z - previous[1]) > 0.001) points.push([x, z]);
    }
    add(start.p);
    if (start.edge !== end.edge) {
      const { a, b, cost } = start.edge;
      const viaA = a.distance + cost * start.t <= b.distance + cost * (1 - start.t);
      for (let n: Node | undefined = viaA ? a : b; n; n = n.toward) add(n.p);
    }
    add(end.p);
    return points;
  };
}
