import { useFrame, useLoader } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';
import type { RoomFinish } from '../../lib/v007/interiors';
import { EXIT, sill, type Passage } from '../../lib/v007/suite';

function Trim({
  at,
  size,
  color,
  metal = false,
}: {
  at: [number, number, number];
  size: [number, number, number];
  color: string;
  metal?: boolean;
}) {
  return (
    <mesh position={at} receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} metalness={metal ? 0.68 : 0} roughness={metal ? 0.31 : 0.53} />
    </mesh>
  );
}

function Plaque({ name }: { name: string }) {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 144;
    const c = canvas.getContext('2d')!;
    const wash = c.createLinearGradient(0, 0, 0, 144);
    wash.addColorStop(0, '#4b4943');
    wash.addColorStop(1, '#282926');
    c.fillStyle = wash;
    c.fillRect(0, 0, 768, 144);
    c.lineWidth = 4;
    c.strokeStyle = '#b49c71';
    c.strokeRect(6, 6, 756, 132);
    c.textAlign = 'center';
    c.fillStyle = '#fff8eb';
    c.font = '500 72px sans-serif';
    c.fillText(name, 384, 96, 714);
    const t = new T.CanvasTexture(canvas);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [name]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh position={[0, 2.218, 0.067]}>
      <planeGeometry args={[0.67, 0.126]} />
      <meshBasicMaterial map={map} />
    </mesh>
  );
}

export function RoomDoor({
  portal: p,
  j,
  children,
  finish,
}: {
  finish?: RoomFinish;
  portal: Passage;
  j?: Journey;
  children?: ReactNode;
}) {
  const [active, setActive] = useState(() => !!p.next && j?.openDoor === p);
  const adjoining = useRef<T.Group>(null);
  const source = useLoader(T.TextureLoader, '/v007/interior/laminate_floor_02_diff_1k.jpg');
  const grain = useMemo(() => {
    const m = source.clone();
    m.wrapS = m.wrapT = T.RepeatWrapping;
    m.colorSpace = T.SRGBColorSpace;
    m.rotation = Math.PI / 2;
    m.repeat.set(1.18, 0.56);
    m.anisotropy = 8;
    m.needsUpdate = true;
    return m;
  }, [source]);
  useEffect(() => () => grain.dispose(), [grain]);
  const panel = useRef<T.Mesh>(null);
  const handle = useRef<T.Group>(null);
  const exit = p.to === EXIT;
  const entry = p.next?.entry;
  const trim = finish?.trim ?? '#e2dbcc';
  const metal = finish?.metal ?? '#c6ad83';
  const painted = finish?.paintedDoor;
  useFrame((_, dt) => {
    if (!panel.current || !handle.current || !j?.nav || !entry) return;
    const leaf = panel.current;
    const selected = j.openDoor;
    const opening = selected === p;
    if (opening && !active) setActive(true);
    // Never reveal an empty aperture while the neighbour's assets load.
    const open = opening && !!adjoining.current;
    const near = Math.hypot(j.nav.pose.x - p.x, j.nav.pose.z - p.z) < 0.46;
    // Reveal a pocket door from right to left. Move the texture and pull
    // with the sliding edge so the panel cannot swing through the camera.
    const width =
      open && near ? 0 : !open && selected ? 1 : T.MathUtils.damp(leaf.scale.x, open ? 0 : 1, 13, dt);
    if (!opening && active && width > 0.998) setActive(false);
    leaf.scale.x = width;
    leaf.position.x = (width - 1) * 0.51;
    leaf.visible = width > 0.002;
    grain.repeat.y = 0.56 * width;
    grain.offset.y = 0.56 * width;
    handle.current.position.x = 1.02 * width - 0.59;
    handle.current.visible = width > 0.13;
  });
  return (
    <group
      name={'Door to ' + p.name}
      position={[p.x, 0, p.z]}
      rotation-y={-p.yaw}
      userData={j ? { roomDoor: p } : {}}
    >
      {active && entry && (
        <Suspense fallback={null}>
          <group ref={adjoining} position-z={-sill} rotation-y={entry.yaw + Math.PI}>
            <group position={[-entry.x, 0, -entry.z]}>{children}</group>
          </group>
        </Suspense>
      )}
      {/* The reveal and the threshold join both floor meshes. */}
      <Trim at={[0, 2.14, -sill / 2]} size={[1.05, 0.04, sill]} color="#dbd3c5" />
      {[-1, 1].map((side) => (
        <Trim key={side} at={[side * 0.535, 1.06, -sill / 2]} size={[0.05, 2.12, sill]} color="#b09f8e" />
      ))}
      <mesh ref={panel} position={[0, 1.06, 0.016]} receiveShadow>
        <planeGeometry args={[1.024, 2.124]} />
        <meshStandardMaterial
          map={painted ? undefined : grain}
          color={finish?.door ?? (exit ? '#805c46' : '#b79676')}
          roughness={0.42}
          bumpMap={grain}
          bumpScale={painted ? 0.0003 : 0.0012}
        />
      </mesh>
      <group ref={handle} position={[0.43, 1.025, 0.021]}>
        <Trim at={[0, 0, 0]} size={[0.056, 0.218, 0.011]} color={metal} metal />
        <Trim at={[0, 0, 0.006]} size={[0.037, 0.189, 0.005]} color="#211c17" />
        <Trim at={[0.012, 0, 0.011]} size={[0.007, 0.183, 0.009]} color={metal} metal />
      </group>
      {[-1, 1].map((side) => (
        <group key={side}>
          <Trim at={[side * 0.554, 1.068, 0.006]} size={[0.086, 2.136, 0.092]} color={trim} />
          <Trim at={[side * 0.515, 1.06, 0.031]} size={[0.014, 2.12, 0.052]} color="#695342" />
          <Trim at={[side * 0.587, 1.08, 0.055]} size={[0.014, 2.16, 0.012]} color={trim} />
        </group>
      ))}
      <Trim at={[0, 2.179, 0.006]} size={[1.194, 0.114, 0.092]} color={trim} />
      <Trim at={[0, 2.238, 0.041]} size={[1.218, 0.023, 0.04]} color={trim} />
      <Trim at={[0, 0.006, -sill / 2]} size={[1.024, 0.012, sill + 0.1]} color={metal} metal />
      <Plaque name={p.name} />
    </group>
  );
}
