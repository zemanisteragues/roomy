import * as T from 'three';
import { Model, instances, type V } from '../../../v003/streets/geometry';
import { land, bounds } from '../../../../lib/v005/campus';
import { inside, alongCoast } from './layout';

const tide = -1.24;

// Crossed wave trains travel at different rates. Reflect the very same sky
// used for the scene, with the same rotation. Short ripples fade at distance.
export function water(sky: T.Texture) {
  const material = new T.ShaderMaterial({
    uniforms: { horizon: { value: sky }, time: { value: 0 } },
    vertexShader: `
      varying vec3 at;
      void main(){
        at = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(at,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D horizon;
      uniform float time;
      varying vec3 at;
      float random(vec2 p) {
        vec3 v = fract(vec3(p.xyx) * .1031);
        v += dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float swell(vec2 p) {
        vec2 a = floor(p);
        vec2 b = fract(p);
        b=b*b*(3.-2.*b);
        return mix(mix(random(a),random(a+vec2(1,0)),b.x),
                   mix(random(a+vec2(0,1)),random(a+vec2(1,1)),b.x),b.y);
      }
      void main() {
        vec3 v = cameraPosition - at;
        float dist = length(v);
        v /= dist;
        vec2 p = at.xz;
        float detail = 1.-smoothstep(25.,106.,dist);
        mat2 turn = mat2(.8,-.6,.6,.8);
        vec2 q = turn * p;
        float slow = swell(q*.08);
        float a=swell(q*vec2(.39,1.3) + vec2(time*.2,time*.44));
        float b=swell(p*vec2(1.24,.59)+vec2(-time*.57,time*.28));
        float c=swell(q*vec2(1.52,5.34)+vec2(time*.54,time*1.88));
        float d=swell(p*vec2(7.92,3.65)+vec2(time*2.36,-time*.92));
        vec2 ripple=(vec2(a,b)-.5)*.215 + turn*(vec2(c,d)-.5)*(.107+.155*detail);
        vec3 normal=normalize(vec3(ripple.x,1.,ripple.y));
        vec3 r=reflect(-v,normal);
        r.y = abs(r.y)*.74+.016;
        vec2 uv=vec2(atan(-r.z,-r.x)*.15915494+.5, asin(clamp(r.y,0.,1.))*.31830989+.5);
        vec3 sky = min(texture2D(horizon, uv).rgb,vec3(1.38));
        vec3 depths = mix(vec3(.011,.051,.071),vec3(.035,.144,.143),slow);
        float fresnel = .035 + .60*pow(1.-max(dot(v,normal),.0),5.);
        vec3 sea = mix(depths,sky*vec3(.61,.77,.87),fresnel);
        float lightPath = max(0.,dot(normalize(vec3(.42,.16,-.84)),r));
        sea += vec3(2.9,2.55,1.97) * pow(lightPath,260.);
        sea=mix(sea,vec3(.53,.657,.70),smoothstep(140.,1020.,dist));
        gl_FragColor = vec4(sea,1.);
      }
    `,
  });
  const sea = new T.Mesh(new T.PlaneGeometry(8500, 8500).rotateX(-Math.PI / 2), material);
  sea.position.y = tide;
  return sea;
}

export function sailboat() {
  const hull = new Model();
  const white = 0xe4e2d8;
  // Low hull, striped waterline, cabin, rail, standing rigging and a pair of sails.
  for (let i = 0; i < 3; i++) {
    const body = new T.SphereGeometry(1, 18, 8)
      .scale(1.52 - i * 0.04, 0.68 - i * 0.12, 5 - i * 0.11)
      .translate(0, 0.12 + i * 0.16, 0);
    hull.add(body, [0x20415f, white, 0xa59172][i]);
  }
  hull.box(white, [0, 0.83, -0.44], [1.83, 0.7, 3.2]);
  hull.box(0x233845, [0, 1.03, -0.44], [1.85, 0.19, 3.23]);
  hull.tube(0x9b9d9f, [0, 0.75, 0.77], [0, 12.1, 0.77], 0.083, 0.05);
  hull.tube(0xaaaeb1, [0, 1.76, 0.77], [0, 1.76, -3.9], 0.054);
  for (const end of [4.6, -4.6]) hull.tube(0x555961, [0, 0.54, end], [0, 11.86, 0.77], 0.009);
  const sheet = (b: V, c: V, top: V, col: number) => {
    const vertices = [
      ...b,
      ...c,
      ...top,
      (b[0] + c[0] + top[0]) / 3 + 0.52,
      (b[1] + c[1] + top[1]) / 3,
      (b[2] + c[2] + top[2]) / 3,
    ];
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0.33, 0.33], 2));
    g.setIndex([0, 1, 3, 1, 2, 3, 2, 0, 3]);
    g.computeVertexNormals();
    hull.add(g, col);
  };
  sheet([0, 1.8, 0.64], [0, 1.9, -3.75], [0, 11.8, 0.64], 0xfffaed);
  sheet([0, 1.46, 4.11], [0, 1.72, 1.0], [0, 10.49, 1.0], 0xdedddb);
  return hull.finish();
}

export function harbor(sky: T.Texture) {
  const sea = water(sky);
  const points = alongCoast(84);
  const stone = new T.DodecahedronGeometry(1, 0);
  const rocks = instances(
    stone,
    new T.MeshStandardMaterial({ roughness: 0.95, flatShading: true }),
    points.length * 180,
    false,
  );
  // Expose angular stone riprap beneath the walk, instead of a floating lawn.
  const wall: number[] = [],
    indices: number[] = [];
  let seed = 119;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const path of land) {
    for (let i = 0; i < path.length; i++) {
      const [x, z] = path[i],
        [u, v] = path[(i + 1) % path.length];
      const n = wall.length / 3;
      wall.push(x, -0.018, z, x, tide - 0.3, z, u, -0.018, v, u, tide - 0.3, v);
      indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
      const run = Math.hypot(x - u, z - v);
      if (run < 0.001 || run > 800) continue;
      for (let t = 0; t < run; t += 0.7 + rand() * 0.48) {
        if (rocks.mesh.count >= rocks.mesh.instanceMatrix.count) break;
        const r = 0.5 + rand() * 0.52;
        const out = (rand() - 0.5) * 1.7;
        rocks.at(
          x + ((u - x) * t + (v - z) * out) / run,
          -r - 0.09 - rand() * 0.26,
          z + ((v - z) * t - (u - x) * out) / run,
          rand() * 6.28,
          r * 1.4,
          r,
          r,
          new T.Color(0x7d7a73).multiplyScalar(0.4 + 0.77 * rand()),
        );
      }
    }
  }
  const edge = new T.BufferGeometry();
  edge.setAttribute('position', new T.Float32BufferAttribute(wall, 3));
  edge.setIndex(indices);
  edge.computeVertexNormals();
  const revetment = new T.Mesh(edge, new T.MeshStandardMaterial({ color: 0x696a65, side: T.DoubleSide }));
  const yachts = instances(
    sailboat(),
    new T.MeshStandardMaterial({ side: T.DoubleSide, vertexColors: true, roughness: 0.53 }),
    points.length,
    false,
  );
  for (const { x, z, nx, nz } of points) {
    if (rand() > 0.42) continue;
    const offset = 76 + rand() * 234;
    const px = x - nx * offset,
      pz = z - nz * offset;
    if (
      px < bounds.left + 60 ||
      [0, 1, 2, 3, 4, 5, 6, 7].some((i) =>
        inside(px + Math.sin(i * 0.785) * 12, pz + Math.cos(i * 0.785) * 12),
      )
    )
      continue;
    const s = 0.68 + rand() * 0.66;
    yachts.at(px, tide, pz, rand() * 1.36 - 0.35, s, s, s);
  }
  return {
    meshes: [sea, rocks.mesh, revetment, yachts.mesh],
    update(t: number) {
      sea.material.uniforms.time.value = t;
    },
  };
}
