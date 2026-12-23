import { clamp, newInput, step, type Input, type Mode, type Point, type Pose } from '../navigation';
import type { Plan, RoomObject } from './types';

const WALK = 0.22;
const DRIVE = 0.315; // Half the diagonal of the miniature car, including its mirrors.
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// The renderer's rotation about +Y sends local +Z toward +X. The circular
// sofa's origin is at the centre of its middle cushion, not the arc centre.
export function footprint(o: RoomObject): Point[] {
  const c = Math.cos(o.yaw),
    s = Math.sin(o.yaw);
  const world = (x: number, z: number): Point => [o.x + c * x + s * z, o.z - s * x + c * z];
  const w = o.width / 2,
    d = o.depth / 2;
  if (o.style === 'arc' && o.arc) {
    const span = o.arc,
      r = o.width / span,
      n = Math.max(5, Math.ceil(span / 0.09));
    const strip = (radius: number) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = span * (i / n - 0.5);
        return world(radius * Math.sin(a), r - radius * Math.cos(a));
      });
    return [...strip(r + d), ...strip(Math.max(0.001, r - d)).reverse()];
  }
  if (o.shape === 'ellipse')
    return Array.from({ length: 40 }, (_, i) => {
      const a = (i * Math.PI) / 20;
      return world(w * Math.cos(a), d * Math.sin(a));
    });
  return [world(-w, -d), world(w, -d), world(w, d), world(-w, d)];
}

function edges(points: Point[]) {
  return points.map(([x, z], i) => {
    const [endX, endZ] = points[(i + 1) % points.length];
    const dx = endX - x,
      dz = endZ - z;
    return { x, z, dx, dz, inv: 1 / (dx * dx + dz * dz || 1) };
  });
}

function ring(points: Point[]) {
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
    edges: edges(points),
  };
}

// Signed clearance in the floor plane. Concave polygons and either winding
// work for both the reconstructed room and the MVP's radial outline.
class Floor {
  private rings;
  constructor(
    readonly boundary: Point[],
    objects: RoomObject[],
  ) {
    this.rings = [ring(boundary), ...objects.filter((o) => o.solid).map((o) => ring(footprint(o)))];
  }

  clearance(x: number, z: number, limit = Infinity) {
    let gap = limit,
      nx = 0,
      nz = 0;
    for (const shape of this.rings) {
      // The grid only needs a narrow band of exact distances. Skip distant
      // pieces of furniture before inspecting all their edges.
      const wall = shape === this.rings[0];
      if (
        !wall &&
        gap >= 0 &&
        (x + gap < shape.minX || x - gap > shape.maxX || z + gap < shape.minZ || z - gap > shape.maxZ)
      )
        continue;
      let inside = false,
        closest = Infinity,
        rx = 0,
        rz = 0;
      for (const e of shape.edges) {
        const u = x - e.x,
          v = z - e.z;
        const crosses = v < 0 !== v < e.dz;
        if (crosses && u < (v * e.dx) / e.dz) inside = !inside;
        const t = clamp((u * e.dx + v * e.dz) * e.inv, 0, 1);
        const ax = u - t * e.dx,
          az = v - t * e.dz;
        const squared = ax * ax + az * az;
        if (squared < closest) {
          closest = squared;
          rx = ax;
          rz = az;
        }
      }
      const signed = Math.sqrt(closest) * (inside === wall ? 1 : -1);
      if (signed < gap) {
        gap = signed;
        nx = rx / (gap || 1);
        nz = rz / (gap || 1);
      }
    }
    return { gap, nx, nz };
  }

  // Endpoints are known to be clear. Test edge crossings and the closest
  // approach of each obstacle vertex to the swept disk's line segment.
  clearLine(a: Point, b: Point, radius: number) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len2 = dx * dx + dz * dz;
    if (!len2) return true;
    for (const shape of this.rings)
      for (const e of shape.edges) {
        const x = e.x - a[0],
          z = e.z - a[1],
          h = dx * z - dz * x,
          proj = x * dx + z * dz;
        if (proj > 0 && proj < len2 && h * h < radius * radius * len2) return false;
        const det = dx * e.dz - dz * e.dx;
        if (!det) continue;
        const t = (x * e.dz - z * e.dx) / det,
          u = -h / det;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) return false;
      }
    return true;
  }
}

// The same occupancy grid measures reachable area and routes clicks. Only
// the connected component containing the chosen spawn contributes to area.
class Grid {
  readonly points: Point[] = [];
  private gap: Float64Array;
  private columns: number;
  private stepDistance: number;
  readonly cellArea: number;

  constructor(
    private floor: Floor,
    private radius: number,
  ) {
    const xs = floor.boundary.map((p) => p[0]),
      zs = floor.boundary.map((p) => p[1]);
    const x0 = Math.min(...xs),
      z0 = Math.min(...zs);
    const width = Math.max(...xs) - x0,
      depth = Math.max(...zs) - z0;
    this.columns = Math.min(200, Math.ceil(width / 0.07));
    const rows = Math.min(200, Math.ceil(depth / 0.07));
    const dx = width / this.columns,
      dz = depth / rows;
    this.cellArea = dx * dz;
    this.stepDistance = Math.max(dx, dz);
    this.gap = new Float64Array(rows * this.columns);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < this.columns; i++) {
        const p: Point = [x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dz];
        this.gap[this.points.length] = floor.clearance(...p, radius + this.stepDistance).gap;
        this.points.push(p);
      }
  }

  closest(p: Point, visible = false, connected?: Int32Array) {
    let best = -1,
      dist = Infinity;
    for (let i = 0; i < this.points.length; i++) {
      if (this.gap[i] < this.radius || connected?.[i] === -1) continue;
      const q = this.points[i];
      const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
      if (d < dist && (!visible || this.floor.clearLine(p, q, this.radius))) {
        best = i;
        dist = d;
      }
    }
    return best;
  }

  flood(start: number) {
    const from = new Int32Array(this.points.length).fill(-1);
    if (start < 0) return from;
    const queue = [start],
      cols = this.columns;
    from[start] = start;
    for (let n = 0; n < queue.length; n++) {
      const i = queue[n];
      for (const j of [i - cols, i + cols, i - 1, i + 1]) {
        if (from[j] !== -1 || this.gap[j] < this.radius || Math.abs((i % cols) - (j % cols)) > 1) continue;
        // Most neighbouring cells are clear by the triangle inequality.
        const a = this.points[i],
          b = this.points[j];
        if (this.gap[i] < this.radius + this.stepDistance && !this.floor.clearLine(a, b, this.radius))
          continue;
        from[j] = i;
        queue.push(j);
      }
    }
    return from;
  }

  path(a: Point, b: Point) {
    const free = this.floor.clearance(...b).gap >= this.radius;
    const start = this.closest(a, true);
    if (start < 0) return [];
    const from = this.flood(start);
    const end = this.closest(b, free, from);
    if (end < 0) return [];
    const reverse = free ? [b] : [];
    for (let i = end; i !== start; i = from[i]) reverse.push(this.points[i]);
    reverse.push(this.points[start]);

    // Pull the path taut, so straight stretches have no grid turns.
    const route: Point[] = [];
    while (reverse.length) {
      const i = reverse.findIndex((p) => this.floor.clearLine(a, p, this.radius));
      if (i === -1) return [];
      a = reverse[i];
      route.push(a);
      reverse.length = i;
    }
    return route;
  }
}

export function reachableArea(
  boundary: Point[],
  objects: RoomObject[],
  radius = WALK,
  spawn: Point = [0, 0],
) {
  const grid = new Grid(new Floor(boundary, objects), radius);
  const from = grid.flood(grid.closest(spawn));
  return from.reduce((n, i) => n + Number(i !== -1), 0) * grid.cellArea;
}

export class Motion {
  readonly pose: Pose = { x: 0, z: 0, yaw: 0, pitch: 0, speed: 0 };
  readonly motion = { speed: 0, steering: 0 };
  route: Point[] = [];
  private floor: Floor;
  private grid?: Grid;
  private vx = 0;
  private vz = 0;
  private orbit = 0;
  private mode: Mode = 'walk';

  private follow = false;

  constructor(public plan: Plan) {
    this.floor = new Floor(plan.boundary, plan.objects);
    this.reset();
  }
  // The inspector can remove a false positive or restore an obstacle.
  // Keep the current pose unless the restored object covers it.
  updatePlan(plan: Plan) {
    if (this.plan === plan) return;
    this.cancel();
    const boundary = this.plan.boundary === plan.boundary ? this.floor.boundary : plan.boundary;
    this.plan = plan;
    this.floor = new Floor(boundary, plan.objects);
    this.grid = undefined;
    if (!this.isFree(this.pose.x, this.pose.z)) this.reset();
  }
  // Extend just the collision boundary at open thresholds. Keep the plan's
  // original outline for the renderer, inspector and room measurements.
  setBoundary(boundary: Point[]) {
    this.floor = new Floor(boundary, this.plan.objects);
    this.grid = undefined;
    if (!this.isFree(this.pose.x, this.pose.z)) this.reset();
  }
  continueFrom(previous: Motion, rotation: number, x: number, z: number) {
    const c = Math.cos(rotation),
      s = Math.sin(rotation);
    this.vx = previous.vx * c - previous.vz * s;
    this.vz = previous.vx * s + previous.vz * c;
    Object.assign(this.pose, previous.pose, { x, z, yaw: previous.pose.yaw + rotation });
  }
  get heading() {
    return this.pose.yaw + this.orbit;
  }
  private get radius() {
    return this.mode === 'drive' ? DRIVE : WALK;
  }
  isFree(x: number, z: number) {
    return this.floor.clearance(x, z).gap >= this.radius;
  }
  private freeStart(p: Point) {
    if (this.isFree(...p)) return p;
    const grid = new Grid(this.floor, this.radius);
    const i = grid.closest(p);
    if (i === -1) throw new Error('No open floor for this room.');
    return grid.points[i];
  }
  reset() {
    const [x, z] = this.freeStart(this.plan.spawn);
    Object.assign(this.pose, {
      x,
      z,
      yaw: this.plan.heading,
      pitch: this.mode === 'drive' ? 0 : -0.13,
      speed: 0,
    });
    this.orbit = this.vx = this.vz = this.motion.speed = this.motion.steering = 0;
    this.route = [];
  }
  cancel() {
    if (this.route.length) this.vx = this.vz = 0;
    this.route = [];
  }
  dispose() {
    this.grid = undefined;
    this.cancel();
  }
  private pathTo(x: number, z: number): Point[] {
    const start: Point = [this.pose.x, this.pose.z],
      end: Point = [x, z];
    if (this.isFree(x, z) && this.floor.clearLine(start, end, WALK)) return [end];
    this.grid ??= new Grid(this.floor, WALK);
    return this.grid.path(start, end);
  }
  canReach(x: number, z: number) {
    return this.isFree(x, z) && this.pathTo(x, z).length > 0;
  }
  goTo(x: number, z: number) {
    this.cancel();
    if (this.mode === 'drive' || !Number.isFinite(x + z)) return false;
    this.follow = true;
    this.route = this.pathTo(x, z);
    return !!this.route.length;
  }
  chaseDistance(max: number) {
    const { x, z } = this.pose;
    const dx = -Math.sin(this.heading),
      dz = Math.cos(this.heading);
    // A clearance-sized step never crosses a surface, even at a sharp turn.
    let t = 0;
    for (let i = 0; i < 32 && t < max; i++) {
      const d = this.floor.clearance(x + dx * t, z + dz * t).gap - 0.075;
      if (d < 0.001) break;
      t += d;
    }
    return Math.min(max, t);
  }

  private move(dx: number, dz: number) {
    const p = this.pose;
    let x = p.x + dx,
      z = p.z + dz;
    // Movement per step stays within the disk radius. Project out only
    // along the contact normal, preserving lateral motion along the edge.
    for (let i = 0; i < 6; i++) {
      const { gap, nx, nz } = this.floor.clearance(x, z);
      if (gap >= this.radius) {
        p.speed = Math.hypot(x - p.x, z - p.z) / step;
        p.x = x;
        p.z = z;
        return;
      }
      x += nx * (this.radius - gap + 0.00001);
      z += nz * (this.radius - gap + 0.00001);
    }
    p.speed = 0;
  }

  advance(input: Input, mode: Mode, walkSpeed = 1.45, routeSpeed = 1.8) {
    const p = this.pose,
      m = this.motion,
      drive = mode === 'drive';
    if (mode !== this.mode) {
      this.mode = mode;
      [p.x, p.z] = this.freeStart([p.x, p.z]);
      p.yaw = this.heading;
      p.pitch = drive ? 0 : -0.13;
      this.vx = this.vz = this.orbit = m.speed = m.steering = 0;
      input.zoom = 1;
      this.cancel();
    }
    if (input.reset) {
      Object.assign(input, newInput());
      this.reset();
      return;
    }
    if (input.target) {
      this.goTo(...input.target);
      input.target = null;
    }
    const down = (key: string) => Number(input.keys.has(key));
    const turn = down('ArrowRight') - down('ArrowLeft');
    const side = down('KeyD') - down('KeyA') + input.stick[0];
    const forward = clamp(
      down('KeyW') + down('ArrowUp') - down('KeyS') - down('ArrowDown') - input.stick[1],
      -1,
      1,
    );
    const look = input.turn + (down('KeyL') - down('KeyJ')) * 1.5 * step;
    p.pitch = clamp(
      p.pitch + input.tilt + (down('KeyI') - down('KeyK')) * step,
      drive ? -0.55 : -1.42,
      drive ? 0.32 : 1.42,
    );
    input.turn = input.tilt = 0;
    if (drive) {
      this.orbit += look;
      if (forward && !look) this.orbit = angle(this.orbit) * 0.92;
      m.steering += (-clamp(side + turn, -1, 1) * 0.49 - m.steering) * 0.2;
      const brake = down('Space');
      m.speed +=
        ((brake ? 0 : forward * (forward > 0 ? 1.95 : 0.9)) - m.speed) *
        (brake ? 0.45 : forward ? 0.065 : 0.1);
      p.yaw -= ((Math.tan(m.steering) * m.speed) / 0.342) * step;
      this.move(Math.sin(p.yaw) * m.speed * step, -Math.cos(p.yaw) * m.speed * step);
      if (p.speed < Math.abs(m.speed) * 0.5) m.speed *= 0.45;
      return;
    }
    p.yaw += look + turn * 1.7 * step;
    if (turn || side || forward || down('Space')) this.cancel();
    if (this.route.length) {
      const [x, z] = this.route[0];
      const d = Math.hypot(x - p.x, z - p.z);
      // Follow bends gently. A drag takes priority until the next click.
      if (look) this.follow = false;
      if (this.follow && d > 0.1) {
        const bearing = Math.atan2(x - p.x, p.z - z);
        p.yaw += clamp(angle(bearing - p.yaw) * 0.076, -step * 2.4, step * 2.4);
      }
      const speed = Math.min(
        p.speed + step * 6,
        routeSpeed,
        this.route.length === 1 ? Math.sqrt(10 * d) : routeSpeed,
      );
      const k = Math.min(1, (speed * step) / Math.max(d, 0.000001));
      this.move((x - p.x) * k, (z - p.z) * k);
      this.vx = this.vz = 0;
      if (k === 1 || d < 0.000001) this.route.shift();
      return;
    }
    const speed = walkSpeed / Math.max(1, Math.hypot(forward, side));
    this.vx += ((Math.sin(p.yaw) * forward + Math.cos(p.yaw) * side) * speed - this.vx) * 0.21;
    this.vz += ((Math.sin(p.yaw) * side - Math.cos(p.yaw) * forward) * speed - this.vz) * 0.21;
    this.move(this.vx * step, this.vz * step);
  }
}
