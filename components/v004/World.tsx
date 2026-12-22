'use client';
import Outskirts from './Outskirts';
import { Canvas, useFrame, useThree, useLoader } from '@react-three/fiber';
import { memo, Suspense, useState, useRef, useEffect, useMemo, type RefObject } from 'react';
import * as T from 'three';
import { step } from '../../lib/navigation';
import { grid, buildings, entriesFor, frontOf, length, type Home } from '../../lib/v004/site';
import { ChaseCamera } from '../../lib/v004/chase';
import { start, type Journey, type Mode } from '../../lib/v004/journey';
import { openLine } from '../../lib/v004/routes';
import Buildings from './Buildings';
import Impact, { recoil } from './Impact';
import VisitView from './Visit';
import Architecture from '../v001/Architecture';
import Furniture from '../v001/Furniture';
import PanelPhoto from '../v001/PanelPhoto';
import Daylight from '../v003/Daylight';
import Traffic, { PlayerCar } from '../v003/Traffic';
import Streets from '../v003/Streets';
import Pedestrians from '../v003/Pedestrians';

export type Controls = { pick: (x: number, y: number) => void };
type Props = {
  j: Journey;
  homes: Home[];
  room: Home;
  controls: RefObject<Controls | null>;
  pin: RefObject<HTMLButtonElement | null>;
  paused: RefObject<boolean>;
  report: () => void;
};
function Source({ home }: { home: Home }) {
  const texture = useLoader(T.TextureLoader, home.plan.photo);
  const map = useMemo(() => {
    const t = texture.clone();
    t.colorSpace = T.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }, [texture]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh scale={[-1, 1, 1]} rotation-y={-Math.PI / 2}>
      <sphereGeometry args={[9, 96, 64]} />
      <meshBasicMaterial side={T.BackSide} map={map} />
    </mesh>
  );
}
function Interior({ home }: { home: Home }) {
  return (
    <>
      <Architecture plan={home.plan} />
      {home.plan.objects.map((item) => (
        <group key={item.id} position={[item.x, 0, item.z]} rotation-y={item.yaw}>
          <Furniture item={item} />
          {item.uv && <PanelPhoto item={item} photo={home.plan.photo} />}
        </group>
      ))}
      <pointLight position={[0, 2.6, 0]} intensity={7} color="#ffe4c3" />
      <hemisphereLight intensity={0.85} color="#f7f6ff" groundColor="#dbbba4" />
    </>
  );
}
const proj = new T.Vector3();
function Rig({ j, homes, room, controls, pin, report, paused }: Props) {
  const cam = useThree((s) => s.camera) as T.PerspectiveCamera;
  const chase = useMemo(() => new ChaseCamera(), []);
  const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const gl = useThree((s) => s.gl);
  const entries = useMemo(() => entriesFor(homes), [homes]);
  const clock = useRef({ acc: 0, last: -1, shadow: -1, stride: 0, eye: 0.14 });
  const [tile, setTile] = useState({ ix: 0, iz: 0 });
  const [layer, setLayer] = useState<Mode>('walk');
  const [visit, setVisit] = useState(j.visit);
  const light = useRef<T.DirectionalLight>(null),
    player = useRef<T.Group>(null),
    interior = useRef<T.Group>(null),
    outside = useRef<T.Group>(null);
  const target = useMemo(() => new T.Object3D(), []);
  const motion = useMemo(() => ({ steering: 0, speed: 0 }), []);
  useEffect(() => {
    j.homes = homes;
  }, [homes, j]);
  useEffect(() => {
    useLoader.preload(T.TextureLoader, room.plan.photo);
  }, [room.plan.photo]);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    controls.current = {
      pick: (x, y) => {
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2(x, y), cam);
        // Touch the actual door on the street. At shared entrances, give
        // the selected apartment priority over other units at that address.
        if (j.mode === 'walk') {
          for (const h of [j.home, ...j.homes]) {
            const { door, yaw, step } = frontOf(h);
            if (length(j.pos, door) > 18) continue;
            const normal = new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
            if (ray.ray.direction.dot(normal) >= 0) continue;
            const at = new T.Vector3(door[0], 0, door[1]).addScaledVector(normal, 0.16);
            const face = new T.Plane().setFromNormalAndCoplanarPoint(normal, at);
            const hit = ray.ray.intersectPlane(face, new T.Vector3());
            if (
              hit &&
              hit.y > 0.18 &&
              hit.y < 2.62 &&
              Math.hypot(hit.x - at.x, hit.z - at.z) < 0.96 &&
              openLine(j.pos, step)
            ) {
              j.select(h);
              j.walk();
              return;
            }
          }
        }
        const hit = ray.ray.intersectPlane(
          new T.Plane(new T.Vector3(0, 1, 0), j.inside ? 0 : -0.14),
          new T.Vector3(),
        );
        if (hit) j.go([hit.x, hit.z]);
      },
    };
    return () => {
      controls.current = null;
      gl.shadowMap.autoUpdate = true;
    };
  }, [j, controls, cam, gl]);
  useFrame(({ size, clock: t }, dt) => {
    const k = clock.current;
    // A 4x route must not spend leftover simulation time on an unloaded
    // entrance or advance the camera while React is mounting a new scene.
    if (!paused.current && j.visit === visit) {
      k.acc += Math.min(dt, 0.12) * (j.auto ? j.rate : 1);
      while (k.acc >= step) {
        k.acc -= step;
        const guided = j.auto;
        j.advance();
        if (j.visit !== visit || (guided && !j.auto)) {
          k.acc = 0;
          break;
        }
      }
    }
    const city = !j.visit && !j.inside;
    if (outside.current) outside.current.visible = city || (!!j.visit && !visit && layer === 'walk');
    if (interior.current)
      interior.current.visible = j.mode === 'room' || (!!j.visit && !visit && layer === 'room');
    if (layer !== j.mode || visit !== j.visit) {
      setLayer(j.mode);
      setVisit(j.visit);
      gl.shadowMap.needsUpdate = true;
    }
    const [x, z] = j.pos,
      ix = grid.indexX(x),
      iz = grid.indexZ(z);
    if (ix !== tile.ix || iz !== tile.iz) setTile({ ix, iz });
    if (light.current && t.elapsedTime - k.shadow > 0.064) {
      const streetLight = city || (j.visit && j.visit.streetDepth > -12 && j.visit.floorNumber > 1);
      const a = streetLight ? Math.round(x / 4) * 4 : 0,
        b = streetLight ? Math.round(z / 4) * 4 : 0;
      target.position.set(a, 1, b);
      light.current.position.set(a - 51, 76, b - 34);
      gl.shadowMap.needsUpdate = true;
      k.shadow = t.elapsedTime;
    }
    const portrait = size.width < size.height;
    if (!paused.current) k.stride += dt * Math.min(18, Math.abs(j.speed) * 5);
    if (player.current) {
      player.current.visible = j.driving || !!j.parked;
      const p = j.driving ? j.pos : j.parked?.p;
      if (p) {
        player.current.position.set(p[0], 0.009, p[1]);
        player.current.rotation.set(0, -(j.driving ? j.yaw : j.parked!.yaw), 0, 'YXZ');
        motion.speed = j.driving ? j.speed : 0;
        motion.steering = j.steer;
      }
    }
    cam.near = 0.045;
    cam.fov = portrait ? 80 : j.driving ? 56 : j.mode === 'photo' ? 73 : j.inside ? 66 : 61;
    if (!j.driving) chase.reset();
    if (j.driving) {
      const elapsed = paused.current ? 0 : Math.min(dt, 0.12) * (j.auto ? j.rate : 1);
      const eye = chase.follow(x, z, j.yaw, portrait, elapsed);
      cam.position.set(eye.x, 2.96, eye.z);
      cam.rotation.set(j.pitch - Math.atan2(2.26, eye.back) + 0.12, -eye.yaw, 0, 'YXZ');
      if (player.current && j.impact) recoil(j.impact, j.yaw, player.current, cam, reducedMotion.matches);
    } else if (j.mode === 'room' && j.nav) {
      const p = j.nav.pose;
      cam.position.set(p.x, 1.5, p.z);
      cam.rotation.set(p.pitch, -p.yaw, 0, 'YXZ');
    } else if (j.mode === 'photo') {
      cam.position.set(0, 0, 0);
      cam.rotation.set(j.pitch, -j.yaw, 0, 'YXZ');
    } else if (city) {
      k.eye = T.MathUtils.damp(k.eye, grid.groundLevel(x, z), 20, dt);
      cam.position.set(x, k.eye + 1.61 + 0.015 * Math.sin(k.stride) * Math.min(1, j.speed), z);
      cam.rotation.set(j.pitch, -j.yaw, 0, 'YXZ');
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (pin.current) {
      const f = frontOf(j.home),
        d = length(j.pos, f.door);
      proj
        .set(
          f.door[0] + Math.sin(f.yaw) * 0.5,
          Math.min(10, 3.9 + d * 0.024),
          f.door[1] + Math.cos(f.yaw) * 0.5,
        )
        .project(cam);
      const u = 0.5 * (proj.x + 1) * size.width,
        v = 0.5 * (1 - proj.y) * size.height;
      pin.current.style.visibility =
        city &&
        d > 4.5 &&
        d < 170 &&
        proj.z < 1 &&
        u > 75 &&
        u < size.width - 75 &&
        v > 115 &&
        v < size.height - 156
          ? 'visible'
          : 'hidden';
      pin.current.style.transform =
        'translate(' + Math.round(u) + 'px,' + Math.round(v) + 'px) translate(-50%,-100%)';
    }
    if (t.elapsedTime - k.last > 0.075 && !paused.current) {
      k.last = t.elapsedTime;
      report();
    }
  }, -1);
  return (
    <>
      <Daylight />
      <fog attach="fog" args={['#c3cfdc', 75, 194]} />
      <primitive object={target} />
      <hemisphereLight intensity={1.24} color="#e6f2ff" groundColor="#d3bc9a" />
      <directionalLight
        ref={light}
        target={target}
        position={[-51, 76, -34]}
        intensity={3.45}
        color="#ffdfbc"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-40}
        shadow-camera-right={40}
        shadow-camera-top={40}
        shadow-camera-bottom={-40}
        shadow-camera-near={1}
        shadow-camera-far={205}
        shadow-normalBias={0.035}
        shadow-bias={-0.00014}
        shadow-radius={2}
      />
      <directionalLight intensity={0.36} position={[8, 6, 3]} color="#e0edff" />
      <group ref={outside}>
        <Buildings buildings={buildings} entries={entries} j={j} />
        <Outskirts {...tile} />
        <Streets {...tile} grid={grid} />
        <Traffic {...tile} simulation={j.traffic} />
        <Pedestrians {...tile} simulation={j.traffic} />
        <group ref={player}>
          <PlayerCar motion={motion} />
        </group>
        <Impact j={j} />
      </group>
      {visit && <VisitView j={j} visit={visit} street={outside} room={interior} />}
      <group ref={interior} visible={false}>
        <Suspense fallback={null}>{(visit || layer === 'room') && <Interior home={room} />}</Suspense>
      </group>
      <Suspense fallback={null}>{layer === 'photo' && <Source home={j.home} />}</Suspense>
    </>
  );
}
function World(props: Props) {
  return (
    <Canvas
      flat
      shadows={{ type: T.PCFShadowMap }}
      camera={{ near: 0.045, far: 260, position: [start[0], 1.75, start[1]] }}
      dpr={[1, 1.3]}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
    >
      <Suspense fallback={null}>
        <Rig {...props} />
      </Suspense>
    </Canvas>
  );
}
export default memo(World);
