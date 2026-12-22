import * as T from 'three';
import { atmosphere } from '../../../lib/v006/atmosphere';
import type { City } from '../../../lib/v006/city';

// One shader for all the ironwork. Keep the light inside the glass, with a
// little warm bounce on the collars below it. No per-post Three.js lights.
export function lanternMaterial() {
  const m = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.37, roughness: 0.56 });
  m.onBeforeCompile = (s) => {
    s.uniforms.night = atmosphere.night;
    s.uniforms.dusk = atmosphere.dusk;
    s.vertexShader =
      'varying float bulb;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        bulb = step(.98,color.r)*4.8 + .041*smoothstep(1.5,4.1,position.y);`,
      );
    s.fragmentShader =
      'uniform float night,dusk; varying float bulb;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        totalEmissiveRadiance = vec3(1.,.55,.21)*bulb*max(night,.55*dusk);`,
      );
  };
  return m;
}

const blend = {
  transparent: true,
  blending: T.AdditiveBlending,
  depthWrite: false,
  uniforms: { night: atmosphere.night, dusk: atmosphere.dusk, wet: atmosphere.wet, mist: atmosphere.fog },
};

// Share positions with the existing street-light batch. Face the viewer,
// retain depth testing for occlusion and fade before the streaming radius.
export function halos(lamps: T.InstancedMesh) {
  const material = new T.ShaderMaterial({
    ...blend,
    vertexShader: `
      varying vec2 offset;
      varying float strength;
      uniform float night,dusk,mist;
      void main() {
        vec4 center = modelViewMatrix * instanceMatrix * vec4(0.,4.25,0.,1.);
        float d = length(center.xyz);
        strength = max(night, .6*dusk) * (1.-smoothstep(120.,190.,d));
        offset = position.xy*2.;
        center.xy += offset*(1.83+.002*d+mist*.9);
        center.z += .205;
        gl_Position = projectionMatrix*center;
      }
    `,
    fragmentShader: `
      varying vec2 offset;
      varying float strength;
      uniform float mist;
      void main() {
        float r2 = dot(offset,offset);
        float halo = (.14+.12*mist)*exp(-6.*r2) + .32*exp(-46.*r2);
        halo += .041*exp(-65.*abs(offset.y)-3.*abs(offset.x));
        gl_FragColor = vec4(vec3(1.,.52,.17)*halo*strength,1.);
      }
    `,
  });
  const batch = new T.InstancedMesh(new T.PlaneGeometry(), material, 0);
  batch.instanceMatrix = lamps.instanceMatrix;
  batch.frustumCulled = false;
  batch.name = 'Lantern glow';
  return batch;
}

// Draw only over the few metres around each lantern. Match the terrain's
// absolute 2 m grid and triangle diagonal exactly, even across tile seams.
const radius = 5;
const row = radius * 2 + 1;
const vertices = row * row;
const limit = 128;
const indicesPerPatch = (row - 1) ** 2 * 6;
export function pools(ground: City['ground']) {
  const geometry = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array(vertices * limit * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const offsets = new T.BufferAttribute(new Float32Array(vertices * limit * 2), 2).setUsage(
    T.DynamicDrawUsage,
  );
  const indices = new Uint16Array(indicesPerPatch * limit);
  let k = 0;
  for (let p = 0; p < limit; p++) {
    for (let j = 0; j < row - 1; j++) {
      for (let i = 0; i < row - 1; i++) {
        const n = p * vertices + i + j * row;
        indices[k++] = n;
        indices[k++] = n + row;
        indices[k++] = n + 1;
        indices[k++] = n + row;
        indices[k++] = n + row + 1;
        indices[k++] = n + 1;
      }
    }
  }
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  geometry.setAttribute('position', points);
  geometry.setAttribute('uv', offsets);
  geometry.setDrawRange(0, 0);
  const material = new T.ShaderMaterial({
    ...blend,
    polygonOffset: true,
    polygonOffsetUnits: -1,
    polygonOffsetFactor: -1,
    vertexShader: `
      varying vec2 delta;
      varying vec2 toward;
      varying float gain;
      varying vec3 road;
      uniform float night,dusk;
      void main(){
        road=position;
        delta=uv;
        vec2 eye=cameraPosition.xz-position.xz+delta;
        float d=length(eye);
        toward=eye/max(.1,d);
        gain=max(night,dusk*.56)*(1.-smoothstep(63.,90.,d));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec2 delta;
      varying vec2 toward;
      varying float gain;
      varying vec3 road;
      uniform float wet;
      void main(){
        float r2=dot(delta,delta);
        float spill = .114/(1.+.14*r2);
        float stretch=dot(delta,toward);
        float width=dot(delta,vec2(-toward.y,toward.x));
        // Grazing-angle streaks in wet asphalt run toward the viewer.
        float streak=exp(-width*width*1.24)*smoothstep(0.,2.5,stretch);
        float ripple=sin(road.x*7.+sin(road.z*18.))*sin(road.z*8.+sin(road.x*22.));
        float glint=streak*wet*(.148+.11*ripple);
        float edge=(1.-smoothstep(25.,80.,r2))*smoothstep(.0,.22,road.y);
        gl_FragColor = vec4(vec3(1.,.52,.175)*gain*edge*(spill+glint),1.);
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = 'Lantern pools';
  function update(lamps: T.InstancedMesh, x: number, z: number) {
    const transforms = lamps.instanceMatrix.array;
    let count = 0;
    for (let i = 0; i < lamps.count && count < limit; i++) {
      const u = transforms[i * 16 + 12],
        v = transforms[i * 16 + 14];
      if ((u - x) ** 2 + (v - z) ** 2 > 97 ** 2) continue;
      const cx = Math.round(u / 2) * 2,
        cz = Math.round(v / 2) * 2;
      let n = count++ * vertices;
      for (let b = -radius; b <= radius; b++) {
        for (let a = -radius; a <= radius; a++) {
          const sx = cx + 2 * a,
            sz = cz + 2 * b;
          points.setXYZ(n, sx, ground(sx, sz), sz);
          offsets.setXY(n++, sx - u, sz - v);
        }
      }
    }
    geometry.setDrawRange(0, count * indicesPerPatch);
    for (const attr of [points, offsets]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * vertices * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
  return { mesh, update };
}
