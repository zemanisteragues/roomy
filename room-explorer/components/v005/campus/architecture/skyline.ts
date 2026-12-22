import * as T from 'three';
import type { Building } from '../../../../lib/v005/site';
import { seeded } from '../../../v001/furniture/materials';

// Columbia Point has much longer sightlines than Back Bay. Keep a
// single lightweight batch of distant walls behind the detailed tiles.
// Match the measured rooflines and the same fallback height generator.
export function skyline(lots: Building[]) {
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const tint = new T.Color();
  for (const lot of lots) {
    const { path } = lot;
    if (path.length < 3) continue;
    const random = seeded(lot.id);
    const seed = random(),
      top = Math.max(2.6, lot.height || 12 + random() * 5);
    const winding = Math.sign(
      path.reduce((sum, [x, z], i) => {
        const [u, v] = path[(i + 1) % path.length];
        return sum + x * v - z * u;
      }, 0),
    );
    if (top > 34) tint.setHex(0x808d94);
    else tint.setHex(seed < 0.32 ? 0x8d6d5c : seed < 0.78 ? 0x845447 : 0x95655a);
    for (let i = 0; i < path.length; i++) {
      const a = path[i],
        b = path[(i + 1) % path.length];
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        w = Math.hypot(dx, dz);
      if (w < 0.01) continue;
      const shade = 0.54 + 0.71 * Math.max(0, (winding * (0.95 * dx + 0.3 * dz)) / w);
      const base = positions.length / 3;
      for (const [p, h] of [
        [a, 0],
        [b, 0],
        [b, top],
        [a, top],
      ] as const) {
        positions.push(p[0], h, p[1]);
        colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
        uv.push(p === a ? 0 : w / 3, h / 3.36);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const mat = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 4,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 cell; varying vec2 delta;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
     #include <begin_vertex>
     cell=uv;
     delta=position.xz-cameraPosition.xz;
   `,
      );
    shader.fragmentShader =
      'varying vec2 cell; varying vec2 delta;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
     if(dot(delta,delta)<32400.)discard;
     #include <color_fragment>
     vec2 edge=abs(fract(cell)-.5);
     vec2 aa=clamp(fwidth(cell)*.55,.02,.45);
     vec2 pane=1.-smoothstep(vec2(.27)-aa,vec2(.27)+aa,edge);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.052,.079,.105),pane.x*pane.y);
   `,
      );
  };
  return new T.Mesh(geo, mat);
}
