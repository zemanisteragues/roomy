import * as T from 'three';
import { atmosphere } from '../../lib/v006/atmosphere';

// A finite sphere follows the camera. Render last among opaque geometry
// so only sky pixels read the panorama, even in the middle of a block.
export function vault(sky: T.Texture) {
  const direction = new T.Vector3();
  const haze = new T.Color();
  const material = new T.ShaderMaterial({
    uniforms: {
      ...atmosphere,
      horizon: { value: haze },
      sunlight: { value: direction },
      skyMap: { value: sky },
    },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader: `
      #include <common>
      varying vec3 ray;
      uniform sampler2D skyMap;
      uniform vec3 sunlight, horizon;
      uniform float night, cloud, fog, dusk;
      float stars(vec2 p) {
        vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      void main() {
        vec3 d=normalize(ray);
        float y=max(0.,d.y);
        vec3 hdr=texture2D(skyMap,equirectUv(vec3(-d.x,d.y,-d.z))).rgb;
        float gray=dot(hdr,vec3(.299,.587,.114));
        float bank=smoothstep(.35,1.5,gray);
        float sun=max(0.,dot(d,sunlight));
        vec3 overcast=mix(vec3(.22,.29,.36),vec3(.62,.68,.76),smoothstep(.10,2.,gray));
        vec3 day=mix(hdr*1.24,overcast,cloud);
        vec3 glow=mix(vec3(.90,.325,.12),vec3(.10,.155,.35),smoothstep(.02,.60,y));
        glow*=.58+.84*bank;
        glow+=vec3(1.,.52,.16)*pow(sun,20.)*.9;
        day=mix(day,glow,dusk*(1.-cloud));
        day+=vec3(7.,4.,1.45)*smoothstep(.99983,.99996,sun)*(1.-cloud);
        vec3 blue=mix(vec3(.026,.05,.109),vec3(.002,.005,.023),smoothstep(.0,.63,y));
        vec3 dark=blue*(.76+.88*bank) + vec3(.025,.027,.031)*cloud;
        if(night>.02) {
          vec2 p=d.xz/(y+.54)*185.;
          float sparkle=smoothstep(.991,1.,stars(floor(p)))*(1.-smoothstep(.01,.21,length(fract(p)-.5)));
          dark+=vec3(.55,.75,1.)*sparkle*(1.-bank)*(1.-cloud)*smoothstep(.09,.5,y);
          dark+=vec3(.32,.47,.87)*(pow(sun,240.)*.52+smoothstep(.99972,.99984,sun)*3.1)*(1.-cloud);
        }
        vec3 sky=mix(day,dark,night);
        float air=(1.-smoothstep(.0,.11+.27*cloud,y))*.85;
        gl_FragColor=vec4(mix(sky,horizon,mix(air,1.,fog*.85)),1.);
      }`,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(1, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10000;
  return { mesh, direction, haze };
}
