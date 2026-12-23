'use client';
import { lazy, useContext } from 'react';
import { WindowContext, type WindowResources } from '../v007/windowResources';
import Outskirts from './Outskirts';
import { Canvas, useFrame, useThree, useLoader } from '@react-three/fiber';
import { memo, Suspense, useState, useRef, useEffect, useLayoutEffect, useMemo, type RefObject } from 'react';
import * as T from 'three';
import { Inside, Fixture, Windows } from '../v007/Inside';
import { RoomDoor } from '../v007/RoomDoor';
import { EXIT, type Portal } from '../../lib/v007/suite';
import { roomFinish, type RoomFinish } from '../../lib/v007/interiors';
import { kitchenWall } from '../v007/Kitchen';
import { step } from '../../lib/navigation';
import { grid, buildings, entriesFor, length, type Home } from '../../lib/v005/site';
import Walker from './Walker';
import type { Runtime } from '../../lib/v008/runtime';
import { projectLight } from '../../lib/v008/probe';
import { Splash } from '../v008/Splash';
import { floatingBody } from '../../lib/v008/water';
import { cameraFloor, DrivePose } from '../../lib/v008/motion';
import { WalkingCamera } from '../../lib/v007/walkCamera';
import { ChaseCamera, WalkCamera } from '../../lib/v005/chase';
import { start, type Journey, type Mode } from '../../lib/v005/journey';
import Buildings from './Buildings';
import Impact, { recoil } from './Impact';
import VisitView, { pickLift } from './Visit';
import Architecture from '../v001/Architecture';
import Furniture from '../v001/Furniture';
import PanelPhoto from '../v001/PanelPhoto';
import Daylight from './Daylight';
import Traffic from '../v003/Traffic';
import { currentSeat, stand, updateBench } from '../../lib/v007/bench';
import { Suspension } from '../../lib/v007/suspension';
import { garage, vehicles } from '../../lib/v007/vehicle';
import Cockpit from '../v007/Cockpit';
import Tires from '../v007/Tires';
import { PlayerCar } from './Car';
import Streets from './Streets';
import Pedestrians from '../v003/Pedestrians';

import { isCity } from '../../lib/v006/isCity';
import { groundPick } from '../../lib/v006/terrain';
import Weather from '../v006/Weather';
import { atmosphere } from '../../lib/v006/atmosphere';
import { preferences, shadows } from '../../lib/v007/preferences';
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
// Use the room's own colors for diffuse bounce and glossy reflections.
// Limit the working resolution before Three builds its prefiltered cube map.
const probes = new WeakMap<T.Texture, ReturnType<typeof projectLight>>();
function RoomLight({ photo, engine }: { photo: string; engine?: Runtime }) {
  const source = useLoader(T.TextureLoader, photo);
  const scene = useThree((s) => s.scene);
  const probe = useMemo(() => (engine ? new T.LightProbe(undefined, 0) : null), [engine, source]);
  useLayoutEffect(() => {
    const previous = scene.environment,
      intensity = scene.environmentIntensity;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source.image as HTMLImageElement, 0, 0, 512, 256);
    const map = new T.CanvasTexture(canvas);
    map.mapping = T.EquirectangularReflectionMapping;
    map.colorSpace = T.SRGBColorSpace;
    scene.environment = map;
    scene.environmentIntensity = 0.92;
    let live = true;
    if (engine && probe) {
      engine.lighting = 'pending';
      const estimate = probes.get(source) ?? projectLight(ctx.getImageData(0, 0, 512, 256).data);
      probes.set(source, estimate);
      void estimate.then(({ sh, backend }) => {
        if (!live) return;
        probe.sh.copy(sh);
        probe.intensity = 0.001;
        engine.lighting = backend;
      });
    }
    return () => {
      live = false;
      if (engine) engine.lighting = 'none';
      scene.environment = previous;
      scene.environmentIntensity = intensity;
      map.dispose();
    };
  }, [scene, source, probe, engine]);
  useFrame((_, dt) => {
    if (!probe || probe.intensity === 0 || probe.intensity >= 0.36) return;
    // Blend from the existing environment light once the asynchronous probe
    // is available. Do not flash a different exposure on the first frame.
    probe.intensity = Math.min(0.36, probe.intensity + Math.min(dt, 0.04) * 1.45);
    scene.environmentIntensity = 0.92 - (0.14 * probe.intensity) / 0.36;
  });
  return probe ? <primitive object={probe} /> : null;
}
function RoomGeometry({
  plan,
  name,
  doors,
  finish,
  venue,
}: {
  plan: Home['plan'];
  name: string;
  doors: Portal[];
  finish?: RoomFinish;
  venue?: Home['venue'];
}) {
  const realistic = !!finish;
  const recess = useMemo(
    () => (realistic ? kitchenWall(plan, name, doors) : undefined),
    [realistic, plan, name, doors],
  );
  return (
    <>
      <Architecture plan={plan} finish={finish} recess={recess} openings={doors} />
      {plan.objects.map((item) => (
        <group key={item.id} position={[item.x, 0, item.z]} rotation-y={item.yaw}>
          {venue ? (
            <Fixture item={item} />
          ) : (
            <Furniture item={item} realistic={realistic} objects={plan.objects} cabinet={recess} />
          )}
          {item.uv && <PanelPhoto item={item} photo={plan.photo} />}
        </group>
      ))}
      <pointLight
        position={[0, plan.height - 0.44, 0]}
        intensity={realistic ? 5 : 7}
        color={finish?.light ?? '#ffe4c3'}
      />
    </>
  );
}

function Interior({ home, j }: { home: Home; j: Journey }) {
  const modern = isCity(j.campus) && !!j.campus.v007;
  const realistic = modern && !home.venue;
  const windows = useContext(WindowContext);
  useFrame(() => {
    j.windowVisible = false;
  });
  useEffect(
    () => () => {
      j.windowVisible = false;
      windows?.block?.dispose();
      if (windows) windows.block = undefined;
    },
    [windows, j, home.id],
  );
  const name = home.layout?.rooms[j.roomIndex]?.name ?? '';
  const finish = useMemo(
    () => (realistic ? roomFinish(home.plan, name, home.id) : undefined),
    [realistic, home.plan, name, home.id],
  );
  // Compute the same trims and materials on both sides of the threshold
  // before switching which room owns the player.
  const adjacent = useMemo(
    () => (realistic ? home.layout?.rooms.map((r) => roomFinish(r.plan, r.name, home.id)) : undefined),
    [realistic, home.layout, home.id],
  );
  return (
    <>
      <RoomGeometry plan={home.plan} name={name} doors={j.portals} finish={finish} venue={home.venue} />
      {modern && <Inside j={j} />}
      {modern &&
        j.portals.map((p) =>
          p.to === EXIT && j.manualVisit ? null : (
            <RoomDoor key={j.roomIndex + '-' + p.to} portal={p} j={j} finish={finish}>
              {p.next && (
                <>
                  <RoomGeometry
                    plan={p.next.plan}
                    name={p.name}
                    doors={p.next.doors}
                    finish={adjacent?.[p.to]}
                  />
                  {p.next.plan.windows.length > 0 && <Windows j={j} index={p.to} />}
                  {p.next.doors
                    .filter((d) => d !== p.next!.entry)
                    .map((d) => (
                      <RoomDoor key={d.to} portal={d} finish={adjacent?.[p.to]} />
                    ))}
                </>
              )}
            </RoomDoor>
          ),
        )}
      {realistic && home.plan.panorama && (
        <RoomLight photo={home.plan.photo} engine={isCity(j.campus) ? j.campus.runtime : undefined} />
      )}
      <hemisphereLight intensity={realistic ? 0.96 : 0.85} color="#f7f6ff" groundColor="#dbbba4" />
    </>
  );
}
const proj = new T.Vector3();
function Rig({ j, homes, room, controls, pin, report, paused }: Props) {
  const windows = useContext(WindowContext);
  const cam = useThree((s) => s.camera) as T.PerspectiveCamera;
  const walker = useRef<T.Group>(null);
  const onFoot = useMemo(() => new WalkingCamera(), [j]);
  const walkerOpacity = useRef(1);
  const modern = isCity(j.campus) && !!j.campus.v007;
  const playerGround = isCity(j.campus)
    ? (j.campus.decks?.playerGround ?? j.campus.ground)
    : j.campus?.ground;
  const follow = useMemo(
    () =>
      new WalkCamera(j.campus?.obstructed, isCity(j.campus) ? j.traffic.cars : undefined, j.traffic.separate),
    [j],
  );
  const chase = useMemo(
    () =>
      new ChaseCamera(
        j.campus?.obstructed,
        isCity(j.campus) ? j.traffic.cars : undefined,
        j.traffic.separate,
      ),
    [j],
  );
  const reducedMotion = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);
  const gl = useThree((s) => s.gl);
  const entries = useMemo(() => entriesFor(homes, j.resolve), [homes, j]);
  const drivePose = useMemo(() => (isCity(j.campus) && j.campus.v008 ? new DrivePose() : null), [j]);
  const clock = useRef({
    acc: 0,
    last: -1,
    shadow: -1,
    stride: 0,
    eye: 0.14,
    rise: NaN,
    view: '',
    orbit: 0,
    pace: 0,
    clearance: 0,
  });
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
  const motion = useMemo(
    () => ({
      steering: 0,
      speed: 0,
      braking: false,
      active: false,
      immersed: false,
      impact: j.impact,
      paused: false,
      handbrake: false,
      suspension: modern ? new Suspension(!!drivePose) : undefined,
    }),
    [modern, drivePose],
  );
  const coarse = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const shadowOptions = useMemo(
    () => ({
      Low: shadows('Low', coarse, gl.capabilities.maxTextureSize),
      Medium: shadows('Medium', coarse, gl.capabilities.maxTextureSize),
      High: shadows('High', coarse, gl.capabilities.maxTextureSize),
    }),
    [coarse, gl],
  );
  const sun = useMemo(
    () => (isCity(j.campus) ? bostonSun(coarse, gl.capabilities.maxTextureSize) : null),
    [j, gl, coarse],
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
        if (j.manualVisit) return pickLift(j.manualVisit, ray.ray);
        if (modern) stand(j);
        // Test the visible surface first. Both the panel and the opening
        // belong to the door, and furniture in front still blocks a tap.
        if (modern && j.mode === 'room' && interior.current && j.portals.length) {
          const hit = ray.intersectObject(interior.current, true)[0];
          for (let obj: T.Object3D | null = hit?.object; obj; obj = obj.parent) {
            const door = obj.userData.roomDoor;
            if (door) {
              j.useDoor(door);
              return;
            }
          }
        }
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
        if (j.mode === 'walk' && playerGround) {
          const picked = groundPick(playerGround, ray.ray.origin, ray.ray.direction);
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
  }, [j, controls, cam, gl, playerGround, modern]);
  useFrame(({ size, clock: t }, dt) => {
    const k = clock.current;
    if (modern && sun) {
      // Changing the atlas dimensions on the existing light keeps the camera
      // and the world intact. Refresh the map even while the menu is open.
      const { size: atlasSize, range, room: roomSize } = shadowOptions[preferences.quality];
      if (light.current) {
        const apartment = (j.mode === 'room' || !!j.manualVisit?.ride.unit) && !room.venue;
        const fine = preferences.quality === 'High' && j.mode === 'room';
        const { night, dusk, cloud } = atmosphere;
        const opening = apartment && room.plan.windows[0];
        const day = (1 - 0.64 * cloud.value) * (1 - 0.93 * night.value);
        light.current.intensity = apartment ? (opening ? 3.9 * day : 1.65) : fine ? 4.05 * day : 4.4;
        light.current.color.set(fine && dusk.value > 0.5 ? 0xffb074 : apartment ? 0xfff4e8 : 0xffdbac);
        if (opening && windows?.block) {
          // Project the outdoor sun into the active room's compass frame.
          const north = room.layout?.rooms[j.roomIndex]?.north ?? 0;
          const angle = windows.block.site.angle - (north * Math.PI) / 180;
          const c = Math.cos(angle),
            s = Math.sin(angle);
          const { x, y, z } = sun.position;
          light.current.position.set(c * x - s * z, y, s * x + c * z);
        } else if (opening) {
          const yaw = opening.yaw + 0.38;
          light.current.position.set(-48 * Math.sin(yaw), 27, -48 * Math.cos(yaw));
        } else light.current.position.set(15, 69, -48);
      }
      const indoor = light.current?.shadow;
      if (
        sun.shadow.mapSize.x !== atlasSize ||
        sun.shadow.camera.far !== range ||
        (indoor && indoor.mapSize.x !== roomSize)
      ) {
        sun.shadow.mapSize.set(atlasSize, atlasSize);
        sun.shadow.camera.far = range;
        indoor?.mapSize.set(roomSize, roomSize);
        k.shadow = -1;
      }
    }
    // A 4x route must not spend leftover simulation time on an unloaded
    // entrance or advance the camera while React is mounting a new scene.
    let simulated = 0;
    if (!paused.current && j.visit === visit) {
      k.acc += Math.min(dt, 0.12) * (j.auto ? j.rate : 1);
      while (k.acc >= step) {
        k.acc -= step;
        const guided = j.auto;
        if (modern) updateBench(j);
        const roomIndex = j.roomIndex;
        drivePose?.beforeTick(j);
        j.advance();
        simulated += step;
        if (roomIndex !== j.roomIndex) {
          report();
          gl.shadowMap.needsUpdate = true;
        }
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
    const pose = drivePose?.sample(j, k.acc / step, paused.current || layer !== j.mode || dt > 0.12);
    const [x, z] = pose?.position ?? j.pos,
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
      (j.mode === 'room' &&
        (room.id !== j.home.id || room.plan.id !== j.home.plan.id || !interior.current?.children.length)) ||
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
    const road = j.driving ? j.suspensionRoad : undefined;
    const gap = road?.lift(paused.current ? 1 : k.acc / step) ?? 0;
    if (player.current) {
      player.current.visible = j.driving || !!j.parked;
      const p = j.driving ? (pose?.position ?? j.pos) : j.parked?.p;
      if (p) {
        const yaw = j.driving ? (pose?.yaw ?? j.yaw) : j.parked!.yaw;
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
        let height = 0.009 + (fl + fr + rl + rr) / 4;
        let grade = Math.atan((fl + fr - rl - rr) / 5.52);
        let bank = Math.atan((fr + rr - fl - rl) / 3.24);
        if (road && gap > 0) {
          // Align to the takeoff plane as the tires run out of droop.
          const weight = T.MathUtils.smoothstep(gap, 0, 0.11);
          height += gap;
          grade += (Math.atan(road.grade) - grade) * weight;
          bank += (Math.atan(road.bank) - bank) * weight;
        }
        if (j.immersion) ({ height, grade, bank } = floatingBody(j.immersion, height, grade, bank));
        player.current.position.set(p[0], height, p[1]);
        player.current.rotation.set(grade, -yaw, bank, 'YXZ');
        motion.suspension?.update(
          garage().vehicle,
          { height, grade, bank, twist: (fl + rr - fr - rl) / 4 },
          j.driving ? j : null,
          simulated,
        );
        motion.handbrake = modern && j.driving && j.handbrake;
        motion.active = j.driving;
        motion.immersed = !!j.immersion;
        motion.impact = j.impact;
        motion.paused = paused.current;
        motion.speed = j.driving ? j.speed : 0;
        motion.steering = j.steer;
        motion.braking =
          j.driving &&
          (motion.handbrake ||
            j.yielding ||
            j.input.keys.has('Space') ||
            (j.speed > 0 &&
              (j.input.keys.has('KeyS') || j.input.keys.has('ArrowDown') || j.input.stick[1] > 0.1)) ||
            (j.speed < 0 &&
              (j.input.keys.has('KeyW') || j.input.keys.has('ArrowUp') || j.input.stick[1] < -0.1)));
      } else motion.suspension?.reset();
    }
    // Extra depth precision for the distant windows and road markings.
    cam.near = sun && city ? (j.driving ? 0.22 : 0.105) : 0.045;
    const third = j.mode === 'walk' && j.thirdPerson;
    if (walker.current) walker.current.visible = false;
    walkerOpacity.current = 1;
    const seat = modern && j.mode === 'walk' ? currentSeat(j) : null;
    if (modern && (seat || (j.mode !== 'walk' && j.mode !== 'room'))) onFoot.reset();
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
      k.pace = k.clearance = 0;
    }
    if (j.driving) {
      const elapsed = paused.current ? 0 : Math.min(dt, 0.12) * (j.auto ? j.rate : 1);
      const view = j.immersion ? 'Water' : modern ? garage().view : 'Chase';
      if (k.view !== view) {
        k.view = view;
        k.rise = NaN;
        k.orbit = k.clearance = 0;
        chase.reset();
      }
      if ((view === 'Cockpit' || view === 'Hood') && player.current) {
        const hood = view === 'Hood';
        const body = player.current;
        const eyeHeight = vehicles[garage().vehicle].eye;
        // The driver's head absorbs most chassis motion. A hood-mounted
        // lens stays closer to the sheet metal as the nose pitches.
        const ride = motion.suspension!;
        const coupling = reducedMotion.matches ? 0 : hood ? 0.8 : 0.27;
        cam.position
          .set(
            hood ? 0 : -0.302,
            (hood ? 1.078 : eyeHeight) + coupling * (ride.height + (hood ? 1.14 * ride.pitch : 0)),
            hood ? -1.14 : 0.071,
          )
          .applyQuaternion(body.quaternion)
          .add(body.position);
        cam.fov = portrait ? 86 : hood ? 67 : 73;
        cam.rotation.set(
          body.rotation.x + coupling * ride.pitch + j.pitch - (hood ? 0.063 : 0.033),
          -(pose?.yaw ?? j.yaw),
          body.rotation.z + coupling * ride.roll,
          'YXZ',
        );
      } else {
        const cinema = view === 'Cinematic',
          close = view === 'Close chase';
        if (cinema && !reducedMotion.matches) k.orbit += elapsed;
        const angle = cinema ? 0.56 + 0.68 * Math.sin(k.orbit * 0.26) : 0;
        const reach = cinema ? (portrait ? 10.8 : 9.55) : close ? (portrait ? 5.95 : 5.22) : undefined;
        // ChaseCamera damps the heading around the shortest arc, so the
        // view follows the line of travel and settles as the tires grip.
        const drift = modern && !cinema && !reducedMotion.matches ? 0.72 * j.driftAngle : 0;
        const eye = chase.follow(
          x,
          z,
          (pose?.yaw ?? j.yaw) + angle + drift,
          portrait,
          elapsed,
          reach,
          cinema,
        );
        if (sun) cam.fov += (portrait ? 5 : 12) * (1 - T.MathUtils.smoothstep(eye.back, 3.3, 6.8));
        const height = j.immersion?.waterY ?? j.ground(x, z) + gap;
        if (road && !reducedMotion.matches && !j.immersion && !cinema) {
          k.pace = T.MathUtils.damp(k.pace, T.MathUtils.smoothstep(j.roadSpeed, 7, 30), 3.8, elapsed);
          cam.fov += k.pace * 5;
        }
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
        if (road && !j.immersion && !reducedMotion.matches && !cinema) {
          const ride = motion.suspension!;
          cam.rotation.z += ride.roll * 0.13;
          cam.position.y += 0.42 * ride.height;
        }
        if (j.immersion) {
          // Keep the horizon level and the camera above the waves, even if
          // the selected view is mounted inside the sinking vehicle.
          const rise = reducedMotion.matches ? 0 : T.MathUtils.smoothstep(j.immersion.time, 0, 1.9);
          const blend = T.MathUtils.smoothstep(j.immersion.time, 0, 0.48);
          cam.position.y = Math.max(cam.position.y, height + 2.9, j.ground(eye.x, eye.z) + 1.1) + rise * 1.6;
          const tilt = -Math.atan2(cam.position.y - height - 0.48, Math.max(1.4, eye.back));
          cam.rotation.x += (tilt - cam.rotation.x) * blend;
        }
        if (close) {
          cam.fov += portrait ? 1 : 7;
          cam.position.y -= 0.63 * T.MathUtils.smoothstep(eye.back, 3.2, 5);
          cam.rotation.x += 0.098;
        }
        if (cinema) {
          const rise = 1.24 + 0.65 * Math.cos(k.orbit * 0.34) + Math.max(0, 5.5 - eye.back) * 0.54;
          cam.position.y = height + k.rise + rise;
          cam.rotation.x = j.pitch - Math.atan2(rise + k.rise - 0.93, Math.max(1.4, eye.back));
          cam.fov = portrait ? 62 : 40 + 18 * (1 - T.MathUtils.smoothstep(eye.back, 3.3, 6.8));
        }
        if (road && playerGround) {
          const focus = height + 0.86;
          const floor = cameraFloor(playerGround, x, focus, z, eye.x, eye.z);
          // Pull clear immediately, then ease back down over the bank.
          k.clearance = Math.max(floor - cam.position.y, k.clearance * Math.exp(-7 * elapsed));
          const rise = cam.position.y - focus;
          const reach = Math.max(1.4, eye.back);
          cam.position.y += k.clearance;
          cam.rotation.x += Math.atan2(rise, reach) - Math.atan2(rise + k.clearance, reach);
        }
      }
      if (player.current && j.impact)
        recoil(j.impact, j.yaw, modern ? null : player.current, cam, reducedMotion.matches);
    } else if (modern && !seat && (j.mode === 'walk' || (j.mode === 'room' && j.nav))) {
      const eye = onFoot.update(j, portrait, paused.current ? 0 : dt, reducedMotion.matches);
      walkerOpacity.current = eye.opacity;
      if (walker.current) walker.current.visible = eye.opacity > 0;
      cam.position.set(eye.x, eye.y, eye.z);
      cam.rotation.set(eye.pitch, -eye.yaw, 0, 'YXZ');
      cam.fov = eye.fov;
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
      if (seat) {
        if (third) {
          follow.reset();
          const azimuth = j.yaw + 1.086;
          let distance = portrait ? 3.66 : 3.08;
          const dx = -Math.sin(azimuth),
            dz = Math.cos(azimuth);
          // The seat is intentionally inside the bench collision volume.
          // Begin the visibility sweep outside its own backrest.
          for (let d = 1.12; d < distance; d += 0.125) {
            if (j.campus?.obstructed(x + dx * d, z + dz * d, 0.22)) {
              distance = d - 0.12;
              break;
            }
          }
          if (walker.current) walker.current.visible = true;
          const cx = x + distance * dx,
            cz = z + distance * dz;
          cam.position.set(cx, Math.max(j.ground(cx, cz) + 0.54, surface + 1.46 - j.pitch * distance), cz);
          cam.rotation.set(Math.atan2(surface + 0.746 - cam.position.y, distance), -azimuth, 0, 'YXZ');
        } else {
          cam.position.set(x, surface + 1.126, z);
          cam.rotation.set(j.pitch, -j.yaw, 0, 'YXZ');
        }
      } else if (third) {
        const eye = follow.follow(x, z, j.yaw, j.pitch, portrait, dt);
        if (walker.current) walker.current.visible = eye.show;
        cam.position.set(
          eye.x,
          Math.max(k.eye + eye.height, (playerGround?.(eye.x, eye.z) ?? -Infinity) + 0.65),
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
      <Daylight paused={paused} sun={sun} j={j} holdFrame={holdFrame} />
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
          <Walker j={j} opacity={walkerOpacity} />
        </group>
        <group ref={player}>
          <PlayerCar
            motion={motion}
            boston={!!sun}
            modern={modern}
            v008={isCity(j.campus) && j.campus.v008}
            ground={playerGround}
          />
        </group>
        {modern && (
          <>
            <Cockpit j={j} paused={paused} />
            <Tires j={j} motion={motion} />
          </>
        )}
        {drivePose && <Splash j={j} />}
        <Impact j={j} />
      </group>
      {visit && <VisitView j={j} visit={visit} street={outside} room={interior} />}
      <group ref={interior} visible={false}>
        <Suspense fallback={null}>
          {(visit || layer === 'room') && (
            <>
              {sun && (!modern || room.venue) && fill}
              {sun && localLight}
              <Interior home={room} j={j} />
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
  const resources = useMemo<WindowResources>(() => ({}), [props.j]);
  return (
    <Canvas
      flat
      shadows={{ type: T.PCFShadowMap }}
      camera={{ near: 0.045, far: props.j.campus ? 2000 : 260, position: [start[0], 1.75, start[1]] }}
      dpr={[1, 1.5]}
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance' }}
    >
      <Suspense fallback={null}>
        <WindowContext.Provider value={resources}>
          <Rig {...props} />
        </WindowContext.Provider>
      </Suspense>
    </Canvas>
  );
}
export default memo(World);
