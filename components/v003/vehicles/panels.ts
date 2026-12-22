import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type V = [number, number, number];
export const pi = Math.PI,
  sides = [-1, 1],
  dark = 0x161b20,
  trim = 0x293139,
  steel = 0xa5acb1;

export const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

// Merge details into one draw per finish. Normals stay smooth within each panel.
export class Parts {
  pieces: T.BufferGeometry[] = [];
  add(color: number, g: T.BufferGeometry) {
    const p = g.index ? g.toNonIndexed() : g;
    const tint = new T.Color(color === paint ? 0xffffff : color),
      n = p.attributes.position.count;
    const rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) tint.toArray(rgb, i * 3);
    const finish = surfaces[color] ?? [0.47, 0.12, 0];
    const values = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) values.set(finish, 3 * i);
    p.deleteAttribute('uv');
    p.setAttribute('finish', new T.BufferAttribute(values, 3));
    p.setAttribute('color', new T.BufferAttribute(rgb, 3));
    this.pieces.push(p);
  }
  box(c: number, pos: V, size: V, rot: V = [0, 0, 0], bevel = 0) {
    const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new T.BoxGeometry(...size);
    this.add(c, g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot))).translate(...pos));
  }
  rod(c: number, from: V, to: V, r: number, r2 = r, n = 8) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to),
      v = b.clone().sub(a);
    const g = new T.CylinderGeometry(r2, r, v.length(), n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()));
    this.add(c, g.translate(...a.lerp(b, 0.5).toArray()));
  }
  strip(c: number, rows: V[][]) {
    const n = rows[0].length;
    const faces: number[] = [];
    for (let i = 1; i < rows.length; i++)
      for (let j = 1; j < n; j++) {
        const k = i * n + j;
        faces.push(k - 1, k, k - n, k - n, k - n - 1, k - 1);
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(rows.flat(2), 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    this.add(c, g);
  }
  transform(x: number, y: number, z: number, yaw: number) {
    this.pieces.forEach((g) => g.rotateY(yaw).translate(x, y, z));
  }
  merge() {
    return mergeGeometries(this.pieces);
  }
}

// Roughness, metalness, and glow. Negative glow flags painted surfaces.
// This lets one instanced body share the draw for rubber seals, chrome,
// reflective glazing and the painted body, regardless of the paint colour.
export const paint = -1,
  glass = 0x3a4a57,
  lamp = 0xf2f4ec,
  red = 0xcf1724,
  amber = 0xdc8336,
  rubber = 0x16181a;
const surfaces: Record<number, V> = {
  [paint]: [0.265, 0.48, -1],
  [glass]: [0.095, 0.66, -2],
  [steel]: [0.216, 0.86, 0],
  [dark]: [0.46, 0.2, 0],
  [trim]: [0.32, 0.5, 0],
  [lamp]: [0.16, 0.28, 1.6],
  [red]: [0.24, 0.23, 0.55],
  [amber]: [0.3, 0.12, 0.58],
  [rubber]: [0.81, 0.04, 0],
};
export function paintMaterial() {
  const m = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      'attribute vec3 finish; varying vec3 surface;\n' +
      s.vertexShader.replace(
        '#include <color_vertex>',
        `
    #include <color_vertex>
    surface=finish;
    #ifdef USE_INSTANCING_COLOR
      if(finish.z!=-1.0)vColor.rgb=color.rgb;
    #endif`,
      );
    s.fragmentShader =
      'varying vec3 surface;\n' +
      s.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = surface.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = surface.y;')
        .replace(
          '#include <opaque_fragment>',
          `
      if(surface.z<-.5)outgoingLight+=reflectedLight.indirectSpecular*(surface.z< -1.5 ? 1.75 : .48);
      #include <opaque_fragment>`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance=diffuseColor.rgb * max(0.0,surface.z);',
        );
  };
  return m;
}
