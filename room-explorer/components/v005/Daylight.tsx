'use client';
import { useLayoutEffect, useMemo, type RefObject } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';
import { driveSampling, preferences, profiles, qualityScale } from '../../lib/v007/preferences';
import { isCity } from '../../lib/v006/isCity';
import { framePacing } from '../../lib/v008/runtime';
import { edgeResolve } from '../v008/resolve';
import { optics } from '../v007/optics';
import { frameBudget } from '../../lib/v006/quality';
import { atmosphere } from '../../lib/v006/atmosphere';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Resolve the linear scene, screen-space contact occlusion and display transform
// together. Depth comes from the main draw, avoiding a second geometry pass.
const resolve = `
uniform sampler2D sceneMap;
uniform float streetView;
#ifdef BOSTON
uniform vec3 toSun;
uniform float night, cloud;
#endif
uniform vec2 texel;
uniform sampler2D depthMap;

uniform vec2 lens;
uniform vec2 clipRange;
varying vec2 uv0;
${optics}
${edgeResolve}
vec2 depthUV(vec2 uv) {
  #ifdef ROAM8
    // Depth uses nearest filtering. Reconstruct the ray at the sampled
    // texel's center even when the display and scene resolutions differ.
    return (floor(uv*vec2(textureSize(depthMap,0)))+.5)*texel;
  #else
    return uv;
  #endif
}
vec3 eye(vec2 p) {
  float z=textureLod(depthMap,p,0.).x;
  float d=clipRange.x/(1.-z*clipRange.y);
  return vec3((2.*p-1.)*lens,-1.)*d;
}
float occlusion(vec2 uv,vec3 pos,vec3 n) {
  float radius=clamp(.08*abs(pos.z),.28,1.05);
  float area=min(.069,radius/(2.*lens.y*abs(pos.z)));
  float result=0.;
  vec2 dir=vec2(.8,.6);
  for(int i=0;i<AO_SAMPLES;i++){
    float k=(float(i)+.8)/float(AO_SAMPLES);
    vec3 delta=eye(depthUV(uv+dir*vec2(lens.y/lens.x,1.)*area*(k*k+.07)))-pos;
    float d=max(length(delta),.0001);
    result+=max(0.,dot(n,delta)/d-.115)*(1.-smoothstep(radius*.34,radius,d));
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
  }
  return clamp(1.-result*(2.016/float(AO_SAMPLES)),.52,1.);
}
#ifdef BOSTON
vec3 surfaceStep(vec2 uv,vec3 p,vec3 slope,vec2 axis) {
  // Display neighbors can share a depth texel after upscaling. In that
  // case, or across a silhouette, use a real neighboring surface sample.
  if(slope!=vec3(0.) && abs(slope.z)<=-.01*p.z) return slope;
  vec3 back=p-eye(uv-axis);
  vec3 ahead=eye(uv+axis)-p;
  if(any(lessThan(uv-axis,vec2(0.)))) return ahead;
  if(any(greaterThan(uv+axis,vec2(1.)))) return back;
  return abs(back.z)<abs(ahead.z) ? back : ahead;
}
#endif
void main() {
  vec2 uv=depthUV(uv0);
  vec3 p=eye(uv);
  vec3 dx=dFdx(p), dy=dFdy(p);
  #ifdef BOSTON
    if(p.z >= -85.) {
      dx=surfaceStep(uv,p,dx,vec2(texel.x,0.));
      dy=surfaceStep(uv,p,dy,vec2(0.,texel.y));
    }
  #endif
  vec3 n=p.z >= -85. ? normalize(cross(dx,dy)) : vec3(0.,0.,1.);
  float shadow=1.;
  if(p.z> -54.)shadow=mix(occlusion(uv,p,n),1.,smoothstep(24.,54.,-p.z));
  vec4 source=texture2D(sceneMap,uv0);
  vec3 linear=source.rgb;
  #ifdef ROAM8
    linear=resolveDetail(linear);
  #elif defined(FINE_DETAIL)
    // Preserve subpixel detail on downsampling. Bound local contrast so
    // bright lamps cannot put dark fringes on nearby glass and foliage.
    vec2 d = texel * .92;
    vec3 around = .25 * (texture2D(sceneMap,uv0+vec2(d.x,0.)).rgb
                      + texture2D(sceneMap,uv0-vec2(d.x,0.)).rgb
                      + texture2D(sceneMap,uv0+vec2(0.,d.y)).rgb
                      + texture2D(sceneMap,uv0-vec2(0.,d.y)).rgb);
    vec3 limit = (linear+.012)*.095;
    linear += clamp((linear-around)*.23,-limit,limit);
  #endif
  #ifdef FINE_DETAIL
    if(streetView>.5) linear=wetReflection(linear,p,n,source.a);
    // Bring out contact shadows under eaves, tyres and furniture without
    // crushing the brighter, sunlit surfaces.
    if(streetView>.5 || inRoom) shadow*=mix(shadow,1.,.52);
  #endif
  // Downweight saturated indirect light. A small highlight diffusion
  // softens pinpoints on glass without blurring masonry or fine foliage.
  vec3 rgb=max(linear*shadow,vec3(0.));
  vec2 vignette=uv0-.5;
  if (streetView > 0.5) {
    vec3 bloom=vec3(0.);
    vec2 offset=vec2(.93,.36);
    for(int i=0;i<GLOW_SAMPLES;i++){
      vec3 tap = texture2D(sceneMap,uv0+offset*texel*(2.+float(i)*(12.4/float(GLOW_SAMPLES)))).rgb;
      bloom+=min(vec3(2.5),max(tap-1.12,vec3(0.)));
      offset=mat2(-.73737,.67549,-.67549,-.73737)*offset;
    }
    rgb += bloom * (.072/float(GLOW_SAMPLES));
    #ifdef BOSTON
    // Warm forward scattering through the air between the eye and the
    // surface. The light direction follows the world even through turns.
    float mu=clamp(dot(normalize(p),toSun),0.,1.);
    float air=1.-exp(p.z*.0055);
    vec3 haze=mix(vec3(.38,.56,.77),vec3(1.,.72,.45),mu*mu);
    float l=dot(rgb,vec3(.2126,.7152,.0722));
    vec3 fill=mix(vec3(.88,1.005,1.145),vec3(1.06,1.02,.975),smoothstep(.038,.55,l));
    rgb=mix(vec3(l),rgb,.91)*fill;
    rgb*=1.105-.50*dot(vignette,vignette);
    float clear=(1.-night)*(1.-cloud);
    rgb=mix(rgb,haze,air*.09*clear);
    rgb+=vec3(1.,.72,.41)*air*clear*(.155*pow(mu,7.)+.75*pow(mu,68.));
    #ifdef FINE_DETAIL
      rgb+=airLight(p,mu);
      // Warm evening bounce outdoors, with a softer blue shadow floor.
      float shift=dusk*(1.-night)*(1.-cloud);
      rgb*=mix(vec3(.97,1.,1.03),vec3(1.09,.975,.89),shift);
      rgb+=bloom*.059*night;
    #else
      rgb+=bloom*.046*night;
    #endif
    #else
    float l=dot(rgb,vec3(.2126,.7152,.0722));
    // Split the cool fill from the low afternoon sunlight.
    rgb=mix(vec3(l),rgb,.86);
    rgb*=mix(vec3(.86,.99,1.095),vec3(1.065,1.013,.947),smoothstep(.045,.64,l));
    rgb*=1.055-.55*dot(vignette,vignette);
    rgb=mix(rgb,vec3(.88,.92,.98),.085*smoothstep(24.,165.,-p.z));
    #endif
  }
  gl_FragColor=vec4(rgb,1.);
  #if defined(FINE_DETAIL) && defined(TONE_MAPPING)
    if(streetView>.5 || inRoom){
      // Blend the neutral response with a photographic shoulder. Keep
      // saturated brake lights and soften the transition into bright sky.
      float dark=streetView*night;
      vec3 agx=AgXToneMapping(rgb*(1.12+.38*dark));
      vec3 neutral=NeutralToneMapping(rgb*(1.+.31*dark));
      gl_FragColor.rgb=mix(neutral,agx,inRoom?.29:mix(.31,.43,dark));
    } else {
      #include <tonemapping_fragment>
    }
  #else
    #include <tonemapping_fragment>
  #endif
  #include <colorspace_fragment>
  float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  vec3 color=gl_FragColor.rgb;
  #ifdef FINE_DETAIL
    float contrast=inRoom?.12:streetView*mix(.225,.13,night);
  #else
    float contrast=.13*streetView;
  #endif
  color=mix(color, color*color*(3.-2.*color), contrast);
  #ifdef ROAM8
    gl_FragColor.rgb=color*.978+.012+grain*.004;
  #else
    gl_FragColor.rgb=color*.96+.024+grain*.009;
  #endif
}`;

const sampling8 = { Low: { ao: 3, glow: 2 }, Medium: { ao: 6, glow: 4 }, High: { ao: 12, glow: 8 } };

export default function Daylight({
  j,
  holdFrame,
  sun,
  paused,
}: {
  sun: T.Light | null;
  j: Journey;
  holdFrame: RefObject<boolean>;
  paused: RefObject<boolean>;
}) {
  const gl = useThree((s) => s.gl),
    scene = useThree((s) => s.scene);
  const sky = useLoader(HDRLoader, '/v003/sky.hdr');
  const street = useLoader(HDRLoader, '/v003/reflections.hdr');
  const boston = !!j.campus?.ground;
  const modern = isCity(j.campus) && !!j.campus.v007;
  const engine = isCity(j.campus) ? j.campus.runtime : undefined;
  const pacing = useMemo(framePacing, [engine]);
  const coarse = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const { buffer, quad, shader } = useMemo(() => {
    const buffer = new T.WebGLRenderTarget(1, 1, {
      type: gl.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
      samples: gl.capabilities.maxSamples >= 4 ? 4 : 0,
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    });
    const shader = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      defines: engine
        ? { ROAM8: 1, BOSTON: 1, AO_SAMPLES: 0, GLOW_SAMPLES: 0 }
        : boston
          ? { BOSTON: 1, AO_SAMPLES: 8, GLOW_SAMPLES: 6 }
          : { AO_SAMPLES: 12, GLOW_SAMPLES: 8 },
      uniforms: {
        ...atmosphere,
        toWorld: { value: new T.Matrix4() },
        inRoom: { value: false },
        toSun: { value: new T.Vector3() },
        sceneMap: { value: buffer.texture },
        streetView: { value: 1 },
        texel: { value: new T.Vector2() },
        depthMap: { value: buffer.depthTexture },
        lens: { value: new T.Vector2() },
        clipRange: { value: new T.Vector2() },
      },
      vertexShader: 'varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: resolve,
    });
    return { buffer, quad: new FullScreenQuad(shader), shader };
  }, [gl, boston, engine]);
  useLayoutEffect(() => {
    sky.mapping = street.mapping = T.EquirectangularReflectionMapping;
    scene.background = sky;
    scene.backgroundIntensity = 1.24;
    scene.backgroundRotation.y = Math.PI;
    scene.environment = street;
    scene.environmentIntensity = 0.48;
    gl.toneMapping = T.NeutralToneMapping;
    gl.toneMappingExposure = 1;
    return () => {
      scene.background = scene.environment = null;
      buffer.dispose();
      shader.dispose();
      quad.dispose();
    };
  }, [gl, scene, sky, street, buffer, quad, shader]);
  const budget = useMemo(() => frameBudget(coarse), [coarse]);
  const drive = useMemo(driveSampling, []);
  useFrame(({ camera, size }, dt) => {
    const outdoor = j.driving || j.mode === 'walk';
    const ratio = gl.getPixelRatio();
    const pixels = size.width * size.height * ratio * ratio;
    const active = !holdFrame.current && !document.hidden;
    const extra =
      modern && !engine
        ? drive(dt, preferences.quality === 'High' && j.driving, Math.abs(j.speed) > 1.5, active)
        : 1;
    const scale =
      boston && !engine && outdoor && (!modern || preferences.quality === 'Medium')
        ? budget(dt, pixels, active)
        : 1;
    const dpr = engine
      ? Math.min(
          ratio * pacing(engine, preferences.quality, pixels, coarse, outdoor, active && !paused.current, dt),
          gl.capabilities.maxTextureSize / Math.max(size.width, size.height),
        )
      : modern
        ? Math.min(
            ratio * Math.min(qualityScale(scale, pixels, coarse, !outdoor), 1.25 * extra),
            gl.capabilities.maxTextureSize / Math.max(size.width, size.height),
          )
        : ratio * scale;
    const w = Math.floor(size.width * dpr),
      h = Math.floor(size.height * dpr);
    if (!w || !h) return;
    if (engine) {
      engine.width = w;
      engine.height = h;
    }
    // Preserve the last complete colour and depth pair until the new
    // scene is ready. Drawing only the sky here produces a bright flash.
    if (holdFrame.current && buffer.width > 1) {
      quad.render(gl);
      return;
    }
    if (modern) {
      const quality = preferences.quality;
      const profile = engine ? sampling8[quality] : profiles[quality];
      if (shader.defines.AO_SAMPLES !== profile.ao) {
        shader.defines.AO_SAMPLES = profile.ao;
        shader.defines.GLOW_SAMPLES = profile.glow;
        if (quality === 'High') shader.defines.FINE_DETAIL = 1;
        else delete shader.defines.FINE_DETAIL;
        shader.needsUpdate = true;
        const samples =
          quality === 'Low' || (engine && quality === 'Medium') || gl.capabilities.maxSamples < 4 ? 0 : 4;
        if (buffer.samples !== samples) {
          // setSize normally releases the previous multisample attachments.
          if (buffer.width === w && buffer.height === h) buffer.dispose();
          buffer.samples = samples;
        }
      }
    }
    buffer.setSize(w, h);
    if (sun) {
      // The outdoor sky mesh draws only uncovered pixels. Keep the original
      // panorama for interiors and the two views on either side of a door.
      scene.background = outdoor ? null : sky;
      shader.uniforms.toSun.value.copy(sun.position).transformDirection(camera.matrixWorldInverse);
    }
    shader.uniforms.streetView.value = outdoor ? 1 : 0;
    if (modern) {
      shader.uniforms.toWorld.value.copy(camera.matrixWorld);
      shader.uniforms.inRoom.value = j.mode === 'room';
    }
    shader.uniforms.texel.value.set(1 / w, 1 / h);
    const c = camera as T.PerspectiveCamera;
    shader.uniforms.lens.value.set(1 / c.projectionMatrix.elements[0], 1 / c.projectionMatrix.elements[5]);
    shader.uniforms.clipRange.value.set(c.near, 1 - c.near / c.far);

    gl.setRenderTarget(buffer);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    quad.render(gl);
  }, 1);
  return null;
}
