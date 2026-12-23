'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';
import { seeded } from '../v001/furniture/materials';

type Hit = NonNullable<Journey['impact']>;
const { smoothstep } = T.MathUtils;

// Apply a damped suspension response after the normal chase pose is set.
// Neither the car's simulated heading nor the camera's clearance is changed.
export function recoil(hit: Hit, yaw: number, body: T.Group | null, camera: T.Camera, reduced: boolean) {
  if (hit.time >= 0.75) return;
  const { nx, nz, speed, time: t } = hit;
  const forward = nx * Math.sin(yaw) - nz * Math.cos(yaw);
  const right = nx * Math.cos(yaw) + nz * Math.sin(yaw);
  const load = smoothstep(speed, 0.9, 12) * Math.exp(-7 * t) * Math.sin(22 * t);
  // v007 applies the impulse to the sprung shell, leaving the wheel plane intact.
  if (body) {
    body.rotation.x = 0.033 * forward * load;
    body.rotation.z = 0.05 * right * load;
  }
  if (reduced || speed < 3) return;
  const jolt = smoothstep(speed, 3, 13) * Math.exp(-10 * t) * Math.sin(34 * t);
  camera.position.y += 0.072 * jolt;
  camera.rotation.x += 0.024 * forward * jolt;
  camera.rotation.z += 0.027 * right * jolt;
}

const sparks = 36,
  chips = 12,
  gravity = 9.81;

function burst(hit: Hit) {
  const random = seeded('impact-' + hit.id);
  const amount = smoothstep(hit.speed, 1, 11);
  const height = hit.kind === 'solid' ? 0.17 : 0.49;
  return Array.from({ length: sparks + chips }, (_, i) => {
    const hot = i < sparks;
    const strength = (hot ? 1 : 0.65) * (0.32 + 0.68 * amount);
    const along = (random() - 0.5) * 13 * strength;
    const away = (random() - 0.18) * 3.2 * strength;
    const vy = (0.55 + random() * 5.1) * strength;
    const y = height + random() * 0.08;
    const land = (vy + Math.sqrt(vy * vy + 2 * gravity * y)) / gravity;
    return {
      hot,
      y,
      vy,
      land,
      vx: hit.nx * away - hit.nz * along,
      vz: hit.nz * away + hit.nx * along,
      size: hot ? 0.009 + random() * 0.009 : 0.025 + random() * 0.05,
      life: hot ? 0.24 + 0.53 * random() : 1.06 + 0.4 * random(),
      delay: random() * 0.04,
      visible: random() < amount,
    };
  });
}

export default function Impact({ j }: { j: Journey }) {
  const streaks = useRef<T.InstancedMesh>(null);
  const debris = useRef<T.InstancedMesh>(null);
  const last = useRef<{ id: number; parts: ReturnType<typeof burst> } | null>(null);
  const { axis, velocity, pose, ember } = useMemo(
    () => ({
      axis: new T.Vector3(0, 0, 1),
      velocity: new T.Vector3(),
      pose: new T.Object3D(),
      ember: new T.Color(),
    }),
    [],
  );
  useFrame(() => {
    const metal = streaks.current,
      plastic = debris.current;
    if (!metal || !plastic) return;
    metal.count = plastic.count = 0;
    const hit = j.impact;
    if (!j.driving || !hit || hit.speed < 1) return;
    if (last.current?.id !== hit.id) last.current = { id: hit.id, parts: burst(hit) };
    for (const part of last.current.parts) {
      const { hot, vx, vy, vz, land, size, life } = part;
      const t = hit.time - part.delay;
      if (!part.visible || t < 0 || t >= life) continue;
      // Evaluate flight and one inelastic bounce directly from simulation
      // time so a paused map, skipped frame or slow GPU cannot move debris.
      const bounced = t > land;
      const time = bounced ? t - land : t;
      const lift = bounced ? (gravity * land - vy) * 0.32 : vy;
      const slide = bounced ? land + 0.58 * Math.min(time, (2 * lift) / gravity) : t;
      const x = hit.x + vx * slide,
        z = hit.z + vz * slide;
      const y = (bounced ? 0 : part.y) + time * (lift - 0.5 * gravity * time);
      const fade = 1 - smoothstep(t, life * 0.56, life);
      pose.position.set(x, Math.max(j.ground(x, z) + 0.014, (j.campus?.ground?.(hit.x, hit.z) ?? 0) + y), z);
      const pool = hot ? metal : plastic;
      if (hot) {
        velocity.set(vx, lift - gravity * time, vz);
        pose.scale.set(size, size, 0.017 * velocity.length() + size);
        pose.quaternion.setFromUnitVectors(axis, velocity.normalize());
        metal.setColorAt(pool.count, ember.setRGB(3.4 * fade, 1.25 * fade ** 2, 0.25 * fade ** 3));
      } else {
        pose.scale.set(size, size * 0.33, size * 1.35).multiplyScalar(fade);
        pose.rotation.set(22 * slide, vx + 13 * slide, vz - 15 * slide);
      }
      pose.updateMatrix();
      pool.setMatrixAt(pool.count++, pose.matrix);
    }
    if (metal.count) {
      metal.instanceMatrix.needsUpdate = true;
      metal.instanceColor!.needsUpdate = true;
    }
    if (plastic.count) plastic.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={streaks} args={[undefined, undefined, sparks]} frustumCulled={false}>
        <octahedronGeometry />
        <meshBasicMaterial transparent blending={T.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={debris} args={[undefined, undefined, chips]} frustumCulled={false}>
        <boxGeometry />
        <meshStandardMaterial color="#343438" metalness={0.45} roughness={0.49} />
      </instancedMesh>
    </>
  );
}
