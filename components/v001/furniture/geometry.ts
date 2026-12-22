import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Finish, seeded } from './materials';

export type Vec = [number, number, number];
export type Tint = T.ColorRepresentation;
const zero: Vec = [0, 0, 0];
export const mix = (a: Tint, b: Tint, t: number) => new T.Color(a).lerp(new T.Color(b), t);
export const tone = (color: Tint, light: number) => new T.Color(color).multiplyScalar(light);
export const clamp = T.MathUtils.clamp;
export const tau = Math.PI * 2;
export const edges = [-1, 1];

// Dense samples in each fillet and a sparse flat section in the middle. This
// also leaves enough vertices across an upholstered face for bowed profiles.
function panel(size: Vec, r: number, cloth: boolean, arc: boolean) {
  const half = size.map((s) => s / 2);
  const radius = Math.min(r, 0.94 * Math.min(...half));
  const core = new T.Vector3(...half.map((s) => s - radius));
  const subdivisions = size.map((s, i) =>
    radius > 0
      ? 2 * (cloth ? 3 : 2) + Math.max(1, Math.ceil(s / (arc && i === 0 ? 0.065 : cloth ? 0.115 : Infinity)))
      : 1,
  );
  const [x, y, z] = subdivisions;
  const g = new T.BoxGeometry(...size, x, y, z);
  const { position, normal, uv } = g.attributes;
  const p = new T.Vector3(),
    n = new T.Vector3(),
    foot = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i);
    const face = n.x ? 0 : n.y ? 1 : 2;
    if (radius > 0) {
      for (let axis = 0; axis < 3; axis++) {
        const s = p.getComponent(axis);
        const segments = subdivisions[axis],
          corner = cloth ? 3 : 2;
        const t = ((1 - Math.abs(s) / half[axis]) * segments) / 2;
        const value =
          t < corner
            ? half[axis] - (radius * t) / corner
            : ((segments - 2 * t) / (segments - 2 * corner)) * core.getComponent(axis);
        p.setComponent(axis, Math.sign(s) * value);
      }
      foot.copy(p);
      foot.x = clamp(foot.x, -core.x, core.x);
      foot.y = clamp(foot.y, -core.y, core.y);
      foot.z = clamp(foot.z, -core.z, core.z);
      n.subVectors(p, foot).normalize();
      p.copy(foot).addScaledVector(n, radius);
      if (cloth) {
        const sx = foot.x / core.x,
          sy = foot.y / core.y,
          sz = foot.z / core.z;
        const bulge = Math.sqrt(
          Math.max(0, (1 - 0.93 * sx * sx) * (1 - 0.93 * sy * sy) * (1 - 0.93 * sz * sz)),
        );
        p.addScaledVector(n, radius * 0.36 * bulge);
        n.x += ((sx * radius) / half[0]) * 0.23;
        n.y += ((sy * radius) / half[1]) * 0.23;
        n.z += ((sz * radius) / half[2]) * 0.23;
        n.normalize();
      }
      position.setXYZ(i, p.x, p.y, p.z);
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    // Keep grain in local metres so that timber and linen retain their scale.
    const scale = cloth ? 4 : 1.3;
    uv.setXY(i, (face === 0 ? p.z : p.x) * scale, (face === 1 ? p.z : p.y) * scale);
  }
  return g;
}

// Positive x follows the sweep of the seat. z points towards its centre
// of curvature. Normals must use the inverse transpose of this deformation.
function curveSeat(g: T.BufferGeometry, r: number) {
  const { position, normal } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const angle = position.getX(i) / r;
    const depth = r - position.getZ(i);
    const s = Math.sin(angle),
      c = Math.cos(angle);
    position.setXYZ(i, depth * s, position.getY(i), r - depth * c);
    const nx = (normal.getX(i) * r) / Math.max(0.01, depth),
      ny = normal.getY(i),
      nz = normal.getZ(i);
    const inv = 1 / Math.hypot(nx, ny, nz);
    normal.setXYZ(i, (nx * c - nz * s) * inv, ny * inv, (nx * s + nz * c) * inv);
  }
}

export class Pieces {
  private layers = new Map<Finish, T.BufferGeometry[]>();
  readonly random: () => number;
  constructor(
    id: string,
    readonly radius = 0,
  ) {
    this.random = seeded(id);
  }

  add(finish: Finish, color: Tint, geom: T.BufferGeometry, pos: Vec = zero, rot: Vec = zero, ambient = 0.0) {
    const { position, normal } = geom.attributes;
    if (!geom.attributes.color) {
      const c = new T.Color(color),
        data = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) {
        const amount = 1 - ambient * clamp(0.46 - normal.getY(i) * 0.54, 0, 1);
        data[3 * i] = c.r * amount;
        data[3 * i + 1] = c.g * amount;
        data[3 * i + 2] = c.b * amount;
      }
      geom.setAttribute('color', new T.BufferAttribute(data, 3));
    }
    geom.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot, 'YXZ'))).translate(...pos);
    if (!this.layers.has(finish)) this.layers.set(finish, []);
    this.layers.get(finish)!.push(geom);
  }

  box(finish: Finish, color: Tint, pos: Vec, size: Vec, r = 0.006, rot: Vec = zero) {
    const soft = finish === 'linen' || finish === 'pinstripe';
    const piece = panel(size, r, soft, !!this.radius);
    this.add(finish, color, piece, pos, rot, soft ? 0.25 : 0.08);
    return piece;
  }

  rod(finish: Finish, color: Tint, from: Vec, to: Vec, r: number, top = r, sides = 10) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to);
    const direction = b.clone().sub(a);
    const cylinder = new T.CylinderGeometry(top, r, direction.length(), sides);
    cylinder.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), direction.normalize()),
    );
    this.add(finish, color, cylinder, a.lerp(b, 0.5).toArray());
  }

  lathe(finish: Finish, color: Tint, pos: Vec, profile: [number, number][], ratio = 1, sides = 48) {
    const g = new T.LatheGeometry(
      profile.map(([r, h]) => new T.Vector2(r, h)),
      sides,
    );
    g.scale(1, 1, ratio);
    this.add(finish, color, g, pos, zero, 0.15);
    return g;
  }

  // Soft shadows at floor level. A feathered superellipse hugs square feet,
  // round pots or an entire arcing section, and remains visible on thin rugs.
  contact(x: number, z: number, w: number, d: number, strength: number, round = false, y = 0.008) {
    const g = new T.PlaneGeometry(w * 1.52, d * 1.52, Math.max(14, Math.ceil(w * 10)), 14).rotateX(
      -Math.PI / 2,
    );
    const p = g.attributes.position,
      rgba = new Float32Array(4 * p.count);
    for (let i = 0; i < p.count; i++) {
      const u = (2 * p.getX(i)) / w,
        v = (2 * p.getZ(i)) / d;
      const dist = round ? Math.hypot(u, v) : Math.pow(u ** 6 + v ** 6, 1 / 6);
      rgba[4 * i + 3] = strength * (1 - T.MathUtils.smoothstep(dist, 0.58, 1.5));
    }
    g.setAttribute('color', new T.BufferAttribute(rgba, 4));
    this.add('shade', 0x000000, g, [x, y, z]);
  }

  finish() {
    return Array.from(this.layers, ([finish, parts]) => {
      const geometry = mergeGeometries(parts);
      if (this.radius > 0) curveSeat(geometry, this.radius);
      return { finish, geometry };
    });
  }
}
