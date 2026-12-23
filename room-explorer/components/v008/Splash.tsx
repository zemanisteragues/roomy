'use client';

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';
import { atmosphere } from '../../lib/v006/atmosphere';
import { preferences } from '../../lib/v007/preferences';

// All offsets are in metres from the moving car, at the local water level.
// Use simulation time for both draws so pausing also freezes the droplets.
function splash() {
  const uniforms = {
    age: { value: 0 },
    energy: { value: 0 },
    forward: { value: new T.Vector2() },
    travel: { value: new T.Vector2() },
    light: { value: new T.Color() },
  };
  const water = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform vec2 travel;
      uniform float age;
      varying vec2 p;
      void main() {
        vec2 extent = abs(travel) + vec2(8. + age * 4.4);
        p = position.xy * vec2(1., -1.) * extent - travel * .5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, 0., p.y, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 travel, forward;
      uniform float age, energy;
      uniform vec3 light;
      varying vec2 p;
      float hash(vec2 q) {
        vec3 v = fract(vec3(q.xyx) * .1031);
        v += dot(v, v.yzx + 33.33);
        return fract((v.x + v.y) * v.z);
      }
      float noiseAt(vec2 q) {
        vec2 b = floor(q), f = fract(q);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(b), hash(b+vec2(1.,0.)), f.x),
                   mix(hash(b+vec2(0.,1.)), hash(b+1.), f.x), f.y);
      }
      void main() {
        // A widening foamy track extends back to the impact point. The
        // pressure wave keeps expanding there even after the car stops.
        vec2 q = p + travel;
        vec2 path = travel + forward * 2.6;
        float u = clamp(dot(q + forward * 1.3, path) / max(.01, dot(path,path)), 0., 1.);
        float track = length(q + forward * 1.3 - u * path);
        float swell = noiseAt(q*1.9 + age*.31);
        float fine = noiseAt(q*9.3 - age*.74 + swell);
        vec2 eddies = vec2(fine, swell);
        float bubbles = noiseAt(q*33. + 3.4*eddies - age*.62);
        float turbulence = .28*swell + .36*fine + .36*bubbles;
        float spread = track + .66*(turbulence-.5) - age*.19 - (1.-u)*energy*.57;
        float froth = (1.-smoothstep(.83,1.68,spread)) * (.08+.68*smoothstep(.38,.66,turbulence));
        froth *= 1.-smoothstep(.62,3.9,age);
        float crest = length(q) + .17*swell + .065*fine - .83 - age*(1.69+.45*energy);
        float ripple = exp(-abs(crest)*9.) + .51*exp(-abs(crest+.56)*9.);
        ripple *= (.23+.58*turbulence)*(1.-smoothstep(.76,4.35,age));
        float a = min(.94, froth+ripple)*smoothstep(0.,.12,age);
        gl_FragColor = vec4(light * mix(vec3(.27,.59,.68), vec3(1.), turbulence), a);
      }
    `,
  });
  const surface = new T.Mesh(new T.PlaneGeometry(), water);
  const quad = new T.InstancedBufferGeometry();
  quad.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const spray = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float age, energy;
      uniform vec2 travel, forward;
      varying vec2 corner;
      varying float opacity;
      float rand(float n) { return fract(sin(n * 1.293) * 1963.23); }
      void main() {
        float id = float(gl_InstanceID) + 1.;
        vec2 side = vec2(-forward.y, forward.x) * (2.*mod(id,2.)-1.);
        float along = rand(id+2048.);
        float delay = along*(.46-.25*energy) + .19*rand(id+4096.);
        float t = max(0.,age-delay);
        float vy = (1.3 + 4.0*rand(id+6144.)) * (.57+.89*energy);
        float y = t*(vy-4.905*t);
        float mist = step(.78,rand(id));
        vec2 v = side*(.61+1.68*rand(id+8192.))*(.75+1.22*energy)
               + forward*((rand(id+10240.)-.65)*3.2 + energy*7.);
        // Release a pair of fans from the leading bumper back along the
        // sills. Older spray stays behind as the vehicle moves forward.
        vec2 offset = side*.84 + forward*(1.81-3.62*along) + v*t
                    - travel*(t/max(.001,age));
        vec3 eye = (modelViewMatrix*vec4(offset.x,y,offset.y,1.)).xyz;
        vec2 velocity = (mat3(viewMatrix)*vec3(v.x,vy-9.81*t,v.y)).xy;
        vec2 axis = velocity/max(.001,length(velocity));
        float size = (.003+.014*rand(id+12288.))*(.72+.45*energy);
        size = mix(size,.075+.23*t,mist);
        corner = position.xy;
        eye.xy += vec2(axis.y,-axis.x)*corner.x*size + axis*corner.y*(size+.005*length(velocity));
        opacity = mix(.73,.062,mist)*smoothstep(0.,.10,y)*(1.-smoothstep(.41,1.61,t));
        gl_Position = projectionMatrix * vec4(eye,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 light;
      varying vec2 corner;
      varying float opacity;
      void main() {
        float center = 1.-smoothstep(.015,1.,dot(corner,corner));
        gl_FragColor = vec4(light*(.77+.67*center), opacity*center);
      }
    `,
  });
  const drops = new T.Mesh(quad, spray);
  surface.renderOrder = 20;
  drops.renderOrder = 21;
  surface.visible = drops.visible = surface.frustumCulled = drops.frustumCulled = false;
  return { uniforms, surface, drops };
}

export function Splash({ j }: { j: Journey }) {
  const { uniforms, surface, drops } = useMemo(splash, []);
  useEffect(
    () => () => {
      surface.geometry.dispose();
      surface.material.dispose();
      drops.geometry.dispose();
      drops.material.dispose();
    },
    [surface, drops],
  );
  useFrame(() => {
    const hit = j.immersion;
    surface.visible = !!hit;
    drops.visible = !!hit && hit.time < 2.1;
    if (!hit) return;
    const { time, speed, yaw, x, z, waterY } = hit;
    uniforms.age.value = time;
    uniforms.energy.value = Math.min(1, Math.abs(speed) / 21);
    uniforms.forward.value.set(Math.sin(yaw), -Math.cos(yaw)).multiplyScalar(speed < 0 ? -1 : 1);
    uniforms.travel.value.set(j.pos[0] - x, j.pos[1] - z);
    const { night, dusk, cloud } = atmosphere;
    uniforms.light.value
      .setRGB(1.02, 1.21 - 0.32 * dusk.value, 1.36 - 0.63 * dusk.value)
      .multiplyScalar((1 - 0.85 * night.value) * (1 - 0.33 * cloud.value));
    surface.position.set(j.pos[0], waterY + 0.021, j.pos[1]);
    drops.position.copy(surface.position);
    drops.geometry.instanceCount =
      preferences.quality === 'Low' ? 480 : preferences.quality === 'High' ? 1800 : 1080;
  });
  return (
    <>
      <primitive object={surface} />
      <primitive object={drops} />
    </>
  );
}
