'use client';

import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import type { Visit } from '../../lib/v004/visit';
import type { Journey } from '../../lib/v005/journey';
import BuildingInterior from '../v002/BuildingInterior';

type Props = {
  j: Journey;
  visit: Visit;
  street: RefObject<T.Group | null>;
  room: RefObject<T.Group | null>;
};
type Layer = 'street' | 'building' | 'room';

// Project the next scene from the same eye position through a moving opening.
// Sampling screen coordinates preserves perspective as the doorway fills the view.
function makePortal(gl: T.WebGLRenderer) {
  const target = new T.WebGLRenderTarget(1, 1, {
    type: gl.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
  });
  const material = new T.ShaderMaterial({
    uniforms: { viewMap: { value: target.texture } },
    vertexShader: `
      varying vec4 clip;
      void main() {
        clip = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        gl_Position = clip;
      }`,
    fragmentShader: `
      uniform sampler2D viewMap;
      varying vec4 clip;
      void main() {
        gl_FragColor = texture2D(viewMap, .5 + .5 * clip.xy / clip.w);
      }`,
  });
  return { target, material, eye: new T.PerspectiveCamera() };
}

const smooth = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;
export default function VisitView({ j, visit: v, street, room }: Props) {
  const gl = useThree((s) => s.gl);
  const portal = useMemo(() => makePortal(gl), [gl]);
  const building = useRef<T.Group>(null);
  const opening = useRef<T.Mesh>(null);
  const { door, yaw, building: site } = j.front;
  const { floorNumber, height, ride, returning } = v;
  const direct = floorNumber === 1;
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  useEffect(
    () => () => {
      portal.target.dispose();
      portal.material.dispose();
    },
    [portal],
  );

  // Keep the exterior camera live while the city batches select their detail
  // levels, including the street visible through the glass on the return trip.
  useFrame(({ camera, size }) => {
    if (j.visit !== v) return;
    const cam = camera as T.PerspectiveCamera;
    const settle = returning ? 1 : smooth(v.elapsed, 0, 0.68);
    const depth = Math.max(-12, v.streetDepth);
    const x = mix(j.pos[0], door[0] + s * depth, settle);
    const z = mix(j.pos[1], door[1] + c * depth, settle);
    const angle = yaw + (returning ? Math.PI : 0);
    const delta = Math.atan2(Math.sin(-j.yaw - angle), Math.cos(-j.yaw - angle));
    cam.position.set(
      x,
      (j.campus?.ground
        ? mix(j.ground(...j.front.step), j.ground(...door), 1 - smooth(depth, 0, v.streetDistance))
        : j.ground(...j.front.step)) + 1.61,
      z,
    );
    cam.rotation.set(j.pitch * (1 - settle), angle + delta * (1 - settle), 0, 'YXZ');
    const outside = smooth(depth, 0, v.streetDistance);
    const inside = smooth(v.roomDepth, -0.6, 0.48);
    cam.fov = size.width < size.height ? 80 : mix(mix(69, 61, outside), 66, inside);
    cam.near = returning ? Math.max(0.045, 0.36 - depth) : 0.045;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }, -0.5);

  // Run after each door and cab has moved, before the normal daylight pass.
  useFrame(({ scene, camera, size }) => {
    const aperture = opening.current;
    if (!aperture || !street.current || !building.current || !room.current) return;
    if (j.visit !== v) {
      aperture.visible = building.current.visible = false;
      return;
    }
    const cam = camera as T.PerspectiveCamera;
    const { eye, target } = portal;
    const show = (layer: Layer) => {
      street.current!.visible = layer === 'street';
      room.current!.visible = layer === 'room';
      building.current!.visible = layer === 'building';
    };
    const lobbyEye = (eye: T.PerspectiveCamera) => {
      const { x, y, z, pitch, yaw } = v.camera;
      eye.position.set(x, y, z);
      eye.rotation.set(pitch, yaw, 0, 'YXZ');
      eye.near = 0.045;
    };
    const roomEye = (eye: T.PerspectiveCamera) => {
      const { spawn, heading } = j.home.plan;
      const back = 0.48 - v.roomDepth;
      const align = smooth(v.roomDepth, -0.25, 0.48);
      eye.position.set(
        spawn[0] - Math.sin(heading) * back,
        1.61 - 0.11 * align,
        spawn[1] + Math.cos(heading) * back,
      );
      eye.rotation.set(-0.13 * align, -heading, 0, 'YXZ');
      // A virtual camera can temporarily sit behind the room's back wall.
      eye.near = Math.max(0.045, -v.roomDepth + 0.04);
    };
    aperture.visible = false;
    let main: Layer, preview: Layer | undefined;
    if (returning) {
      main = direct || v.streetDepth >= -0.17 ? 'street' : 'building';
      if (main === 'building') {
        if (v.streetDepth > -12) {
          preview = 'street';
          eye.copy(cam);
          aperture.position.set(0, 1.5, 0.03);
          aperture.rotation.y = Math.PI;
          aperture.scale.set(2.87, 3.06, 1);
        }
        lobbyEye(cam);
      }
    } else if (v.roomDepth >= -0.17) {
      main = 'room';
      roomEye(cam);
    } else if (v.streetDepth > 0.17) {
      main = 'street';
      preview = direct ? 'room' : 'building';
      eye.copy(cam);
      if (direct) roomEye(eye);
      else lobbyEye(eye);
      aperture.position.set(
        door[0] + s * 0.08,
        j.campus?.ground ? j.ground(...door) + 1.242 : 1.382,
        door[1] + c * 0.08,
      );
      aperture.rotation.y = yaw;
      aperture.scale.set(1.88, 2.38, 1);
    } else {
      main = 'building';
      lobbyEye(cam);
      if (ride.unit > 0) {
        preview = 'room';
        eye.copy(cam);
        roomEye(eye);
        aperture.position.set(0, height + 1.225, -6.015);
        aperture.rotation.y = Math.PI;
        aperture.scale.set(1.64, 2.47, 1);
      }
    }
    if (preview) {
      show(preview);
      eye.updateProjectionMatrix();
      eye.updateMatrixWorld();
      const dpr = gl.getPixelRatio();
      target.setSize(Math.max(1, Math.floor(size.width * dpr)), Math.max(1, Math.floor(size.height * dpr)));
      const previous = gl.getRenderTarget();
      // The lobby is unlit. A house preview uses its own indoor light in
      // Boston, so the street still needs a shadow pass after that preview.
      const updateStreet =
        main === 'street' && gl.shadowMap.needsUpdate && (preview === 'building' || !!j.campus?.ground);
      if (preview === 'building') gl.shadowMap.needsUpdate = false;
      gl.setRenderTarget(target);
      gl.render(scene, eye);
      gl.setRenderTarget(previous);
      if (updateStreet) gl.shadowMap.needsUpdate = true;
      aperture.visible = true;
    }
    show(main);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }, 0.5);
  return (
    <>
      <group ref={building}>
        {!direct && (
          <BuildingInterior
            ride={ride}
            landing={{
              height,
              floor: floorNumber,
              streetNumber: site.address?.split(' ')[0],
              title: j.home.title,
              hasPreview: true,
            }}
          />
        )}
      </group>
      <mesh ref={opening} material={portal.material} visible={false}>
        <planeGeometry />
      </mesh>
    </>
  );
}
