'use client';

import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';
import { atmosphere } from '../../lib/v006/atmosphere';
import { roadNoise } from '../../lib/v007/vehicle';
import { skidMarks } from './skidMarks';
import { tireFeedback } from '../../lib/v007/tires';

type Motion = { paused: boolean };

function plume() {
  const cloud = document.createElement('canvas');
  cloud.width = cloud.height = 64;
  const ctx = cloud.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'white');
  gradient.addColorStop(0.48, '#ffffff59');
  gradient.addColorStop(1, '#fff0');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new T.CanvasTexture(cloud);
  const motes = Array.from({ length: 60 }, () => ({
    life: 0,
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dz: 0,
    height: 0,
    size: 0,
  }));
  const mist = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: texture,
      depthWrite: false,
      transparent: true,
      opacity: 0.19,
    }),
    motes.length,
  );
  mist.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mist.frustumCulled = false;
  mist.count = 0;
  const q = new T.Object3D();
  let pivot = 0,
    next = 0;
  function update(
    j: Journey,
    dt: number,
    camera: T.Camera,
    { cloud, smoke }: ReturnType<typeof tireFeedback>,
  ) {
    next -= dt;
    if (cloud > 0.07 && next <= 0) {
      const c = Math.cos(j.yaw),
        s = Math.sin(j.yaw);
      next = 1 / (8 + 26 * cloud);
      const trail = Math.sign(j.speed) * 1.29;
      for (const side of [-1, 1]) {
        const p = motes[pivot];
        pivot = (pivot + 1) % motes.length;
        const spread = side * (0.15 + Math.random());
        p.x = j.pos[0] + side * c * 0.81 - s * 1.38;
        p.z = j.pos[1] + side * s * 0.81 + c * 1.38;
        p.y = j.ground(p.x, p.z) + 0.11;
        p.dx = spread * c - s * trail;
        p.dz = spread * s + c * trail;
        p.height = (0.42 + 0.49 * smoke) * (0.5 + Math.random());
        p.size = (0.35 + 0.25 * cloud + 0.37 * smoke) * (0.5 + Math.random());
        p.life = 1;
      }
    }
    mist.count = 0;
    q.quaternion.copy(camera.quaternion);
    const brightness = 0.55 - 0.41 * atmosphere.night.value;
    const dust = roadNoise.rough ? smoke : 0;
    mist.material.color.setRGB(
      brightness,
      brightness * (1.07 - dust * 0.4),
      brightness * (1.12 - dust * 0.8),
    );
    for (const p of motes) {
      if (p.life <= 0) continue;
      p.life = Math.max(0, p.life - 1.56 * dt);
      p.x += dt * p.dx;
      p.z += dt * p.dz;
      p.y += dt * p.height;
      q.position.set(p.x, p.y, p.z);
      q.scale.setScalar(p.size * (Math.sin(Math.PI * p.life) * 0.79 + 0.1 * p.life));
      q.updateMatrix();
      mist.setMatrixAt(mist.count++, q.matrix);
    }
    if (mist.count) mist.instanceMatrix.needsUpdate = true;
  }
  return { mist, texture, update };
}

export default function Tires({ j, motion }: { j: Journey; motion: Motion }) {
  const effects = useMemo(() => ({ rubber: skidMarks(), plume: plume(), roughTimer: 0 }), []);
  useEffect(
    () => () => {
      const { rubber, plume } = effects;
      roadNoise.slip = 0;
      roadNoise.rough = false;
      rubber.mesh.geometry.dispose();
      rubber.mesh.material.dispose();
      plume.mist.geometry.dispose();
      plume.mist.material.dispose();
      plume.texture.dispose();
      plume.mist.dispose();
    },
    [effects],
  );
  useFrame(({ camera }, delta) => {
    if (motion.paused || j.inside || j.visit) return;
    const dt = Math.min(0.12, delta);
    const speed = j.driving && !j.airborne && !j.immersion ? j.roadSpeed : 0;
    effects.roughTimer -= dt;
    if (effects.roughTimer <= 0) {
      roadNoise.rough = j.driving && !j.immersion && j.offRoad;
      effects.roughTimer = 0.1;
    }
    const feedback = tireFeedback(
      speed,
      j.tireSlip,
      j.handbrake,
      roadNoise.rough,
      atmosphere.wet.value,
      atmosphere.snow.value,
    );
    roadNoise.slip = feedback.noise;
    effects.rubber.print(j, dt, feedback.mark);
    effects.plume.update(j, dt, camera, feedback);
  });
  return (
    <>
      <primitive object={effects.rubber.mesh} dispose={null} />
      <primitive object={effects.plume.mist} dispose={null} />
    </>
  );
}
