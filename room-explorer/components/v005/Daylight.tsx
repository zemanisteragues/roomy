'use client';
import { useEffect, useMemo, type RefObject } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';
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
vec3 eye(vec2 p) {
  float z=texture2D(depthMap,p).x;
  float d=clipRange.x/(1.-z*clipRange.y);
  return vec3((2.*p-1.)*lens,-1.)*d;
}
float occlusion(vec3 pos,vec3 n) {
  float radius=clamp(.08*abs(pos.z),.28,1.05);
  float area=min(.069,radius/(2.*lens.y*abs(pos.z)));
  float result=0.;
  vec2 dir=vec2(.8,.6);
  for(int i=0;i<AO_SAMPLES;i++){
    float k=(float(i)+.8)/float(AO_SAMPLES);
    vec3 delta=eye(uv0+dir*vec2(lens.y/lens.x,1.)*area*(k*k+.07))-pos;
    float d=max(length(delta),.0001);
    result+=max(0.,dot(n,delta)/d-.115)*(1.-smoothstep(radius*.34,radius,d));
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
  }
  return clamp(1.-result*(2.016/float(AO_SAMPLES)),.52,1.);
}
void main() {
  vec3 p=eye(uv0);
  vec3 dx=dFdx(p), dy=dFdy(p);
  #ifdef BOSTON
    // A derivative across a window, silhouette or lamppost connects two
    // unrelated surfaces. Choose the continuous side of the pixel for AO.
    if(p.z > -54. && abs(dx.z) > -.01*p.z) {
      vec3 left=p-eye(uv0-vec2(texel.x,0.));
      vec3 right=eye(uv0+vec2(texel.x,0.))-p;
      dx=abs(left.z)<abs(right.z) ? left : right;
    }
    if(p.z > -54. && abs(dy.z) > -.01*p.z) {
      vec3 below=p-eye(uv0-vec2(0.,texel.y));
      vec3 above=eye(uv0+vec2(0.,texel.y))-p;
      dy=abs(below.z)<abs(above.z) ? below : above;
    }
  #endif
  vec3 n=normalize(cross(dx,dy));
  float shadow=1.;
  if(p.z> -54.)shadow=mix(occlusion(p,n),1.,smoothstep(24.,54.,-p.z));
  vec3 linear=texture2D(sceneMap,uv0).rgb;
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
    rgb+=bloom*.046*night;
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
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  vec3 color=gl_FragColor.rgb;
  color=mix(color, color*color*(3.-2.*color), .13*streetView);
  gl_FragColor.rgb=color*.96+.024+grain*.009;
}`;

export default function Daylight({
  j,
  holdFrame,
  sun,
}: {
  sun: T.Light | null;
  j: Journey;
  holdFrame: RefObject<boolean>;
}) {
  const gl = useThree((s) => s.gl),
    scene = useThree((s) => s.scene);
  const sky = useLoader(HDRLoader, '/v003/sky.hdr');
  const street = useLoader(HDRLoader, '/v003/reflections.hdr');
  const boston = !!j.campus?.ground;
  const { buffer, quad, shader } = useMemo(() => {
    const buffer = new T.WebGLRenderTarget(1, 1, {
      type: gl.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
      samples: gl.capabilities.maxSamples >= 4 ? 4 : 0,
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    });
    const shader = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      defines: boston ? { BOSTON: 1, AO_SAMPLES: 8, GLOW_SAMPLES: 6 } : { AO_SAMPLES: 12, GLOW_SAMPLES: 8 },
      uniforms: {
        ...atmosphere,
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
  }, [gl, boston]);
  useEffect(() => {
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
  const budget = useMemo(() => frameBudget(window.matchMedia('(pointer: coarse)').matches), []);
  useFrame(({ camera, size }, dt) => {
    const outdoor = j.driving || j.mode === 'walk';
    const ratio = gl.getPixelRatio();
    const scale =
      boston && outdoor
        ? budget(dt, size.width * size.height * ratio * ratio, !holdFrame.current && !document.hidden)
        : 1;
    const dpr = ratio * scale,
      w = Math.floor(size.width * dpr),
      h = Math.floor(size.height * dpr);
    if (!w || !h) return;
    // Preserve the last complete colour and depth pair until the new
    // scene is ready. Drawing only the sky here produces a bright flash.
    if (holdFrame.current && buffer.width > 1) {
      quad.render(gl);
      return;
    }
    buffer.setSize(w, h);
    if (sun) {
      // The outdoor sky mesh draws only uncovered pixels. Keep the original
      // panorama for interiors and the two views on either side of a door.
      scene.background = outdoor ? null : sky;
      shader.uniforms.toSun.value.copy(sun.position).transformDirection(camera.matrixWorldInverse);
    }
    shader.uniforms.streetView.value = outdoor ? 1 : 0;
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
