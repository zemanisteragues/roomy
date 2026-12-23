import * as T from 'three';
import { reflectionGLSL, type streetReflection } from '../../v007/reflections';
import { atmosphere } from '../../../lib/v006/atmosphere';

// The three uniform channels carry brake intensity, reverse intensity
// and the phase of the nearby street reflections. Small fluctuations at
// the speed cap or on hills must never switch on the brake circuit.
export function updateFinish(
  effects: T.Vector3,
  braking: boolean,
  speed: number,
  metres: number,
  dt: number,
) {
  effects.x = T.MathUtils.damp(effects.x, braking ? 1 : 0, 27, dt);
  effects.y = T.MathUtils.damp(effects.y, speed < -0.05 ? 1 : 0, 19, dt);
  effects.z = (effects.z + metres * 0.17) % (2 * Math.PI);
}

// The colour coat and the exposed clear lacquer reflect different amounts
// of sky. Filter highlights at grazing angles to keep them stable in motion.
export function lacquer(
  probe: T.Texture,
  effects: T.Vector3,
  finish?: T.Color,
  probeUniforms?: ReturnType<typeof streetReflection>['uniforms'],
) {
  const mat = new T.MeshPhysicalMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    clearcoat: 0.88,
    clearcoatRoughness: 0.19,
  });
  mat.customProgramCacheKey = () => (probeUniforms ? 'local-lacquer' : 'street-lacquer');
  mat.onBeforeCompile = (s) => {
    if (probeUniforms) Object.assign(s.uniforms, probeUniforms);
    s.uniforms.street = { value: probe };
    s.uniforms.coat = { value: finish ?? new T.Color(0.511, 0.022, 0.022) };
    s.uniforms.shade = {
      value: finish ? finish.clone().multiplyScalar(0.57) : new T.Color(0.311, 0.007, 0.011),
    };
    s.uniforms.effects = { value: effects };
    s.uniforms.night = atmosphere.night;
    s.uniforms.wet = atmosphere.wet;
    s.uniforms.snow = atmosphere.snow;
    const header = 'varying vec3 finishID, localPoint;\n';
    s.vertexShader =
      header +
      'attribute vec3 finish;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n finishID=finish; localPoint=position;',
      );
    s.fragmentShader =
      header +
      (probeUniforms
        ? 'uniform bool useProbe; uniform mat4 probeMatrix; uniform sampler2D blockMap;\n'
        : '') +
      'uniform sampler2D street; uniform vec3 effects,coat,shade; uniform float night, wet, snow;\n' +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        #include <color_fragment>
        bool paint=finishID.z<-.5 && finishID.z>-1.5;
        bool glazing=finishID.z< -1.5;
        if(paint) {
          float hem=smoothstep(.25,.89,localPoint.y);
          diffuseColor.rgb=mix(shade,coat,hem);
        }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=paint ? .295-.085*wet : max(.18,finishID.x);',
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=paint ? .48 : finishID.y;')
        .replace(
          '#include <lights_physical_fragment>',
          `
        #include <lights_physical_fragment>
        material.clearcoat=paint ? .88+.12*wet : (glazing ? .39 : .0);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
        totalEmissiveRadiance=diffuseColor.rgb*max(0.,finishID.z);
        if(finishID.z>1.5 && finishID.z<1.9) {
          totalEmissiveRadiance*=1.+night*2.8+wet;
        } else if(finishID.z>1.9) {
          if(finishID.z<2.5) {
            totalEmissiveRadiance=vec3(1.63,.025,.012)*(1.+.35*effects.x);
          } else if(finishID.z<3.5) {
            totalEmissiveRadiance=vec3(3.7,.062,.015)*effects.x;
            diffuseColor.rgb*=.22;
          } else {
            totalEmissiveRadiance=vec3(1.86,2.,2.16)*effects.y;
            diffuseColor.rgb*=.16;
          }
        }`,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
        if(paint || glazing) {
          vec3 eye=normalize(vViewPosition);
          vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
          // Use travelled distance to vary the
          // parallax of the nearby reflected facades. Reflections stand
          // still when the car stops and unwind when reversing.
          vec2 movement=vec2(sin(effects.z),cos(effects.z));
          vec3 lookup=normalize(ray+vec3(.23*movement.x,.12*movement.y,.18*movement.y));
          vec3 panorama=texture2D(street,equirectUv(lookup)).rgb;
          panorama=panorama/(1.+.74*panorama);
          panorama*=mix(vec3(1.),vec3(.18,.265,.425),night);
          // Long highlights follow the clear coat as the car passes lit
          // shop windows. Keep them on the same parallax cycle as the glass.
          float band=sin(6.*effects.z+lookup.x*9.+lookup.y*2.);
          float strip=smoothstep(.85,1.,band)*smoothstep(.29,.75,abs(lookup.x));
          panorama+=night*strip*vec3(.31,.17,.071);
          ${probeUniforms ? reflectionGLSL : ''}
          float rim=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
          float brightest=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
          if(paint){
            outgoingLight/=1.+.245*brightest;
            outgoingLight+=panorama*(.09+.22*rim);
          } else {
            outgoingLight=outgoingLight*.27/(1.+.76*brightest);
            vec3 reflection=panorama*vec3(.64,.8,.98)*(.205+.43*rim);
            // Project a second layer behind the rear glass. Two headrests
            // block the light coming in through the front windscreen.
            if(localPoint.z>.6 && abs(localPoint.x)<.69+.09*(localPoint.z-.57)) {
              vec3 p=localPoint;
              vec2 q=vec2(abs(p.x),p.z);
              float backlight=.8*smoothstep(.64,.98,p.z)*(1.-smoothstep(1.36,1.53,p.z));
              float seat=length(max(abs(q-vec2(.356,1.369))-vec2(.101,.142),0.));
              float rimLight=smoothstep(.035,.064,seat)*(1.-smoothstep(.064,.099,seat));
              outgoingLight+=vec3(.033,.042,.052)*(backlight*smoothstep(.041,.072,seat)+.29*rimLight);
              float row=p.z*13.+1.25*p.x*p.x;
              float aa=max(fwidth(row),.018);
              float line=(1.-smoothstep(.0,aa,abs(fract(row)-.5)))*min(1.,.048/aa);
              outgoingLight=mix(outgoingLight,vec3(.13,.081,.047),line*.73);
              reflection*=.62;
            }
            outgoingLight+=reflection;
          }
          // Raindrops stay attached to the glass and paint as the vehicle
          // rotates. Fade the smallest glints when the car is far away.
          if(wet>.1 && localPoint.y>.98) {
            vec2 drop=vec2(localPoint.x,localPoint.z-.85*localPoint.y)*25.;
            vec2 grid=floor(drop);
            vec3 h=fract(grid.xyx*vec3(.1031,.103,.0973));
            h+=dot(h,h.yzx+33.33);
            vec2 seed=fract((h.xx+h.yz)*h.zy);
            vec2 r=fract(drop)-(.19+.62*seed);
            float fleck=(1.-smoothstep(.0,.05,dot(r,r)))*smoothstep(.12,.73,fract(seed.x+seed.y));
            float fade=1.-smoothstep(5.,15.,length(vViewPosition));
            outgoingLight+=vec3(.055,.07,.092)*wet*fleck*fade;
          }
          if(paint && snow>.01) {
            float coat=smoothstep(1.23,1.4,localPoint.y) * snow;
            outgoingLight=mix(outgoingLight, vec3(.44,.49,.57)*(1.-.88*night),coat*.64);
          }
        }
        if(night>.001 && localPoint.z>1.84) {
          // Spill from the light bar reaches the adjacent paint and badge.
          float side=abs(localPoint.x);
          float delta=localPoint.y-.81-.085*side*side*side;
          float lens=exp2(-delta*delta*142.)*(1.-smoothstep(.88,.95,side));
          outgoingLight+=vec3(.16,.002,.001)*night*lens*(1.+effects.x*2.1);
          if(finishID.z<-.5){
            float edge=1.-smoothstep(.02,.3,abs(localPoint.y-.58));
            outgoingLight+=vec3(.032,.002,.004)*night*edge;
          }
        }
        #include <opaque_fragment>`,
        );
  };
  return mat;
}
