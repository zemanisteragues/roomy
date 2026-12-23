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
      fineSky: { value: false },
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
      uniform bool fineSky;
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
        if(fineSky){
          // Keep the cloud edges from the HDR sky as the sun falls below them.
          float vapor=smoothstep(.60,.98,gray/max(.03,hdr.b));
          float altitude=smoothstep(.01,.49,y);
          vec3 west=mix(vec3(1.14,.36,.13),vec3(.073,.113,.268),altitude);
          vec3 litCloud=mix(vec3(.47,.245,.235),vec3(1.45,.577,.21),.22+.78*pow(sun,5.));
          glow=mix(west,litCloud*(.6+.66*bank),vapor*.85);
          glow+=vec3(1.9,.79,.31)*pow(sun,32.);
          day*=mix(vec3(.72,.87,1.),vec3(1.),max(vapor,cloud));
        }
        day=mix(day,glow,dusk*(1.-cloud));
        day+=vec3(7.,4.,1.45)*smoothstep(.99983,.99996,sun)*(1.-cloud);
        vec3 blue=mix(vec3(.026,.05,.109),vec3(.002,.005,.023),smoothstep(.0,.63,y));
        vec3 dark=blue*(.76+.88*bank) + vec3(.025,.027,.031)*cloud;
        if(fineSky){
          float bounce=(.2+.8*bank)*(.42+.58*cloud)*(1.-smoothstep(.0,.46,y));
          dark+=vec3(.058,.024,.012)*bounce;
          dark+=vec3(.021,.024,.036)*bank*pow(sun,9.);
        }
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
