import * as T from 'three';
import { tunnelMask } from '../../lib/v007/roads';
import { atmosphere } from '../../lib/v006/atmosphere';

// A single draw for either rain or snow. Wrap the lattice around the
// camera in world space so driving past a flake changes its apparent speed.
export function precipitation(coarse: boolean, tunnel = false) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = coarse ? 3600 : 6800;
  const clock = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    uniforms: { ...atmosphere, elapsed: clock },
    vertexShader: `
    ${tunnel ? tunnelMask : ''}
    uniform float elapsed, snow, rain;
    varying vec2 corner;
    varying float opacity;
    float hash(float n) {return fract(52.982*cos(n*.919+1.735)*17.358);}
    void main(){
      float id=float(gl_InstanceID)+1.;
      vec3 rnd=vec3(hash(id), hash(id+8192.), hash(id+16384.));
      float flake=step(rnd.z,snow/max(.001,rain+snow));
      float size=hash(id+24576.);
      vec3 cells=vec3(36.,16.,36.);
      vec3 v=vec3(1.08+size*.92,-mix(12.5,1.15,flake)*(.82+.44*size),-.48);
      vec3 p=rnd*cells+v*elapsed;
      p.xz+=flake*vec2(sin(id+1.4*elapsed),cos(id*2.+elapsed))*.44;
      vec3 local=mod(p-cameraPosition+cells*.5,cells)-cells*.5;
      vec3 eye=mat3(viewMatrix)*local;
      float d=length(local);
      float edge=(1.-smoothstep(13.,18.,d))*(1.-smoothstep(6.,8.,abs(local.y)));
      opacity=edge*smoothstep(.65,2.65,d)*(rain+snow)*mix(.31,.83,flake)*(.58+.42*size);
      ${tunnel ? 'if(local.y+cameraPosition.y<5.8)opacity*=1.-tunnelShade(local.xz+cameraPosition.xz);' : ''}
      corner=position.xy;
      // Streaks follow wind. Keep distant drops at sub-pixel width and
      // soften their edges without requiring a separate texture.
      float radius=mix(.008,.028,flake)*(.66+.55*size)+d*.00028;
      vec3 offset=vec3(position.xy*radius,0.);
      offset-=(mat3(viewMatrix)*v)*position.y*.009*(1.-flake);
      gl_Position=projectionMatrix*vec4(eye+offset,1.);
    }`,
    fragmentShader: `
    uniform float night;
    varying vec2 corner;
    varying float opacity;
    void main(){
      float soft=1.-smoothstep(.06,1.,dot(corner,corner));
      gl_FragColor=vec4(mix(vec3(1.1,1.22,1.38),vec3(.36,.47,.68),night),soft*opacity);
    }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Boston precipitation';
  mesh.frustumCulled = false;
  mesh.renderOrder = 30;
  mesh.visible = false;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function update(dt: number) {
    mesh.visible = atmosphere.rain.value + atmosphere.snow.value > 0.001;
    if (mesh.visible) clock.value += dt * (reduced ? 0.38 : 1);
  }
  return { mesh, update };
}
