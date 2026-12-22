'use client';
import { Canvas, useFrame, useThree, useLoader } from '@react-three/fiber';
import { memo, Suspense, useEffect, useLayoutEffect, useState, useMemo, useRef, type RefObject } from 'react';
import * as T from 'three';
import { clamp, deg, step, type Input, type Mode, type Pose, type Point } from '../../lib/navigation';
import { Motion, footprint } from '../../lib/v001/motion';
import type { Plan, RoomObject } from '../../lib/v001/types';
import Architecture from './Architecture';
import Furniture from './Furniture';
import PanelPhoto from './PanelPhoto';
import { aim } from '../../lib/v001/objects';
import Car from '../Car';

export type Controller = {
  pick: (u: number, v: number) => boolean;
  save: () => Promise<void>;
  look: (item: RoomObject) => void;
};
type Props = {
  plan: Plan;
  mode: Mode;
  input: Input;
  paused: boolean;
  api: RefObject<Controller | null>;
  selected?: string;
  onPose: (pose: Pose, path: Point[]) => void;
};

function Lighting({ plan, drive }: { plan: Plan; drive: boolean }) {
  const source = useLoader(T.TextureLoader, plan.photo);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    if (!plan.panorama) return;
    const map = source.clone();
    map.mapping = T.EquirectangularReflectionMapping;
    map.colorSpace = T.SRGBColorSpace;
    map.needsUpdate = true;
    scene.environment = map;
    scene.environmentIntensity = 0.35;
    return () => {
      scene.environment = null;
      map.dispose();
    };
  }, [source, plan, scene]);
  useEffect(() => {
    // Only the car casts moving shadows. Update once for static rooms.
    gl.shadowMap.autoUpdate = drive;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [drive, gl, plan]);
  const yaw = plan.windows[0]?.yaw ?? 0;
  const x = -5 * Math.cos(yaw) - 11 * Math.sin(yaw),
    z = 5 * Math.sin(yaw) - 11 * Math.cos(yaw);
  return (
    <>
      <hemisphereLight intensity={2.09} color="#fffaf0" groundColor="#c9aa8c" />
      <directionalLight
        position={[x, 5.65, z]}
        color="#ffedce"
        intensity={3.45}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-camera-near={0.3}
        shadow-camera-far={25}
        shadow-normalBias={0.015}
        shadow-bias={-0.00016}
        shadow-radius={3.8}
      />
      <directionalLight position={[-x, 6, -z]} color="#eff5ff" intensity={0.93} />
      <pointLight position={[0, 2.74, 0]} color="#ffe8c5" intensity={4.6} decay={1.6} />
    </>
  );
}
function Outline({ item }: { item: RoomObject }) {
  const line = useMemo(() => {
    const points = footprint(item).map(([x, z]) => new T.Vector3(x, 0.03, z));
    return new T.TubeGeometry(new T.CatmullRomCurve3(points, true), 168, 0.015, 5, true);
  }, [item]);
  return (
    <mesh geometry={line}>
      <meshBasicMaterial color="#ceff62" depthTest={false} transparent opacity={0.83} />
    </mesh>
  );
}
async function saveModel(group: T.Group, id: string) {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const bytes = await new GLTFExporter().parseAsync(group, { binary: true, maxTextureSize: 2048 });
  if (!(bytes instanceof ArrayBuffer)) throw new Error('Export failed');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));
  a.download = id + '-v001.glb';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
const Furnishings = memo(function Furnishings({ items, photo }: { items: RoomObject[]; photo: string }) {
  return items.map((item) => (
    <group
      key={item.id}
      position={[item.x, 0, item.z]}
      rotation-y={item.yaw}
      name={item.id}
      userData={{ label: item.label, score: item.score, source: item.source }}
    >
      <Furniture item={item} />
      {item.uv && <PanelPhoto item={item} photo={photo} />}
    </group>
  ));
});

function Scene({ plan, mode, api, input, onPose, paused, selected }: Props) {
  const car = useRef<T.Group>(null),
    model = useRef<T.Group>(null),
    marker = useRef<T.Group>(null);
  const drive = mode === 'drive';
  const [nav] = useState(() => new Motion(plan));
  useLayoutEffect(() => nav.updatePlan(plan), [nav, plan]);
  const cam = useThree((s) => s.camera) as T.PerspectiveCamera;
  const time = useRef({ acc: 0, bob: 0, stride: 0, last: -1 });
  const highlight = plan.objects.find((o) => o.id === selected);
  useEffect(() => {
    api.current = {
      pick: (u, v) => {
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2(u, v), cam);
        const p = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
        if (!p) return false;
        // Scale distant rays down to the interior of the room, keeping the
        // click on the same bearing when the user taps near the horizon.
        const [lo, , hi] = plan.boundary;
        const dx = p.x - nav.pose.x,
          dz = p.z - nav.pose.z;
        const t = Math.min(
          1,
          dx ? ((dx > 0 ? hi[0] : lo[0]) - nav.pose.x) / dx : 1,
          dz ? ((dz > 0 ? hi[1] : lo[1]) - nav.pose.z) / dz : 1,
        );
        return nav.goTo(nav.pose.x + t * dx, nav.pose.z + t * dz);
      },
      look: (item) => {
        nav.cancel();
        nav.advance(input, 'walk');
        aim(item, nav.pose);
        input.zoom = 1;
      },
      save: () => saveModel(model.current!, plan.id),
    };
    return () => {
      api.current = null;
      nav.dispose();
    };
  }, [nav, cam, plan, api, input]);
  useFrame(({ clock }, dt) => {
    const tick = time.current;
    if (!paused) {
      tick.acc += Math.min(dt, 4 * step);
      while (tick.acc >= step) {
        nav.advance(input, mode);
        tick.acc -= step;
      }
    }
    const { x, z, yaw, pitch, speed } = nav.pose;
    const heading = nav.heading;
    cam.fov = (drive ? 65 : cam.aspect < 1 ? 79 : 62) / (drive ? clamp(input.zoom, 0.92, 1.16) : input.zoom);
    cam.updateProjectionMatrix();
    if (drive && car.current) {
      car.current.position.set(x, 0.008, z);
      car.current.rotation.y = -yaw;
      const back = nav.chaseDistance(cam.aspect < 1 ? 1.17 : 1.03);
      const height = 0.72 + 0.1 * back;
      cam.position.set(x - Math.sin(heading) * back, height, z + Math.cos(heading) * back);
      cam.rotation.set(pitch - Math.atan2(height - 0.1, back) + cam.fov * deg * 0.12, -heading, 0, 'YXZ');
    } else {
      tick.stride += Math.min(dt, 0.05) * speed * 7.6;
      tick.bob = T.MathUtils.damp(tick.bob, Math.min(1, speed), 10, dt);
      cam.position.set(x, 1.5 + 0.013 * Math.sin(tick.stride) * tick.bob, z);
      cam.rotation.set(pitch, -heading, 0, 'YXZ');
    }
    if (marker.current) {
      const target = nav.route.at(-1);
      marker.current.visible = !!target;
      if (target) marker.current.position.set(target[0], 0.018, target[1]);
    }
    if (clock.elapsedTime - tick.last > 1 / 18) {
      tick.last = clock.elapsedTime;
      onPose({ ...nav.pose, yaw: heading }, nav.route.slice());
    }
  });
  return (
    <>
      <Lighting plan={plan} drive={drive} />
      <group ref={model} name={plan.title}>
        <Architecture plan={plan} />
        <Furnishings items={plan.objects} photo={plan.photo} />
      </group>
      {highlight && <Outline item={highlight} />}
      {drive && (
        <group ref={car}>
          <Car motion={nav.motion} />
        </group>
      )}
      <group ref={marker} visible={false} rotation-x={-Math.PI / 2}>
        <mesh>
          <ringGeometry args={[0.12, 0.144, 48]} />
          <meshBasicMaterial color="#ceff62" />
        </mesh>
        <mesh>
          <circleGeometry args={[0.12, 48]} />
          <meshBasicMaterial transparent opacity={0.33} color="#ceff62" />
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
      dpr={[1, 1.65]}
      gl={{ antialias: true, preserveDrawingBuffer: true, alpha: false }}
      camera={{ near: 0.015, far: 45, position: [0, 1.5, 0] }}
      fallback={<span>WebGL 2 is required for room exploration.</span>}
    >
      <color attach="background" args={['#171a16']} />
      <Suspense key={props.plan.id} fallback={null}>
        <Scene {...props} />
      </Suspense>
    </Canvas>
  );
}
export default memo(World);
