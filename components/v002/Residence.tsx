import { useMemo, useEffect, memo } from 'react';
import * as T from 'three';
import type { Plan } from '../../lib/v001/types';
import { surface } from '../v001/surfaces';
import Furniture from '../v001/Furniture';
import { highFloor, roomX } from '../../lib/v002/site';

type Vec = [number, number, number];
const frame = '#382f29',
  brass = '#bf9056',
  white = '#e9e0d0',
  trim = '#875336';
function Block({ p, s, c = white }: { p: Vec; s: Vec; c?: string }) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color={c} roughness={0.68} />
    </mesh>
  );
}
function print() {
  const el = document.createElement('canvas');
  el.width = 640;
  el.height = 840;
  const c = el.getContext('2d')!;
  c.fillStyle = '#fdf4de';
  c.fillRect(0, 0, 640, 840);
  c.fillStyle = '#d57642';
  c.beginPath();
  c.arc(352, 293, 178, 0, Math.PI * 2);
  c.fill();
  for (const [y, color] of [
    [349, '#999f94'],
    [421, '#346878'],
    [482, '#233440'],
  ] as const) {
    c.fillStyle = color;
    for (let i = 0; i < 13; i++) {
      const v = y + Math.sin(i * y) * 55;
      c.fillRect(i * 43 + 42, v, 45, 636 - v);
    }
  }
  c.fillStyle = '#233440';
  c.fillRect(140, 232, 71, 375);
  c.fillRect(174, 143, 5, 150);
  c.font = 'bold 73px Georgia';
  c.fillText('BOSTON', 42, 732);
  c.font = '21px Georgia';
  c.fillText('M A S S A C H U S E T T S', 45, 786);
  const map = new T.CanvasTexture(el);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
// Same photo-derived furniture and transforms as the Daylight Suite scene.
// The street-facing wall now has a real opening looking down onto Exeter.
function Residence({ room }: { room: Plan }) {
  const [floor, ceiling, rug, poster] = useMemo(
    () => [
      surface('boards', 7.58, 6.05, '#b58b68'),
      surface('plaster', 7.58, 6.05, '#fff2e2'),
      surface('rug', 3.55, 2.47, room.rug || '#5c6e71'),
      print(),
    ],
    [room],
  );
  useEffect(
    () => () => {
      for (const map of [floor, ceiling, rug, poster]) map.dispose();
    },
    [floor, ceiling, rug, poster],
  );
  const table = room.objects.find((item) => item.label === 'table')!;
  return (
    <group position={[roomX, highFloor + 0.14, 24]} rotation-y={Math.PI / 2}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -0.425]} receiveShadow>
        <planeGeometry args={[7.58, 6.05]} />
        <meshStandardMaterial map={floor} roughness={0.56} bumpMap={floor} bumpScale={0.003} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[table.x, 0.006, table.z]} receiveShadow>
        <planeGeometry args={[3.55, 2.47]} />
        <meshStandardMaterial map={rug} roughness={1} bumpMap={rug} bumpScale={0.002} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} position={[0, 3.06, -0.425]}>
        <planeGeometry args={[7.58, 6.05]} />
        <meshStandardMaterial map={ceiling} />
      </mesh>
      <Block p={[0, 2.855, -3.49]} s={[7.6, 0.41, 0.2]} />
      <Block p={[0, 0.235, -3.49]} s={[7.6, 0.47, 0.2]} />
      {/* Keep the plaster flush with the side walls, in front of the hall's wood panel. */}
      <Block p={[0, 2.76, 2.58]} s={[1.6, 0.6, 0.04]} />
      {[-1, 1].map((sign) => (
        <group key={sign}>
          <Block p={[3.84 * sign, 1.53, -0.425]} s={[0.1, 3.06, 6.05]} c={sign < 0 ? '#bcc8c8' : '#e6ded1'} />
          <Block p={[3.77 * sign, 0.052, -0.425]} s={[0.045, 0.104, 6.05]} c={trim} />
          <Block p={[3.76 * sign, 2.99, -0.425]} s={[0.08, 0.14, 6.05]} c="#c5b191" />
          <Block p={[sign * 3.52, 1.54, -3.49]} s={[0.55, 3.08, 0.2]} />
          <Block p={[sign * 2.295, 1.53, 2.58]} s={[2.99, 3.06, 0.04]} />
          <Block p={[sign * 2.295, 0.052, 2.54]} s={[2.99, 0.104, 0.046]} c={trim} />
          <Block p={[sign * 0.816, 1.25, 2.53]} s={[0.072, 2.5, 0.067]} c={frame} />
          {Array.from({ length: 9 }, (_, i) => (
            <mesh
              key={i}
              position={[sign * (2.99 + 0.06 * i), 1.417, -3.266 + (i % 2) * 0.035]}
              castShadow
              receiveShadow
            >
              <cylinderGeometry args={[0.051, 0.062, 2.75, 9]} />
              <meshStandardMaterial color="#ead5b8" roughness={1} />
            </mesh>
          ))}
          {[-1.86, 0.84].map((z) => (
            <group key={z} position={[sign * 1.94, 3.045, z]} rotation-x={Math.PI / 2}>
              <mesh>
                <ringGeometry args={[0.084, 0.1, 36]} />
                <meshStandardMaterial color={brass} />
              </mesh>
              <mesh>
                <circleGeometry args={[0.084, 36]} />
                <meshBasicMaterial color="#fff4ce" />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      <Block p={[0, 2.51, 2.528]} s={[1.71, 0.09, 0.075]} c={frame} />
      {[-3.255, -1.77, 0, 1.77, 3.255].map((x) => (
        <Block key={x} p={[x, 1.55, -3.444]} s={[0.064, 2.26, 0.126]} c={frame} />
      ))}
      {[0.47, 2.175, 2.65].map((y) => (
        <Block key={y} p={[0, y, -3.444]} s={[6.55, 0.055, 0.126]} c={frame} />
      ))}
      <Block p={[0, 0.414, -3.348]} s={[6.69, 0.08, 0.254]} c={trim} />
      <Block p={[0, 2.83, -3.28]} s={[7.35, 0.039, 0.043]} c={brass} />
      <Block p={[-3.738, 1.77, -0.26]} s={[0.078, 1.33, 1.025]} c={frame} />
      <mesh position={[-3.694, 1.77, -0.26]} rotation-y={Math.PI / 2} receiveShadow>
        <planeGeometry args={[0.934, 1.24]} />
        <meshStandardMaterial map={poster} />
      </mesh>
      {Array.from({ length: 23 }, (_, i) => (
        <Block
          key={i}
          p={[3.75, 1.474, -0.23 + i * 0.069]}
          s={[0.076, 2.93, 0.059]}
          c={i % 3 === 0 ? '#9c6740' : '#af8056'}
        />
      ))}
      {room.objects.map((item) => (
        <group key={item.id} position={[item.x, 0, item.z]} rotation-y={item.yaw}>
          <Furniture item={item} />
        </group>
      ))}
    </group>
  );
}
export default memo(Residence);
