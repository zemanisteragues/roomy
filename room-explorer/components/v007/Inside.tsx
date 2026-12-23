import { useRef, useMemo, useEffect, useContext } from 'react';
import { WindowContext } from './windowResources';
import { windowActivity } from './windowActivity';
import { streetMaps } from '../v006/ground/paint';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { preferences } from '../../lib/v007/preferences';
import { windowBlock, windowScene, windowGlass, windowCrop } from './windowScene';
import type { RoomObject, Opening, Plan } from '../../lib/v001/types';
import type { Journey } from '../../lib/v005/journey';
import { isCity } from '../../lib/v006/isCity';
import { atmosphere } from '../../lib/v006/atmosphere';

function Box({
  x = 0,
  y,
  z = 0,
  w,
  d,
  h,
  c,
}: {
  x?: number;
  y: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  c: string;
}) {
  return (
    <mesh castShadow receiveShadow position={[x, y, z]}>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial color={c} />
    </mesh>
  );
}
function Sign({ label, y, z, w }: { label: string; y: number; z: number; w: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 160;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#153538';
    c.fillRect(0, 0, 768, 160);
    c.strokeStyle = '#edc287';
    c.lineWidth = 4;
    c.strokeRect(10, 10, 748, 140);
    c.font = '600 62px sans-serif';
    c.textAlign = 'center';
    c.fillStyle = '#fff2d8';
    c.fillText(label, 384, 101, 700);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    return map;
  }, [label]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[0, y, z]}>
      <planeGeometry args={[w, (w * 160) / 768]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  );
}
type Outlook = { view: T.IUniform<T.Texture | null>; live: T.IUniform<boolean>; eye: T.Vector3 };
function WindowView({ plan, o, outlook }: { plan: Plan; o: Opening; outlook: Outlook }) {
  const photo = useLoader(T.TextureLoader, plan.photo);
  const glass = useMemo(() => windowGlass(photo, plan, o, outlook), [photo, plan, o, outlook]);
  useEffect(() => () => glass.dispose(), [glass]);
  return (
    <mesh
      material={glass}
      position={[o.x + 0.008 * Math.sin(o.yaw), o.bottom + o.height / 2, o.z + 0.008 * Math.cos(o.yaw)]}
      rotation-y={o.yaw}
    >
      <planeGeometry args={[o.width, o.height]} />
    </mesh>
  );
}

export function Windows({ j, index }: { j: Journey; index: number }) {
  const plan = j.home.layout?.rooms[index]?.plan ?? j.home.plan;
  const resources = useContext(WindowContext);
  const images = useLoader(T.TextureLoader, streetMaps);
  const crop = useMemo(() => windowCrop(plan.windows), [plan]);
  const localEye = useMemo(() => new T.PerspectiveCamera(), []);
  const inverse = useMemo(() => new T.Matrix4(), []);
  const hdr = useLoader(HDRLoader, '/v003/sky.hdr');
  const outlook = useMemo<Outlook>(
    () => ({ view: { value: null }, live: { value: false }, eye: localEye.position }),
    [localEye],
  );
  const capture = useRef<ReturnType<typeof windowScene> | null>(null);
  const lights = useRef<T.Group>(null);
  useEffect(
    () => () => {
      capture.current?.dispose();
      capture.current = null;
    },
    [],
  );
  useFrame(({ gl, camera, scene }) => {
    const city = j.campus;
    outlook.live.value = false;
    if (lights.current) lights.current.visible = false;
    const visit = j.manualVisit;
    const atUnit = visit && visit.ride.unit > 0 && visit.roomDepth > -4;
    if (!resources || (j.mode !== 'room' && !atUnit) || !isCity(city)) {
      if (capture.current) {
        capture.current.dispose();
        capture.current = null;
        outlook.view.value = null;
      }
      return;
    }
    if (!lights.current) return;
    // The neighbouring room is rotated into this one at its sill. Express
    // the camera in that local frame so panes keep their view on crossing.
    lights.current.updateWorldMatrix(true, false);
    inverse.copy(lights.current.matrixWorld).invert();
    localEye.copy(camera as T.PerspectiveCamera, false);
    if (visit) {
      const pose = j.landingPose(visit);
      localEye.position.set(pose.x, 1.5, pose.z);
      localEye.rotation.set(pose.pitch, -pose.yaw, 0, 'YXZ');
    } else localEye.applyMatrix4(inverse);
    localEye.updateMatrixWorld();
    if (preferences.quality === 'High') {
      lights.current.visible = true;
      for (const lamp of lights.current.children) {
        if (lamp instanceof T.PointLight)
          lamp.intensity = (3.3 - 0.8 * atmosphere.cloud.value) * (1 - 0.94 * atmosphere.night.value);
      }
    }
    const region = crop(localEye);
    if (!region) return;
    j.windowVisible = true;
    if (resources.block?.quality !== preferences.quality || resources.block.paint !== resources.paint) {
      resources.block?.dispose();
      resources.block = windowBlock(j, city, hdr, { images, resources, activity: windowActivity });
    }
    if (capture.current?.block !== resources.block) {
      capture.current?.dispose();
      capture.current = windowScene(j, city, hdr, index, resources.block);
    }
    const exterior = capture.current;
    exterior.render(gl, scene, localEye, region);
    outlook.view.value = exterior.texture;
    outlook.live.value = true;
  }, 0.4); // Before the upstairs hall renders the apartment through its door.
  return (
    <>
      {plan.windows.map((o, i) => (
        <WindowView key={i} plan={plan} o={o} outlook={outlook} />
      ))}
      <group ref={lights} visible={false}>
        {plan.windows.slice(0, 2).map((o, i) => (
          <pointLight
            key={i}
            position={[
              o.x + 0.38 * Math.sin(o.yaw),
              o.bottom + o.height * 0.58,
              o.z + 0.38 * Math.cos(o.yaw),
            ]}
            color="#d5eaff"
            distance={5.4}
            decay={1.55}
          />
        ))}
      </group>
    </>
  );
}

export function Inside({ j }: { j: Journey }) {
  return (
    <>
      {j.home.plan.windows.length > 0 && (
        <Windows key={j.home.id + '-' + j.roomIndex} j={j} index={j.roomIndex} />
      )}
      {j.home.venue && <Sign label={j.home.title} w={3.4} y={1.96} z={-3.87} />}
    </>
  );
}
export function Fixture({ item: o }: { item: RoomObject }) {
  if (o.label === 'car')
    return (
      <>
        <Box w={1.96} d={4.34} h={0.68} y={0.62} c={o.x > 0 ? '#9d3034' : '#345477'} />
        <Box w={1.72} d={2.5} h={0.63} y={1.23} c="#1b2932" />
        {[-1, 1].flatMap((i) =>
          [-1, 1].map((k) => (
            <mesh key={i + '-' + k} position={[i * 0.94, 0.36, k * 1.28]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.36, 0.36, 0.22, 20]} />
              <meshStandardMaterial color="#25262b" />
            </mesh>
          )),
        )}
      </>
    );
  if (o.label === 'table')
    return (
      <>
        <Box w={1.42} d={1.06} h={0.08} y={0.75} c="#aa6d43" />
        <Box w={0.26} d={0.26} h={0.7} y={0.35} c="#253532" />
        <mesh position={[0, 0.89, 0]}>
          <cylinderGeometry args={[0.087, 0.064, 0.2, 18]} />
          <meshStandardMaterial color="#f6ede0" />
        </mesh>
        {[-1, 1].map((i) => (
          <Box key={i} x={i * 0.56} y={0.22} w={0.42} d={0.54} h={0.44} c="#435f56" />
        ))}
      </>
    );
  return (
    <>
      <Box w={o.width} d={o.depth * 0.85} y={o.height * 0.5} h={o.height} c="#685345" />
      <Box w={o.width + 0.05} d={o.depth} y={o.height} h={0.08} c="#e5d9ba" />
      {o.label === 'counter' ? (
        <>
          <Box x={1.5} y={1.35} w={0.62} h={0.45} d={0.35} c="#383f44" />
          {Array.from({ length: 14 }, (_, i) => (
            <mesh key={i} position={[-2 + i * 0.1, 1.24, 0]}>
              <cylinderGeometry args={[0.046, 0.04, 0.16]} />
              <meshStandardMaterial color="#f0e5d0" />
            </mesh>
          ))}
        </>
      ) : (
        [0, 1, 2].flatMap((row) =>
          Array.from({ length: 7 }, (_, i) => (
            <Box
              key={i + '-' + row}
              w={0.16}
              d={0.18}
              h={0.34}
              x={-0.63 + i * 0.21}
              z={0.53}
              y={0.28 + 0.47 * row}
              c={['#f7bb58', '#bb4641', '#2c9989', '#f2eac3'][(i + row) % 4]}
            />
          )),
        )
      )}
    </>
  );
}
