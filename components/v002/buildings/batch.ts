import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { labelUV, type materials } from './materials';

type Paint = ReturnType<typeof materials>;
type Tiled = 'brick' | 'skyline' | 'text';
type Solid = Exclude<keyof Paint, Tiled>;
type InstanceData = { matrices: number[]; colors: number[] };
const pos = new T.Vector3(),
  scale = new T.Vector3(),
  rot = new T.Euler(0, 0, 0, 'YXZ'),
  q = new T.Quaternion(),
  mx = new T.Matrix4(),
  color = new T.Color();

// Batch by finish. Only masonry and typography need individual UV ranges.
export class Batch {
  private solids = new Map<Solid, InstanceData>();
  private tiled = new Map<Tiled, T.BufferGeometry[]>();
  instance(kind: Solid, tint: number) {
    let list = this.solids.get(kind);
    if (!list) {
      list = { matrices: [], colors: [] };
      this.solids.set(kind, list);
    }
    mx.toArray(list.matrices, list.matrices.length);
    color.setHex(tint).toArray(list.colors, list.colors.length);
  }
  panel(kind: Tiled, g: T.BufferGeometry, tint: number) {
    const rgb = new Float32Array(g.getAttribute('position').count * 3);
    color.setHex(tint);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    g.applyMatrix4(mx);
    if (!this.tiled.has(kind)) this.tiled.set(kind, []);
    this.tiled.get(kind)!.push(g);
  }
  finish(paint: Paint) {
    const group = new T.Group();
    const unit = new T.BoxGeometry();
    for (const [kind, { matrices, colors }] of this.solids) {
      const mesh = new T.InstancedMesh(unit, paint[kind], colors.length / 3);
      mesh.instanceMatrix.array.set(matrices);
      mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(colors), 3);
      mesh.castShadow = mesh.receiveShadow = kind === 'trim' || kind === 'brass';
      mesh.name = kind;
      group.add(mesh);
    }
    for (const [kind, panels] of this.tiled) {
      const mesh = new T.Mesh(mergeGeometries(panels), paint[kind]);
      mesh.castShadow = mesh.receiveShadow = kind !== 'text';
      mesh.name = kind;
      group.add(mesh);
    }
    return group;
  }
}

// Local +Z faces the street, +X is right when looking at a facade. The
// corner and its two rows share measurements without mirrored shop names.
export class Facade {
  private c: number;
  private s: number;
  constructor(
    private batch: Batch,
    private cx: number,
    private cz: number,
    private yaw: number,
    private floor = 0,
  ) {
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
  }
  private transform(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    turn = 0,
    tilt = 0,
    roll = 0,
  ) {
    pos.set(this.cx + this.c * x + this.s * z, this.floor + y, this.cz - this.s * x + this.c * z);
    rot.set(tilt, this.yaw + turn, roll, 'YXZ');
    mx.compose(pos, q.setFromEuler(rot), scale.set(w, h, d));
  }
  box(
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    kind: Solid = 'trim',
    turn = 0,
    tilt = 0,
    roll = 0,
  ) {
    this.transform(x, y, z, w, h, d, turn, tilt, roll);
    this.batch.instance(kind, tint);
  }
  wall(
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    kind: 'brick' | 'skyline' = 'brick',
  ) {
    this.transform(x, y, z, 1, 1, 1);
    const geo = new T.BoxGeometry(w, h, d);
    const { normal: n, uv } = geo.attributes;
    const [tw, th] = kind === 'brick' ? [1.89, 1.82] : [2.74, 3.3];
    for (let i = 0; i < uv.count; i++) {
      const u = (uv.getX(i) * (n.getX(i) ? d : w)) / tw;
      const v = (uv.getY(i) * (n.getY(i) ? d : h)) / th;
      uv.setXY(i, u, v);
    }
    this.batch.panel(kind, geo, tint);
  }
  sign(text: string, tint: number, x: number, y: number, z: number, w: number, h: number, turn = 0) {
    this.transform(x, y, z, 1, 1, 1, turn);
    const geo = new T.PlaneGeometry(w, h);
    labelUV(geo, text);
    this.batch.panel('text', geo, tint);
  }
}

export function dispose(groups: T.Group[], paint: Paint) {
  const textures = new Set<T.Texture>();
  const geos = new Set<T.BufferGeometry>();
  for (const group of groups)
    group.traverse((node) => {
      if (node instanceof T.InstancedMesh) node.dispose();
      if (node instanceof T.Mesh) geos.add(node.geometry);
    });
  for (const geo of geos) geo.dispose();
  for (const mat of Object.values(paint)) {
    if (mat.envMap) textures.add(mat.envMap);
    if (mat.map) textures.add(mat.map);
    mat.dispose();
  }
  for (const map of textures) map.dispose();
}
