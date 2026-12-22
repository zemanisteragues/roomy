'use client';
import { lazy } from 'react';
import Outskirts from './Outskirts';
import { Canvas, useFrame, useThree, useLoader } from '@react-three/fiber';
import { memo, Suspense, useState, useRef, useEffect, useMemo, type RefObject } from 'react';
import * as T from 'three';
import { step } from '../../lib/navigation';
import { grid, buildings, entriesFor, length, type Home } from '../../lib/v005/site';
import Walker from './Walker';
import { ChaseCamera, WalkCamera } from '../../lib/v005/chase';
import { start, type Journey, type Mode } from '../../lib/v005/journey';
import Buildings from './Buildings';
import Impact, { recoil } from './Impact';
import VisitView from './Visit';
import Architecture from '../v001/Architecture';
import Furniture from '../v001/Furniture';
import PanelPhoto from '../v001/PanelPhoto';
import Daylight from './Daylight';
import Traffic from '../v003/Traffic';
import { PlayerCar } from './Car';
import Streets from './Streets';
import Pedestrians from '../v003/Pedestrians';

import { isCity } from '../../lib/v006/isCity';
import { groundPick } from '../../lib/v006/terrain';
import Weather from '../v006/Weather';
import { bostonSun } from '../../lib/v006/sun';
const BostonScene = lazy(() => import('../v006/Scene'));
const CampusScene = lazy(() => import('./campus/Scene'));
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
  const walker = useRef<T.Group>(null);
  const follow = useMemo(
    () => new WalkCamera(j.campus?.obstructed, isCity(j.campus) ? j.traffic.cars : undefined),
    [j],
  );
  const chase = useMemo(
    () => new ChaseCamera(j.campus?.obstructed, isCity(j.campus) ? j.traffic.cars : undefined),
    [j],
  );
  const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const gl = useThree((s) => s.gl);
  const entries = useMemo(() => entriesFor(homes, j.resolve), [homes, j]);
  const clock = useRef({ acc: 0, last: -1, shadow: -1, stride: 0, eye: 0.14, rise: NaN });
  const [tile, setTile] = useState({ ix: 0, iz: 0 });
  const [layer, setLayer] = useState<Mode>('walk');
  const [visit, setVisit] = useState(j.visit);
  const holdFrame = useRef(false);
  const light = useRef<T.DirectionalLight>(null),
    player = useRef<T.Group>(null),
    interior = useRef<T.Group>(null),
    panorama = useRef<T.Group>(null),
    outside = useRef<T.Group>(null);
  const target = useMemo(() => new T.Object3D(), []);
  const motion = useMemo(() => ({ steering: 0, speed: 0, braking: false, active: false }), []);
  const sun = useMemo(
    () =>
      isCity(j.campus)
        ? bostonSun(window.matchMedia('(pointer: coarse)').matches, gl.capabilities.maxTextureSize)
        : null,
    [j, gl],
  );
  useEffect(() => () => sun?.dispose(), [sun]);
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
            const { door, yaw, step } = j.resolve(h);
            if (length(j.pos, door) > 18) continue;
            const normal = new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
            if (ray.ray.direction.dot(normal) >= 0) continue;
            const at = new T.Vector3(door[0], j.campus?.ground?.(...door) ?? 0, door[1]).addScaledVector(
              normal,
              0.16,
            );
            const face = new T.Plane().setFromNormalAndCoplanarPoint(normal, at);
            const hit = ray.ray.intersectPlane(face, new T.Vector3());
            if (
              hit &&
              hit.y - at.y > 0.18 &&
              hit.y - at.y < 2.62 &&
              Math.hypot(hit.x - at.x, hit.z - at.z) < 0.96 &&
              j.sight(j.pos, step)
            ) {
              j.select(h);
              j.walk();
              return;
            }
          }
        }
        if (j.mode === 'walk' && j.campus?.ground) {
          const picked = groundPick(j.campus.ground, ray.ray.origin, ray.ray.direction);
          if (picked) j.go(picked);
          return;
        }
        const hit = ray.ray.intersectPlane(
          new T.Plane(new T.Vector3(0, 1, 0), j.inside || j.campus ? 0 : -0.14),
          new T.Vector3(),
        );
        if (hit && hit.distanceTo(cam.position) <= cam.far) j.go([hit.x, hit.z]);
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
      ix = j.campus ? 0 : grid.indexX(x),
      iz = j.campus ? 0 : grid.indexZ(z);
    const changingTile = ix !== tile.ix || iz !== tile.iz;
    if (changingTile) setTile({ ix, iz });
    // Fast travel moves the camera before React commits the apartment.
    // Wait for the suspended photo meshes too, including on first load.
    const pending =
      layer !== j.mode ||
      visit !== j.visit ||
      (city && changingTile) ||
      (j.mode === 'room' && (room.id !== j.home.id || !interior.current?.children.length)) ||
      (j.mode === 'photo' && !panorama.current?.children.length);
    if (holdFrame.current && !pending) k.shadow = -1;
    holdFrame.current = pending;
    // Dynamic casters and the shadow camera must describe the same frame.
    // At cruising speed a 64 ms cache left the car a metre ahead of its shadow.
    const live = !paused.current && (j.driving || (sun && (city || !!j.visit)));
    if (live || k.shadow < 0 || (!paused.current && t.elapsedTime - k.shadow > 0.064)) {
      if (!sun && light.current) {
        const street = city || (j.visit && j.visit.streetDepth > -12 && j.visit.floorNumber > 1);
        const a = street ? Math.round(x / 4) * 4 : 0,
          b = street ? Math.round(z / 4) * 4 : 0;
        target.position.set(a, 1, b);
        light.current.position.set(a + 15, 69, b - 48);
      }
      gl.shadowMap.needsUpdate = true;
      k.shadow = t.elapsedTime;
    }
    const portrait = size.width < size.height;
    if (!paused.current) k.stride += dt * Math.min(18, Math.abs(j.speed) * 5);
    if (player.current) {
      player.current.visible = j.driving || !!j.parked;
      const p = j.driving ? j.pos : j.parked?.p;
      if (p) {
        const yaw = j.driving ? j.yaw : j.parked!.yaw;
        const sx = Math.sin(yaw),
          cz = Math.cos(yaw);
        // Each axle climbs a curb separately. The chassis rests on the
        // average height of all four wheels, even at a diagonal crossing.
        const wheel = (side: number, end: number) =>
          j.ground(p[0] + 0.81 * side * cz + 1.38 * end * sx, p[1] + 0.81 * side * sx - 1.38 * end * cz);
        const fl = wheel(-1, 1),
          fr = wheel(1, 1),
          rl = wheel(-1, -1),
          rr = wheel(1, -1);
        player.current.position.set(p[0], 0.009 + (fl + fr + rl + rr) / 4, p[1]);
        player.current.rotation.set(
          Math.atan((fl + fr - rl - rr) / 5.52),
          -yaw,
          Math.atan((fr + rr - fl - rl) / 3.24),
          'YXZ',
        );
        motion.active = j.driving;
        motion.speed = j.driving ? j.speed : 0;
        motion.steering = j.steer;
        motion.braking =
          j.driving &&
          (j.yielding ||
            j.input.keys.has('Space') ||
            (j.speed > 0 &&
              (j.input.keys.has('KeyS') || j.input.keys.has('ArrowDown') || j.input.stick[1] > 0.1)) ||
            (j.speed < 0 &&
              (j.input.keys.has('KeyW') || j.input.keys.has('ArrowUp') || j.input.stick[1] < -0.1)));
      }
    }
    // Extra depth precision for the distant windows and road markings.
    cam.near = sun && city ? (j.driving ? 0.22 : 0.105) : 0.045;
    const third = j.mode === 'walk' && j.thirdPerson;
    if (walker.current) walker.current.visible = false;
    if (!third) follow.reset();
    cam.fov = third
      ? portrait
        ? 70
        : 53
      : portrait
        ? 80
        : j.driving
          ? 52
          : j.mode === 'photo'
            ? 73
            : j.inside
              ? 66
              : 60;
    if (!j.driving) {
      chase.reset();
      k.rise = NaN;
    }
    if (j.driving) {
      const elapsed = paused.current ? 0 : Math.min(dt, 0.12) * (j.auto ? j.rate : 1);
      const eye = chase.follow(x, z, j.yaw, portrait, elapsed);
      if (sun) cam.fov += (portrait ? 5 : 12) * (1 - T.MathUtils.smoothstep(eye.back, 3.3, 6.8));
      const height = j.ground(x, z);
      // Keep the road in view over a crest without transmitting every
      // change in grade to the camera. Retain clearance when a wall
      // forces the camera up against the rear bumper.
      const grade = sun ? T.MathUtils.clamp(j.ground(eye.x, eye.z) - height, -0.95, 0.95) : 0;
      k.rise = Number.isNaN(k.rise) ? grade : T.MathUtils.damp(k.rise, grade, 11, elapsed);
      const lift = Math.max(0, 5.5 - eye.back) * 0.4;
      const lower = sun ? (portrait ? 0.57 : 0.69) * T.MathUtils.smoothstep(eye.back, 3, 6) : 0;
      // Leave the tail lamps and wheels clear of the portrait minimap.
      const framing = sun && portrait ? -0.012 : 0.1;
      cam.position.set(eye.x, 3.04 - lower + height + k.rise + lift, eye.z);
      cam.rotation.set(
        j.pitch - Math.atan2(2.3 - lower * 0.72 + k.rise + lift, Math.max(1.4, eye.back)) + framing,
        -eye.yaw,
        0,
        'YXZ',
      );
      if (player.current && j.impact) recoil(j.impact, j.yaw, player.current, cam, reducedMotion.matches);
    } else if (j.mode === 'room' && j.nav) {
      const p = j.nav.pose;
      cam.position.set(p.x, 1.5, p.z);
      cam.rotation.set(p.pitch, -p.yaw, 0, 'YXZ');
    } else if (j.mode === 'photo') {
      cam.position.set(0, 0, 0);
      cam.rotation.set(j.pitch, -j.yaw, 0, 'YXZ');
    } else if (city) {
      const surface = j.ground(x, z);
      k.eye =
        j.campus?.ground && Math.abs(k.eye - surface) > 0.35
          ? surface
          : T.MathUtils.damp(k.eye, surface, 20, dt);
      if (third) {
        const eye = follow.follow(x, z, j.yaw, j.pitch, portrait, dt);
        if (walker.current) walker.current.visible = eye.show;
        cam.position.set(
          eye.x,
          Math.max(k.eye + eye.height, (j.campus?.ground?.(eye.x, eye.z) ?? -Infinity) + 0.65),
          eye.z,
        );
        cam.rotation.set(eye.pitch, -j.yaw, 0, 'YXZ');
      } else {
        cam.position.set(
          x,
          k.eye + 1.61 + (reducedMotion.matches ? 0 : 0.012) * Math.sin(k.stride) * Math.min(1, j.speed),
          z,
        );
        cam.rotation.set(j.pitch, -j.yaw, 0, 'YXZ');
      }
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    if (pin.current) {
      const f = j.front,
        d = length(j.pos, f.door);
      proj
        .set(
          f.door[0] + Math.sin(f.yaw) * 0.5,
          (j.campus?.ground?.(...f.door) ?? 0) + Math.min(10, 3.9 + d * 0.024),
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
        u > 110 &&
        u < size.width - 110 &&
        v > (portrait ? 185 : 143) &&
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
  // The apartment has its own shadow map. Crop it to the interior to
  // maintain the existing texels per metre at a lower memory cost.
  const extent = sun ? 13 : 40;
  const localLight = (
    <directionalLight
      ref={light}
      target={target}
      position={[15, 69, -48]}
      intensity={4.4}
      color="#ffdbac"
      castShadow
      shadow-mapSize={sun ? [1024, 1024] : [3072, 3072]}
      shadow-camera-left={-extent}
      shadow-camera-right={extent}
      shadow-camera-top={extent}
      shadow-camera-bottom={-extent}
      shadow-camera-near={1}
      shadow-camera-far={205}
      shadow-normalBias={0.029}
      shadow-bias={-0.00014}
      shadow-radius={3.2}
    />
  );
  const fill = (
    <>
      <hemisphereLight intensity={1.45} color="#d6e6ff" groundColor="#d6bca0" />
      <directionalLight intensity={0.23} position={[8, 6, 3]} color="#e0edff" />
    </>
  );
  return (
    <>
      {!sun && fill}
      <Daylight sun={sun} j={j} holdFrame={holdFrame} />
      <fog
        attach="fog"
        args={
          j.campus?.ground ? ['#b3c8d5', 85, 1160] : j.campus ? ['#c0d3de', 90, 1030] : ['#c5d1d7', 48, 225]
        }
      />
      <primitive object={target} />
      {!sun && localLight}
      <group ref={outside}>
        {sun && <Weather sun={sun} j={j} paused={paused} />}
        {isCity(j.campus) ? (
          <BostonScene city={j.campus} j={j} entries={entries} />
        ) : j.campus ? (
          <CampusScene j={j} entries={entries} />
        ) : (
          <>
            <Buildings buildings={buildings} entries={entries} j={j} />
            <Outskirts {...tile} />
            <Streets {...tile} grid={grid} />
            <Traffic {...tile} simulation={j.traffic} />
            <Pedestrians {...tile} simulation={j.traffic} />
          </>
        )}
        <group ref={walker}>
          <Walker j={j} />
        </group>
        <group ref={player}>
          <PlayerCar motion={motion} boston={!!sun} ground={j.campus?.ground} />
        </group>
        <Impact j={j} />
      </group>
      {visit && <VisitView j={j} visit={visit} street={outside} room={interior} />}
      <group ref={interior} visible={false}>
        <Suspense fallback={null}>
          {(visit || layer === 'room') && (
            <>
              {sun && fill}
              {sun && localLight}
              <Interior home={room} />
            </>
          )}
        </Suspense>
      </group>
      <group ref={panorama}>
        <Suspense fallback={null}>{layer === 'photo' && <Source home={j.home} />}</Suspense>
      </group>
    </>
  );
}
function World(props: Props) {
  return (
    <Canvas
      flat
      shadows={{ type: T.PCFShadowMap }}
      camera={{ near: 0.045, far: props.j.campus ? 2000 : 260, position: [start[0], 1.75, start[1]] }}
      dpr={[1, 1.5]}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
    >
      <Suspense fallback={null}>
        <Rig {...props} />
      </Suspense>
    </Canvas>
  );
}
export default memo(World);
