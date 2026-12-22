import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type V = [number, number, number];
const up = new T.Vector3(0, 1, 0);

// Build a prototype once, then stamp all its parts in one draw call.
export class Model {
  parts: T.BufferGeometry[] = [];
  add(geometry: T.BufferGeometry, color: T.ColorRepresentation = 0xffffff) {
    const { position } = geometry.attributes;
    const rgb = new Float32Array(position.count * 3);
    const value = new T.Color(color);
    for (let i = 0; i < position.count; i++) value.toArray(rgb, i * 3);
    geometry.setAttribute('color', new T.BufferAttribute(rgb, 3));
    this.parts.push(geometry);
    return geometry;
  }
  box(color: number, center: V, size: V, rotation = 0) {
    this.add(new T.BoxGeometry(...size).rotateY(rotation).translate(...center), color);
  }
  tube(color: number, from: V, to: V, r: number, end = r, faces = 8) {
    const dir = new T.Vector3(...to).sub(new T.Vector3(...from)),
      l = dir.length();
    const g = new T.CylinderGeometry(end, r, l, faces, 1, true);
    g.translate(0, l / 2, 0).applyQuaternion(new T.Quaternion().setFromUnitVectors(up, dir.normalize()));
    return this.add(g.translate(...from), color);
  }
  finish() {
    return mergeGeometries(this.parts);
  }
}

export function canvas(width: number, height = width, willReadFrequently = false) {
  const el = document.createElement('canvas');
  el.width = width;
  el.height = height;
  return el.getContext('2d', { willReadFrequently })!;
}
export function colorMap(c: CanvasRenderingContext2D) {
  const map = new T.CanvasTexture(c.canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

export function instances(geometry: T.BufferGeometry, material: T.Material, count: number, cast = true) {
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  const tmp = new T.Object3D();
  function at(x: number, y: number, z: number, rotation = 0, sx = 1, sy = 1, sz = 1, color?: T.Color) {
    tmp.rotation.y = rotation;
    tmp.scale.set(sx, sy, sz);
    tmp.position.set(x, y, z);
    tmp.updateMatrix();
    if (color) mesh.setColorAt(mesh.count, color);
    mesh.setMatrixAt(mesh.count++, tmp.matrix);
  }
  mesh.count = 0;
  return { mesh, at };
}

// Street furniture beyond the next row of facades cannot be seen at street
// level. Compact instance buffers only when crossing a new 8 m cell. Preserve
// the original bounds for the renderer since the visible subset can change.
export function visibleStreets(objects: T.InstancedMesh[]) {
  const batches = objects.map((mesh) => {
    mesh.computeBoundingSphere();
    const matrices = mesh.instanceMatrix.array.slice(0, mesh.count * 16);
    const tints = mesh.instanceColor?.array.slice(0, mesh.count * 3);
    return { mesh, matrices, tints };
  });
  let lastX = Infinity,
    lastZ = Infinity,
    upstairs = false;
  return function update({ x, y, z }: T.Vector3) {
    const above = y > 6;
    if (Math.abs(x - lastX) < 8 && Math.abs(z - lastZ) < 8 && upstairs === above) return;
    lastX = x;
    lastZ = z;
    upstairs = above;
    for (const { mesh, matrices, tints } of batches) {
      let kept = 0;
      for (let k = 0; k < matrices.length; k += 16) {
        const dx = matrices[k + 12] - x,
          dz = matrices[k + 14] - z;
        if (dx * dx + dz * dz > 173 ** 2 || (!upstairs && Math.abs(dx) > 42 && Math.abs(dz) > 42)) continue;
        for (let j = 0; j < 16; j++) mesh.instanceMatrix.array[kept * 16 + j] = matrices[k + j];
        if (tints && mesh.instanceColor)
          for (let j = 0; j < 3; j++) mesh.instanceColor.array[kept * 3 + j] = tints[(k / 16) * 3 + j];
        kept++;
      }
      mesh.count = kept;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
}
