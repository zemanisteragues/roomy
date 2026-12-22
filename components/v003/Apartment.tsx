'use client';

import { useEffect, useMemo } from 'react';
import * as T from 'three';
import { highFloor, roomX } from '../../lib/v002/site';
import { seeded } from '../v001/furniture/materials';

// Pair of screen prints, drawn in layers of ink on a warm paper ground.
function lithograph(river: boolean) {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  const random = seeded(river ? 'river' : 'avenue');
  const ink = '#203338';
  function rect(color: string, x: number, y: number, w: number, h: number) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  rect('#efe6d0', 0, 0, 768, 1024);
  ctx.save();
  ctx.beginPath();
  ctx.rect(78, 81, 612, 715);
  ctx.clip();
  rect(river ? '#d39964' : '#9eb5ad', 78, 81, 612, 715);
  ctx.beginPath();
  ctx.arc(river ? 291 : 471, 286, 121, 0, Math.PI * 2);
  ctx.fillStyle = river ? '#ffdf9f' : '#e3b570';
  ctx.fill();
  for (const [layer, color] of (river
    ? ['#c87751', '#9d513d', ink]
    : ['#789493', '#476c70', ink]
  ).entries()) {
    for (let x = 40; x < 690; ) {
      const w = 39 + Math.floor(random() * 61);
      const y = 350 + layer * 105 + Math.floor(random() * 132);
      rect(color, x, y, w, 796 - y);
      rect(color, x - 4, y - 6, w + 8, 10);
      rect(color, x + 8, y - 20, 8, 23);
      for (let row = y + 11; row < 770; row += 23)
        for (let i = x + 8; i < x + w - 9; i += 16) {
          if (random() < 0.75) rect(random() > 0.9 ? '#fdcf87' : '#f7deab60', i, row, 7, 14);
        }
      x += w;
    }
  }
  if (river) {
    rect('#3b6363', 68, 655, 632, 151);
    for (let i = 0; i < 80; i++)
      rect(random() > 0.6 ? '#eeaf75' : '#71948c', random() * 702, 659 + random() * 142, random() * 92, 2);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(112 + i * 195, 709, 98, Math.PI, 2 * Math.PI);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 22;
      ctx.stroke();
    }
    rect(ink, 72, 589, 620, 13);
    for (let i = 0; i < 52; i++) rect(ink, 72 + i * 12, 561, 3, 39);
    rect(ink, 72, 561, 620, 5);
  } else {
    rect(ink, 180, 248, 104, 426);
    for (let i = 0; i < 8; i++) rect('#74928d', 186 + i * 12, 258, 4, 340);
    rect(ink, 192, 226, 80, 29);
    rect(ink, 208, 213, 48, 18);
    rect(ink, 229, 116, 5, 109);
    rect('#d5b080', 198, 238, 68, 5);
  }
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.font = '54px Georgia,serif';
  ctx.fillText(river ? 'CHARLES RIVER' : 'BACK BAY', 384, 886);
  ctx.font = '21px Georgia,serif';
  ctx.fillText('B O S T O N   •   M A S S A C H U S E T T S', 384, 939);
  for (let i = 0; i < 42000; i++)
    rect(random() > 0.5 ? '#fff9ea29' : '#42260f28', random() * 768, random() * 1024, 1.5, 2);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function wash() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, '#ffba60a0');
  g.addColorStop(0.33, '#ffae5148');
  g.addColorStop(1, '#ffb55800');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

type Vec = [number, number, number];
function Brass({ p, s }: { p: Vec; s: Vec }) {
  return (
    <mesh position={p} castShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color="#bc8c4b" roughness={0.34} metalness={0.65} />
    </mesh>
  );
}

export default function Apartment() {
  const [avenue, river, glow] = useMemo(() => [lithograph(false), lithograph(true), wash()], []);
  useEffect(
    () => () => {
      avenue.dispose();
      river.dispose();
      glow.dispose();
    },
    [avenue, river, glow],
  );
  return (
    <group position={[roomX, highFloor + 0.14, 24]} rotation-y={Math.PI / 2}>
      <group position={[3.785, 0, -1.77]} rotation-y={-Math.PI / 2}>
        {[avenue, river].map((paper, i) => (
          <group key={i} position={[(i - 0.5) * 1.106, 1.702, 0]}>
            <mesh position-z={0.036} castShadow receiveShadow>
              <boxGeometry args={[0.924, 1.208, 0.067]} />
              <meshStandardMaterial color="#31231a" roughness={0.46} />
            </mesh>
            <Brass p={[0, 0, 0.068]} s={[0.869, 1.149, 0.009]} />
            <mesh position-z={0.075} receiveShadow>
              <planeGeometry args={[0.843, 1.124]} />
              <meshStandardMaterial
                map={paper}
                roughness={0.77}
                emissiveMap={paper}
                emissive="#ffd69e"
                emissiveIntensity={0.12}
              />
            </mesh>
            <Brass p={[0, 0.694, 0.022]} s={[0.144, 0.089, 0.031]} />
            <Brass p={[0, 0.698, 0.098]} s={[0.024, 0.023, 0.162]} />
            <mesh position={[0, 0.691, 0.174]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.033, 0.033, 0.494, 20]} />
              <meshStandardMaterial color="#bf9759" roughness={0.32} metalness={0.62} />
            </mesh>
            <mesh position={[0, 0.667, 0.165]}>
              <boxGeometry args={[0.451, 0.015, 0.042]} />
              <meshBasicMaterial color={new T.Color(3.1, 1.86, 0.75)} />
            </mesh>
            {/* Baked light pools avoid another point light affecting every city material. */}
            <mesh position-z={0.078} position-y={0.492}>
              <planeGeometry args={[1.55, 1.244]} />
              <meshBasicMaterial
                map={glow}
                transparent
                blending={T.AdditiveBlending}
                depthWrite={false}
                opacity={0.56}
              />
            </mesh>
          </group>
        ))}
      </group>
      <mesh position={[0, 1.55, -3.44]}>
        <planeGeometry args={[6.48, 2.18]} />
        <meshStandardMaterial
          color="#c7dfe6"
          metalness={0.32}
          roughness={0.09}
          transparent
          opacity={0.049}
          depthWrite={false}
        />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <Brass p={[side * 3.697, 2.828, -3.28]} s={[0.061, 0.074, 0.078]} />
          {[0, 1, 2, 3, 4].map((i) => (
            <mesh key={i} position={[side * (3.014 + 0.117 * i), 2.817, -3.28]} rotation-y={Math.PI / 2}>
              <torusGeometry args={[0.039, 0.006, 6, 16]} />
              <meshStandardMaterial color="#a07840" metalness={0.61} roughness={0.41} />
            </mesh>
          ))}
          <Brass p={[side * 1.77, 1.176, -3.372]} s={[0.046, 0.223, 0.026]} />
          <Brass p={[side * 1.77, 1.131, -3.343]} s={[0.014, 0.118, 0.037]} />
        </group>
      ))}
    </group>
  );
}
