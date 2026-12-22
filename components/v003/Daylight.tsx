'use client';
import { useEffect, useMemo } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Resolve the linear scene, screen-space contact occlusion and display transform
// together. Depth comes from the main draw, avoiding a second geometry pass.
const resolve = `
uniform sampler2D sceneMap;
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
  for(int i=0;i<12;i++){
    float k=(float(i)+.8)/12.;
    vec3 delta=eye(uv0+dir*vec2(lens.y/lens.x,1.)*area*(k*k+.07))-pos;
    float d=max(length(delta),.0001);
    result+=max(0.,dot(n,delta)/d-.115)*(1.-smoothstep(radius*.34,radius,d));
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
  }
  return clamp(1.-result*.168,.52,1.);
}
void main() {
  vec3 p=eye(uv0);
  vec3 n=normalize(cross(dFdx(p),dFdy(p)));
  float shadow=1.;
  if(p.z> -54.)shadow=mix(occlusion(p,n),1.,smoothstep(24.,54.,-p.z));
  vec3 linear=texture2D(sceneMap,uv0).rgb;
  // Cooler ambient shadows and a gradual shoulder in the lit areas.
  float luminance=dot(linear,vec3(.2126,.7152,.0722));
  vec3 rgb=mix(vec3(luminance),linear,.84);
  rgb=max(rgb,vec3(0.))*shadow;
  rgb*=mix(vec3(.952,.99,1.047),vec3(1.032,1.,.978),smoothstep(.045,.65,luminance));
  vec2 vignette=uv0-.5;
  rgb*=1.02-.39*dot(vignette,vignette);
  gl_FragColor=vec4(rgb,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  gl_FragColor.rgb=gl_FragColor.rgb*.959+.027+grain*.011;
}`;

export default function Daylight() {
  const gl = useThree((s) => s.gl),
    scene = useThree((s) => s.scene);
  const sky = useLoader(HDRLoader, '/v003/sky.hdr');
  const street = useLoader(HDRLoader, '/v003/reflections.hdr');
  const { buffer, quad, shader } = useMemo(() => {
    const buffer = new T.WebGLRenderTarget(1, 1, {
      type: gl.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
      samples: gl.capabilities.maxSamples >= 4 ? 4 : 0,
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    });
    const shader = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        sceneMap: { value: buffer.texture },
        depthMap: { value: buffer.depthTexture },
        lens: { value: new T.Vector2() },
        clipRange: { value: new T.Vector2() },
      },
      vertexShader: 'varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: resolve,
    });
    return { buffer, quad: new FullScreenQuad(shader), shader };
  }, [gl]);
  useEffect(() => {
    sky.mapping = street.mapping = T.EquirectangularReflectionMapping;
    scene.background = sky;
    scene.backgroundIntensity = 1.38;
    scene.backgroundRotation.y = Math.PI;
    scene.environment = street;
    scene.environmentIntensity = 0.36;
    gl.toneMapping = T.NeutralToneMapping;
    gl.toneMappingExposure = 1.09;
    return () => {
      scene.background = scene.environment = null;
      buffer.dispose();
      shader.dispose();
      quad.dispose();
    };
  }, [gl, scene, sky, street, buffer, quad, shader]);
  useFrame(({ camera, size }) => {
    const dpr = gl.getPixelRatio(),
      w = Math.floor(size.width * dpr),
      h = Math.floor(size.height * dpr);
    if (!w || !h) return;
    buffer.setSize(w, h);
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
