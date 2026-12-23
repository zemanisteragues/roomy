'use client';

import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { preferences } from '../../lib/v007/preferences';
import { isCity } from '../../lib/v006/isCity';
import { precipitation } from './precipitation';
import { vault } from './sky';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import type { SunLight } from 'three/addons/lights/SunLight.js';
import type { Journey } from '../../lib/v005/journey';
import { advanceSky, atmosphere, skySettings } from '../../lib/v006/atmosphere';

export default function Weather({
  sun,
  j,
  paused,
}: {
  sun: SunLight;
  j: Journey;
  paused: RefObject<boolean>;
}) {
  const hdr = useLoader(HDRLoader, '/v003/sky.hdr');
  const modern = isCity(j.campus) && !!j.campus.v007;
  const tunnel = isCity(j.campus) && !!j.campus.tunnel;
  const falling = useMemo(
    () => precipitation(window.matchMedia('(pointer: coarse)').matches, tunnel),
    [tunnel],
  );
  useEffect(
    () => () => {
      falling.mesh.geometry.dispose();
      falling.mesh.material.dispose();
    },
    [falling],
  );
  const dome = useMemo(() => vault(hdr), [hdr]);
  useEffect(
    () => () => {
      dome.mesh.geometry.dispose();
      dome.mesh.material.dispose();
    },
    [dome],
  );
  const sky = useRef<T.HemisphereLight>(null);
  const fill = useRef<T.DirectionalLight>(null);
  const colors = useMemo(
    () => ({
      warm: new T.Color(0xff9961),
      cool: new T.Color(0xc6d9ff),
      moon: new T.Color(0x8facf0),
      glow: new T.Color(0xffbb92),
      mist: new T.Color(0xabbac8),
      dark: new T.Color(0x253354),
    }),
    [],
  );
  useFrame(({ scene, gl }, dt) => {
    const fine = modern && preferences.quality === 'High';
    dome.mesh.material.uniforms.fineSky.value = fine;
    const previous = sun.position.x;
    const brightness = atmosphere.night.value;
    const delta = Math.min(0.1, dt);
    advanceSky(delta, false, paused.current || j.inside || !!j.visit);
    falling.update(delta);
    const night = atmosphere.night.value,
      cloud = atmosphere.cloud.value,
      dusk = atmosphere.dusk.value * (1 - cloud);
    const h = skySettings.hour;
    const phase = ((h - 12) * Math.PI) / 12;
    sun.position.set(-70.71 * Math.sin(phase), Math.max(8, 59.4 * Math.cos(phase)) + 31 * night, 31);
    dome.direction.copy(sun.position).normalize();
    sun.color
      .set(fine ? 0xffedcf : 0xffdfba)
      .lerp(colors.warm, dusk)
      .lerp(colors.cool, cloud)
      .lerp(colors.moon, night);
    sun.intensity = (5.25 - 1.9 * dusk) * (1 - cloud * 0.93) * (1 - night) + 0.43 * night;
    if (sky.current && fill.current) {
      sky.current.intensity = (1.45 + 0.73 * cloud - 0.44 * dusk) * (1 - night) + 0.51 * night;
      if (fine) sky.current.intensity *= 0.89 + 0.11 * night;
      sky.current.color.set(0xd6e6ff).lerp(colors.moon, night);
      sky.current.groundColor.set(0xd6bca0).lerp(colors.mist, cloud).lerp(colors.moon, night);
      fill.current.intensity = 0.23 - 0.16 * night;
    }
    const indoor = j.inside || !!j.visit;
    scene.environmentIntensity = indoor ? 0.48 : 0.48 - 0.426 * night;
    scene.backgroundIntensity = indoor
      ? 1.24
      : (1.24 - 0.56 * cloud - 0.45 * dusk) * (1 - night) + 0.022 * night;
    const fog = scene.fog;
    if (fog instanceof T.Fog) {
      const f = indoor ? 0 : atmosphere.fog.value;
      fog.color.set(0xb3c8d5).lerp(colors.glow, dusk).lerp(colors.mist, cloud).lerp(colors.dark, night);
      dome.haze.copy(fog.color);
      fog.near = 85 - 83 * Math.sqrt(f);
      fog.far = 1160 / (1 + 14 * f * f);
    }
    if (paused.current && (previous !== sun.position.x || brightness !== night) && !indoor)
      gl.shadowMap.needsUpdate = true;
  }, -0.5);
  return (
    <>
      <primitive object={sun} />
      <primitive object={falling.mesh} />
      <primitive object={dome.mesh} />
      <hemisphereLight ref={sky} />
      <directionalLight ref={fill} position={[8, 6, 3]} color="#e0edff" />
    </>
  );
}
