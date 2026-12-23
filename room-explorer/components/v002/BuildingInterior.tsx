'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as T from 'three';
import Furniture from '../v001/Furniture';
import type { RoomObject } from '../../lib/v001/types';
import { highFloor } from '../../lib/v002/site';
import { createFinishes, painted } from './interior/finishes';
import {
  lobby,
  hall,
  cabin,
  cabButtons,
  door,
  halfDoor,
  sides,
  type DoorKind,
  type FitOut,
} from './interior/geometry';

export type RideVisual = { entry: number; lift: number; unit: number; height: number; floor: number };
type Layers = ReturnType<FitOut['finish']>;
type Maps = ReturnType<typeof createFinishes>;

function Partition({ parts, maps }: { parts: Layers; maps: Maps }) {
  useEffect(() => () => parts.forEach(({ geometry }) => geometry.dispose()), [parts]);
  return (
    <group dispose={null}>
      {parts.map(({ kind, geometry }) => (
        <mesh key={kind} geometry={geometry} material={maps[kind]} />
      ))}
    </group>
  );
}

function Leaf({ kind, side, maps, ride }: { kind: DoorKind; side: number; maps: Maps; ride: RideVisual }) {
  const ref = useRef<T.Group>(null);
  const parts = useMemo(() => door(kind, side), [kind, side]);
  useFrame(() => {
    if (ref.current) ref.current.position.x = side * ride[kind] * halfDoor[kind];
  });
  return (
    <group ref={ref}>
      <Partition maps={maps} parts={parts} />
    </group>
  );
}

function label(text: string, aspect: number, size: number, color: string) {
  return painted(512, Math.round(512 / aspect), (ctx, w, h) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.font = '500 ' + h * size + 'px Georgia,serif';
    ctx.fillText(text, w / 2, h / 2, w * 0.98);
  });
}

type SignProps = {
  text: string;
  x?: number;
  y: number;
  z: number;
  w: number;
  h: number;
  reversed?: boolean;
  color?: string;
  size?: number;
};
function Sign({ text, x = 0, y, z, w, h, reversed = false, size = 0.8, color = '#ffe6ad' }: SignProps) {
  const tex = useMemo(() => label(text, w / h, size, color), [text, size, color, w, h]);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh position={[x, y, z]} rotation-y={reversed ? Math.PI : 0}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} />
    </mesh>
  );
}

function Display({ ride, height, inside = false }: { ride: RideVisual; height: number; inside?: boolean }) {
  const map = useMemo(() => painted(384, 192, () => {}), []);
  const last = useRef('');
  useEffect(() => () => map.dispose(), [map]);
  useFrame(() => {
    const direction = ride.height <= 0.01 ? '↑' : ride.height >= height - 0.01 ? '↓' : '';
    const state = ride.floor + direction;
    if (state === last.current) return;
    last.current = state;
    const c = map.image.getContext('2d') as CanvasRenderingContext2D;
    c.fillStyle = '#171715';
    c.fillRect(0, 0, 384, 192);
    c.fillStyle = '#ffde96';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 157px monospace';
    c.fillText(String(ride.floor), direction ? 144 : 192, 102);
    c.font = '110px sans-serif';
    c.fillText(direction, ride.floor > 9 ? 302 : 245, 93);
    map.needsUpdate = true;
  });
  return (
    <mesh position={inside ? [0, 1.872, -12.568] : [0, 2.864, -9.827]}>
      <planeGeometry args={inside ? [0.572, 0.322] : [0.527, 0.181]} />
      <meshBasicMaterial map={map} />
    </mesh>
  );
}

function furniture(
  id: string,
  label: string,
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  color: string,
  yaw: number,
): RoomObject {
  return {
    id,
    label,
    x,
    z,
    width,
    depth,
    height,
    color,
    yaw,
    solid: true,
    source: 'semantic',
    shape: 'box',
    evidence: [],
    score: 0,
  };
}
const seating = sides.flatMap((s) => [
  furniture(
    'exeter-seat-' + s,
    'sofa',
    s * 4.037,
    -4.95,
    3.05,
    1.015,
    0.917,
    s === 1 ? '#34565a' : '#bb8a60',
    (-s * Math.PI) / 2,
  ),
  furniture('exeter-plant-' + s, 'plant', s * 4.035, -8.77, 1.27, 1.27, 2.4, '#354b2c', 0),
  furniture('exeter-palm-' + s, 'plant', s * 4.035, -1.35, 1.16, 1.16, 1.94, '#354b2c', 0),
]);

function HallDoor({ maps, ride, kind }: { maps: Maps; ride: RideVisual; kind: DoorKind }) {
  return sides.map((side) => <Leaf key={side} side={side} maps={maps} ride={ride} kind={kind} />);
}

type Landing = {
  interactive?: boolean;
  floor: number;
  height: number;
  streetNumber?: string;
  title?: string;
  hasPreview: boolean;
};
export default function BuildingInterior({ ride, landing }: { ride: RideVisual; landing?: Landing }) {
  const height = landing?.height ?? highFloor;
  const level = landing?.floor ?? 7;
  const unit = landing ? 'L' + String(level).padStart(2, '0') : '701';
  const building = landing ? (landing.streetNumber === '•' ? '' : landing.streetNumber) || 'ROAM' : '28';
  const name = landing?.title || 'Residences';
  const shortName = name.length > 24 ? name.slice(0, 23) + '…' : name;
  const ground = useRef<T.Group>(null);
  const upper = useRef<T.Group>(null);
  const car = useRef<T.Group>(null);
  const interactive = landing?.interactive;
  const fit = useMemo(
    () => ({ ground: lobby(), hall: hall(), car: cabin(interactive), maps: createFinishes() }),
    [interactive],
  );
  useEffect(
    () => () =>
      Object.values(fit.maps).forEach((m) => {
        m.map?.dispose();
        m.dispose();
      }),
    [fit],
  );
  useFrame(() => {
    // The landing sills and lintels overlap the lift doors only when docked.
    if (ground.current) ground.current.visible = ride.height === 0;
    if (upper.current) upper.current.visible = ride.height === height;
    if (car.current) car.current.position.y = ride.height;
  });
  return (
    <group name={landing ? 'Apartment interiors' : '28 Exeter interiors'}>
      <group ref={ground}>
        <Partition parts={fit.ground} maps={fit.maps} />
        <HallDoor maps={fit.maps} ride={ride} kind="entry" />
        <Display ride={ride} height={height} />
        <Sign text="↑" x={1.395} y={1.364} z={-9.85} w={0.068} h={0.092} />
        <Sign
          text="L  O  B  B  Y"
          x={-1.436}
          y={1.661}
          z={-9.941}
          w={0.35}
          h={0.115}
          size={0.72}
          color="#53371c"
        />
        <Sign text="E  X  I  T" y={3.106} z={-0.154} w={0.55} h={0.126} reversed />
        {seating.map((o) => (
          <group key={o.id} position={[o.x, 0, o.z]} rotation-y={o.yaw}>
            <Furniture item={o} />
          </group>
        ))}
      </group>
      <group ref={upper} position-y={height}>
        <Partition parts={fit.hall} maps={fit.maps} />
        <HallDoor
          maps={fit.maps}
          ride={landing && !landing.hasPreview ? { ...ride, unit: 0 } : ride}
          kind="unit"
        />
        <Display ride={ride} height={height} />
        <Sign text="↓" x={1.395} y={1.364} z={-9.85} w={0.068} h={0.092} />
        <Sign text={String(level)} x={-1.61} y={1.72} z={-9.94} w={0.44} h={0.67} color="#624126" />
        <Sign text={unit} x={-1.326} y={1.606} z={-6.23} w={0.34} h={0.207} reversed />
        <Sign
          text={landing ? shortName.toUpperCase() : 'R  E  S  I  D  E  N  C  E    7  0  1'}
          y={2.795}
          z={-6.15}
          w={1.48}
          h={0.127}
          reversed
        />
      </group>
      <group ref={car}>
        <Partition parts={fit.car} maps={fit.maps} />
        <HallDoor maps={fit.maps} ride={ride} kind="lift" />
        <Display ride={ride} height={height} inside />
        <Sign
          text={building}
          y={1.215}
          z={-12.618}
          w={0.68}
          h={0.371}
          size={building.length > 3 ? 0.57 : 0.9}
        />
        <Sign text={landing ? shortName : 'E  X  E  T  E  R'} y={0.969} z={-12.618} w={0.84} h={0.128} />
        {interactive
          ? cabButtons.map(({ x, y, z, lobby }) => (
              <Sign
                key={y}
                text={lobby ? 'L' : String(level)}
                x={x}
                y={y}
                z={z + 0.002}
                w={0.133}
                h={0.112}
              />
            ))
          : Array.from({ length: 8 }, (_, i) => (
              <Sign
                key={i}
                text={i === 0 ? 'L' : i === 7 ? 'R' : String(i + 1 + Math.max(0, level - 7))}
                x={0.933 + ((i % 2) - 0.5) * 0.143}
                y={1.149 + Math.floor(i / 2) * 0.14}
                z={-12.548}
                w={0.054}
                h={0.064}
              />
            ))}
      </group>
    </group>
  );
}
