'use client';
import { Suspense, memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as T from 'three';
import { step } from '../../lib/navigation';
import type { Plan } from '../../lib/v001/types';
import type { Journey } from '../../lib/v003/journey';
import { entry, highFloor } from '../../lib/v002/site';
import { start, crossX, crossZ, indexX, indexZ, groundLevel } from '../../lib/v003/district';
import Apartment from './Apartment';
import Daylight from './Daylight';
import BuildingInterior from '../v002/BuildingInterior';
import Buildings from './Buildings';
import Traffic, { PlayerCar } from './Traffic';
import Streets from './Streets';
import Residence from '../v002/Residence';
import Pedestrians from './Pedestrians';

export type Controls = { pick: (u: number, v: number) => void };
type Props = {
  journey: Journey;
  room: Plan;
  controller: RefObject<Controls | null>;
  pin: RefObject<HTMLButtonElement | null>;
  onFrame: () => void;
  paused: RefObject<boolean>;
};
const visual = new T.Vector3();
function Rig({ journey: j, room, onFrame, paused, pin, controller }: Props) {
  const camera = useThree((s) => s.camera) as T.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const clock = useRef({ acc: 0, report: -1, stride: 0, lastUpdate: -1, eye: 0.14, run: 0 });
  const [block, showBlock] = useState({ ix: 0, iz: 0 });
  const target = useMemo(() => new T.Object3D(), []);
  const car = useRef<T.Group>(null),
    floor = useRef<T.Group>(null),
    marker = useRef<T.Group>(null),
    light = useRef<T.DirectionalLight>(null);
  const controls = useMemo(() => ({ speed: 0, steering: 0 }), []);
  useEffect(() => {
    controller.current = {
      pick: (u, v) => {
        if (j.driving || j.trip !== 'idle') return;
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2(u, v), camera);
        if (j.place === 'lift') {
          j.next();
          return;
        }
        // A tap on the glass entrance should aim through the doors, even if
        // the ray would hit the ground far behind the lobby.
        if (j.place === 'street' && camera.position.x < entry[0]) {
          const door = ray.ray.intersectPlane(
            new T.Plane(new T.Vector3(1, 0, 0), -entry[0]),
            new T.Vector3(),
          );
          if (door && Math.abs(door.z - entry[1]) < 1.4 && door.y >= 0.14 && door.y < 3.1) {
            j.cancel();
            j.next();
            return;
          }
        }
        const hit = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -j.level), new T.Vector3());
        if (!hit || hit.distanceTo(camera.position) > 105) return;
        j.go(hit.x, hit.z);
      },
    };
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      controller.current = null;
      gl.shadowMap.autoUpdate = true;
    };
  }, [j, camera, gl, controller]);
  useFrame(({ clock: t, size }, dt) => {
    const k = clock.current;
    if (!paused.current) {
      k.acc += Math.min(dt, 0.133);
      while (k.acc >= step) {
        j.advance();
        k.acc -= step;
      }
    }
    const { pose: p, ride, driving } = j;
    if (j.ix !== block.ix || j.iz !== block.iz) showBlock({ ix: j.ix, iz: j.iz });
    if (floor.current) floor.current.visible = ride.height === highFloor;
    if (light.current && !paused.current && t.elapsedTime - k.lastUpdate > 0.064) {
      const cx = Math.round(p.x / 4) * 4,
        cz = Math.round(p.z / 4) * 4;
      target.position.set(cx, 1, cz);
      light.current.position.set(cx - 54, 76, cz - 37);
      // Only refresh the expensive outdoor shadow atlas at a lower rate.
      gl.shadowMap.needsUpdate = true;
      k.lastUpdate = t.elapsedTime;
    }
    const aspect = size.width / size.height,
      inside = j.place !== 'street';
    k.run += ((j.sprinting && p.speed > 2.7 ? 1 : 0) - k.run) * Math.min(1, dt * 7);
    camera.fov = ((driving ? 57 : aspect < 1 ? 81 : inside ? 69 : 60) + k.run * 5) / j.input.zoom;
    camera.updateProjectionMatrix();
    if (car.current) {
      car.current.visible = driving;
      if (driving) {
        car.current.position.set(p.x, 0.008, p.z);
        car.current.rotation.y = -j.heading;
        Object.assign(controls, j.car);
      }
    }
    if (driving) {
      let back = aspect < 1 ? 7.3 : 6.65;
      const sx = Math.sin(p.yaw),
        sz = -Math.cos(p.yaw);
      while (
        back > 1.7 &&
        Math.min(
          Math.abs(p.x - sx * back - crossX(indexX(p.x - sx * back))),
          Math.abs(p.z - sz * back - crossZ(indexZ(p.z - sz * back))),
        ) > 10.46
      )
        back -= 0.12;
      camera.position.set(p.x - sx * back, 2.68, p.z - sz * back);
      camera.rotation.set(p.pitch - Math.atan2(2.06, back) + 0.139, -p.yaw, 0, 'YXZ');
    } else {
      if (!paused.current) k.stride += dt * Math.min(18, p.speed * 5.2);
      // Ease steps over curbs only. The camera and lift must move by exactly
      // the same distance each frame, including during acceleration and braking.
      const level = j.level;
      k.eye = inside || Math.abs(level - k.eye) > 0.2 ? level : T.MathUtils.damp(k.eye, level, 18, dt);
      const bob = Math.sin(k.stride) * (0.012 + k.run * 0.012) * Math.min(1, p.speed);
      camera.position.set(p.x, k.eye + 1.61 + bob, p.z);
      camera.rotation.set(p.pitch, -p.yaw, 0, 'YXZ');
    }
    camera.updateMatrixWorld();
    if (pin.current) {
      visual.set(entry[0] - 0.65, 4.15, entry[1]).project(camera);
      const x = ((visual.x + 1) * size.width) / 2,
        y = ((1 - visual.y) * size.height) / 2;
      const outside =
        j.place === 'street' &&
        p.x < 10.5 &&
        Math.abs(p.z - 24) < 85 &&
        Math.hypot(p.x - 11, p.z - 24) > 12 &&
        Math.abs(p.x) < 75;
      pin.current.style.visibility =
        outside && visual.z < 1 && x > 100 && x < size.width - 100 && y > 134 && y < size.height - 168
          ? 'visible'
          : 'hidden';
      pin.current.style.transform =
        'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0) translate(-50%,-100%)';
    }
    if (marker.current) {
      const point = j.route[0];
      marker.current.visible = !!point;
      if (point) marker.current.position.set(point[0], groundLevel(...point) + 0.026 + ride.height, point[1]);
    }
    if (t.elapsedTime - k.report > 1 / 13) {
      k.report = t.elapsedTime;
      onFrame();
    }
  }, -1);
  return (
    <>
      <Daylight />
      <primitive object={target} />
      <fog attach="fog" args={['#bccbd5', 67, 197]} />
      <hemisphereLight intensity={1.1} color="#e4efff" groundColor="#c5ae92" />
      <directionalLight
        ref={light}
        target={target}
        position={[-54, 76, -37]}
        intensity={3.6}
        color="#ffe1b7"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-43}
        shadow-camera-right={43}
        shadow-camera-top={46}
        shadow-camera-bottom={-40}
        shadow-camera-near={1}
        shadow-camera-far={210}
        shadow-normalBias={0.037}
        shadow-bias={-0.00014}
        shadow-radius={2.1}
      />
      <directionalLight position={[5, 6, 8]} color="#e0edff" intensity={0.22} />
      <pointLight position={[14, 22.58, 24]} color="#fff1da" intensity={10} />
      <pointLight position={[16.8, 3.19, 24]} color="#ffe4b8" intensity={14} />
      <Buildings ride={j.ride} {...block} />
      <Streets {...block} />
      <Traffic simulation={j.traffic} {...block} />
      <Pedestrians simulation={j.traffic} {...block} />
      <group position={[11, 0.14, 24]} rotation-y={-Math.PI / 2}>
        <BuildingInterior ride={j.ride} />
      </group>
      <group ref={floor}>
        <Residence room={room} />
        <Apartment />
      </group>
      <group ref={car}>
        <PlayerCar motion={controls} />
      </group>
      <group ref={marker} rotation-x={-Math.PI / 2}>
        <mesh>
          <ringGeometry args={[0.145, 0.18, 32]} />
          <meshBasicMaterial color="#ffcc77" transparent opacity={0.89} />
        </mesh>
      </group>
    </>
  );
}
function World(props: Props) {
  return (
    <Canvas
      flat
      shadows={{ type: T.PCFShadowMap }}
      camera={{ near: 0.045, far: 270, position: [start[0], 1.7, start[1]] }}
      dpr={[1, 1.32]}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
      fallback={<p>Enable WebGL 2 to explore Boston.</p>}
    >
      <Suspense fallback={null}>
        <Rig {...props} />
      </Suspense>
    </Canvas>
  );
}
export default memo(World);
