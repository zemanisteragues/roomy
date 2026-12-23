'use client';

import { useFrame, useLoader } from '@react-three/fiber';
import { useEffect, useMemo, type RefObject } from 'react';
import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { footing, legs } from '../v006/walker/footing';
import { posture } from '../v007/posture';
import { currentSeat } from '../../lib/v007/bench';
import { outfit } from '../v006/walker/outfit';
import type { Journey } from '../../lib/v005/journey';

const { clamp, damp, smoothstep } = T.MathUtils;
const shortest = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

// The fleece shares its atlas with the face, boots and backpack. Separate
// the collar from the face by their positions in the original bind pose.
function jacket(source: T.MeshStandardMaterial) {
  const material = source.clone();
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying float coat;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n coat = 1.0 - smoothstep(1.53, 1.58, position.y) * smoothstep(.04, .11, position.z);',
      );
    shader.fragmentShader =
      'varying float coat;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
      float dye = smoothstep(.31, .68, (diffuseColor.r - 3. * diffuseColor.g) / max(.04, diffuseColor.r));
      vec3 tint = mix(vec3(.80, .32, .18), vec3(.99, .206, .039), coat);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.r * tint, dye);
      diffuseColor.rgb += vec3(.006, .01, .016) * (1. - smoothstep(.015, .09, diffuseColor.r));`,
      );
  };
  return material;
}

// A small, soft contact shadow under the shoes fills the shadow-map bias
// on the ground. Sample the pavement slope so it also works on curb ramps.
function contactShadow() {
  const g = new T.PlaneGeometry(0.94, 0.78, 12, 12).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const colors = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const falloff = (p.getX(i) / 0.47) ** 2 + (p.getZ(i) / 0.39) ** 2;
    colors[4 * i + 3] = 0.45 * Math.max(0, 1 - falloff) ** 2;
  }
  g.setAttribute('color', new T.BufferAttribute(colors, 4));
  if (p instanceof T.BufferAttribute) p.setUsage(T.DynamicDrawUsage);
  return new T.Mesh(g, new T.MeshBasicMaterial({ transparent: true, vertexColors: true, depthWrite: false }));
}

export function makeWalker(source: GLTF, urban: boolean) {
  const root = new T.Group();
  root.name = 'Street explorer';
  const actor = clone(source.scene);
  const mesh = actor.getObjectByName('char1') as T.SkinnedMesh<T.BufferGeometry, T.MeshStandardMaterial>;
  if (urban) outfit(mesh);
  else mesh.material = jacket(mesh.material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const feet = urban ? footing(mesh) : null;
  const shadow = feet?.shadow ?? contactShadow();
  root.add(actor, shadow);

  const mixer = new T.AnimationMixer(actor);
  const play = (name: string) =>
    mixer.clipAction(T.AnimationClip.findByName(source.animations, name)!).play();
  const idle = play('idle'),
    walk = play('walk'),
    run = play('run');
  const spine = actor.getObjectByName('Spine01')!,
    head = actor.getObjectByName('Head')!;
  const left = actor.getObjectByName('LeftArm')!,
    right = actor.getObjectByName('RightArm')!;
  const leftElbow = actor.getObjectByName('LeftForeArm')!,
    rightElbow = actor.getObjectByName('RightForeArm')!;
  const stance = urban ? legs(actor) : null;
  const sit = posture();
  let wasSeated = false;
  const bones = stance ? [spine, head, left, right, leftElbow, rightElbow, ...stance.joints] : [spine, head];
  const poses = bones.map((b) => b.quaternion.clone());

  let time = NaN,
    phase = 0,
    move = 0,
    sprint = 0,
    twist = 0;
  function update(j: Journey, opacity = 1) {
    if (mesh.material.opacity !== opacity) {
      if (mesh.material.transparent !== opacity < 1) {
        mesh.material.transparent = opacity < 1;
        mesh.material.needsUpdate = true;
      }
      mesh.material.opacity = shadow.material.opacity = opacity;
    }
    root.visible = j.mode === 'walk';
    if (!root.visible || !root.parent?.visible) {
      time = NaN;
      return;
    }
    const [x, z] = j.pos;
    // Use the same clock as the street, including pauses and fast guidance.
    const now = j.traffic.time;
    const elapsed = now - time;
    const dx = x - root.position.x,
      dz = z - root.position.z;
    const distance = Math.hypot(dx, dz);
    const bench = currentSeat(j);
    const reset = !!bench || wasSeated || !Number.isFinite(elapsed) || elapsed < 0 || distance > 4;
    wasSeated = !!bench;
    if (!reset && !elapsed && !distance) return;
    time = now;
    const dt = reset ? 0 : Math.min(0.25, elapsed);
    const forward = bench?.yaw ?? Math.PI - j.yaw;
    if (reset) {
      root.rotation.y = forward;
      phase = move = sprint = twist = 0;
    }

    const walking = !reset && distance > 0.0001;
    const travel = walking ? Math.atan2(dx, dz) : forward;
    const back = walking && !j.walkingFast && Math.cos(travel - forward) < -0.5;
    const heading = back ? travel + Math.PI : travel;
    root.rotation.y += shortest(heading - root.rotation.y) * (1 - Math.exp(-17 * dt));
    // The feet follow the direction of travel. While strafing, let the
    // shoulders and gaze turn back towards the camera's forward direction.
    twist = damp(twist, clamp(shortest(forward - heading), -0.82, 0.82), 12, dt);
    move = damp(move, walking ? 1 : 0, 18, dt);
    sprint = damp(sprint, back ? 0 : smoothstep(j.speed, urban ? 2.55 : 1.9, 4.5), 12, dt);
    // The clips are in place. Measure travelled metres per pair of steps
    // from the planted foot in each clip and keep both cycles in phase.
    const stride = T.MathUtils.lerp(urban ? 1.45 : 1.48, 3.12, sprint);
    if (walking) phase = (1 + phase + (back ? -distance : distance) / stride) % 1;
    idle.time = now % idle.getClip().duration;
    walk.time = phase * walk.getClip().duration;
    run.time = phase * run.getClip().duration;
    idle.setEffectiveWeight(1 - move);
    walk.setEffectiveWeight(move * (1 - sprint));
    run.setEffectiveWeight(move * sprint);
    // AnimationMixer can skip unchanged channels. Restore the unmodified
    // pose first so the procedural shoulder and head turns never accumulate.
    for (let i = 0; i < bones.length; i++) bones[i].quaternion.copy(poses[i]);
    mixer.update(0);
    for (let i = 0; i < bones.length; i++) poses[i].copy(bones[i].quaternion);
    spine.rotateY(0.38 * twist);
    head.rotateY(0.62 * twist);

    const ground = j.ground(x, z);
    root.position.set(x, ground, z);
    actor.position.set(0, -move * (0.019 - 0.014 * sprint), -0.07);
    const c = Math.cos(root.rotation.y),
      s = Math.sin(root.rotation.y);
    if (feet && stance) {
      if (bench) {
        actor.position.z = 0.097;
        sit(j, root, actor, stance.joints);
        spine.rotateX(0.12);
        head.rotateY(0.3 * clamp(shortest(Math.PI - j.yaw - forward), -0.9, 0.9));
        left.rotateX(0.33);
        right.rotateX(0.33);
        leftElbow.rotateX(0.86);
        rightElbow.rotateX(0.86);
        feet.update(j, root, actor, 0);
        return;
      }
      stance.plant(j, root);
      spine.rotateX(0.08 * move + 0.05 * sprint);
      spine.rotateZ(0.028 * (1 - move) * Math.sin(now * 1.45));
      const rest = 1 - move;
      const breath = Math.sin(now * 1.9);
      left.rotateX((-0.16 + 0.028 * breath) * rest);
      right.rotateX((-0.12 - 0.024 * breath) * rest);
      leftElbow.rotateX(0.36 * rest);
      rightElbow.rotateX(0.24 * rest);
      head.rotateX(-clamp(j.pitch, -0.48, 0.47) * 0.76 - 0.07 * move + 0.012 * breath * rest);
      head.rotateY(0.17 * rest * Math.sin(now * 0.95));
      feet.update(j, root, actor, sprint);
      return;
    }
    const p = shadow.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i),
        b = p.getZ(i);
      const pavement = j.ground(x + c * a + s * b, z - s * a + c * b);
      p.setY(i, pavement - ground + 0.01);
    }
    p.needsUpdate = true;
  }

  function dispose() {
    mesh.skeleton.dispose();
    mesh.material.dispose();
    if (urban) mesh.geometry.dispose();
    shadow.geometry.dispose();
    shadow.material.dispose();
  }
  return { root, update, dispose };
}

export default function Walker({ j, opacity }: { j: Journey; opacity: RefObject<number> }) {
  const gltf = useLoader(GLTFLoader, '/v005/walker/explorer.glb');
  const urban = !!j.campus?.ground;
  const walker = useMemo(() => makeWalker(gltf, urban), [gltf, urban]);
  useEffect(() => walker.dispose, [walker]);
  useFrame(() => walker.update(j, opacity.current));
  return <primitive object={walker.root} />;
}
