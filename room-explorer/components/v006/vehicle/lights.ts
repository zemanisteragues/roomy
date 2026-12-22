import * as T from 'three';
import { atmosphere } from '../../../lib/v006/atmosphere';

// One player and one outdoor scene. Every terrain tile reads the same pose
// and lamp strengths, including tiles first loaded while driving at night.
const roadToCar = { value: new T.Matrix4() };
const lamps = { value: new T.Vector3() };
const chassis = new T.Matrix4();

export function lampStrength(a = atmosphere) {
  return Math.max(
    a.night.value,
    0.33 * a.dusk.value,
    0.46 * a.rain.value,
    0.51 * a.fog.value,
    0.36 * a.snow.value,
  );
}

export function projectLights(pose: T.Matrix4 | null, effects: T.Vector3) {
  if (!pose) {
    lamps.value.setScalar(0);
    return;
  }
  chassis.copy(pose);
  roadToCar.value.copy(pose).invert();
  lamps.value.set(lampStrength(), effects.x, effects.y);
}

// A single broad light picks up walls, traffic and pedestrians. Keep it
// attached to the outdoor scene even at zero power, so switching time or
// entering the car never changes Three's light count or shader variants.
export function lowBeam() {
  const root = new T.Group();
  const light = new T.SpotLight(0xfff5de, 0, 32, 0.34, 0.69, 1.6);
  root.name = 'GT low beam';
  root.matrixAutoUpdate = false;
  light.position.set(0, 0.68, -2.18);
  light.target.position.set(0, 0.18, -11);
  root.add(light, light.target);
  function update() {
    light.intensity = 89 * lamps.value.x;
    root.matrix.copy(chassis);
    root.matrixWorldNeedsUpdate = true;
  }
  return { root, update, dispose: () => light.dispose() };
}

// Project two dipped beams directly onto the actual surface, so they
// remain in contact over grade changes. Lighting the albedo preserves
// the difference between paint, asphalt, grass and a snowy verge.
export function headlights(shader: T.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, { roadToCar, lamps, lensWet: atmosphere.wet });
  shader.fragmentShader =
    'uniform mat4 roadToCar; uniform vec3 lamps; uniform float lensWet;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
      if(lamps.x > .001 || lamps.y > .001 || lamps.z > .001){
        vec3 car = (roadToCar * vec4(land, 1.)).xyz;
        float forward = -car.z - 2.15;
        if (lamps.x > .001 && forward > 0. && forward < 38.) {
          float width = .41 + .274*forward;
          vec2 dx = (car.xx + vec2(-.66,.66)) / width;
          float focus = dot(exp2(-dx*dx*1.65),vec2(.64));
          float falloff = smoothstep(.45,3.7,forward)*(1.-smoothstep(10.,38.,forward));
          float cutoff = (1.-smoothstep(.36,.85,car.y + .006*forward)) * smoothstep(-2.1,-.5,car.y);
          outgoingLight += diffuseColor.rgb * vec3(1.25,1.24,1.13) * (lamps.x*focus*falloff*cutoff);
        } else if(car.z > 1.31 && car.z < 6.) {
          float aft = car.z - 2.46;
          float spread = abs(car.x)-.65;
          float reflection = exp2(-spread*spread*7.6-aft*aft*(1.18-.88*lensWet));
          reflection *= smoothstep(1.31,2.41,car.z)*(1.-smoothstep(4.5,6.,car.z));
          vec3 red = vec3(.125,.002,.001)*(lamps.x*.55+lamps.y*1.5);
          outgoingLight += (red + vec3(.058,.062,.067)*lamps.z)*reflection*(.65+lensWet);
        }
      }
      #include <opaque_fragment>`,
    );
}

// Four small camera-facing quads per traffic car. Lens centres travel with
// the actual vehicle geometry, including pitch and roll. All traffic shares
// one draw call, including the distant fleet, with no extra Three lights.
export function trafficLenses(capacity: number) {
  const points: number[] = [],
    indices: number[] = [];
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) {
      const i = points.length / 3;
      for (const y of [-1, 1]) for (const x of [-1, 1]) points.push(x, y, side * (end < 0 ? 1 : 2));
      indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  const dims = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  dims.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('vehicleSize', dims);
  const material = new T.ShaderMaterial({
    uniforms: { intensity: { value: 0 }, fogDensity: atmosphere.fog },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 vehicleSize;
      uniform float intensity, fogDensity;
      varying vec2 point;
      varying vec3 power;
      void main() {
        vec2 size = abs(vehicleSize.xy);
        float side=sign(position.z);
        float end=abs(position.z)<1.5 ? -1. : 1.;
        vec3 centre=vec3(.65*size.x*side, end<0.?vehicleSize.z:vehicleSize.w, end*(size.y+.055));
        mat4 mv=modelViewMatrix*instanceMatrix;
        vec4 eye=mv*vec4(centre,1.);
        float range=length(eye.xyz);
        float aim=dot(-normalize(eye.xyz),mv[2].xyz*end);
        float visibility=smoothstep(.24,.86,aim)*smoothstep(.35,1.,range);
        visibility*=1.-smoothstep(64.-46.*fogDensity,152.-86.*fogDensity,range);
        float stop=vehicleSize.x<0.?1.95:1.;
        power=(end<0.?vec3(1.04,1.,.89):vec3(.94,.023,.006)*stop)*visibility*intensity;
        if (visibility<=0. || intensity<=0.) {
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        point=position.xy;
        eye.xy+=point*vec2(1.,.74)*(.51+.005*range+.2*fogDensity);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 point;
      varying vec3 power;
      void main() {
        float r=dot(point,point);
        float halo=.24*exp2(-6.*r);
        float core=1.2*exp2(-39.*r-143.*point.y*point.y);
        gl_FragColor=vec4(power*(halo+core),1.);
      }`,
  });
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.name = 'Traffic lamps';
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  function draw(
    matrix: T.Matrix4,
    model: { w: number; l: number; headY: number; tailY: number },
    braking: boolean,
  ) {
    const i = mesh.count++;
    mesh.setMatrixAt(i, matrix);
    dims.setXYZW(i, braking ? -model.w : model.w, model.l, model.headY, model.tailY);
  }
  function upload() {
    material.uniforms.intensity.value = lampStrength();
    dims.clearUpdateRanges();
    dims.addUpdateRange(0, mesh.count * 4);
    dims.needsUpdate = true;
  }
  return { mesh, draw, upload };
}
