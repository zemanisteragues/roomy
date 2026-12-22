'use client';

import * as T from 'three';
import { useFrame } from '@react-three/fiber';
import type { RideVisual } from './BuildingInterior';
import { memo, useMemo, useEffect } from 'react';
import { seeded } from '../v001/furniture/materials';
import { Batch, Facade, dispose } from './buildings/batch';
import { materials } from './buildings/materials';
import { rowHouse } from './buildings/street';
import { exeter } from './buildings/exeter';

const brick = [0xc87556, 0xaa593e, 0xb66954, 0xd4926c, 0xecbb88, 0xa86958, 0xd68763, 0xac5e42, 0xc88056];
const limestone = [0xf0d9b7, 0xc7a484, 0xb27b58, 0xd9bc97, 0xad8160];
const deep = 0x40474b;
const sides = [-1, 1];

function roof(f: Facade, w: number, d: number, h: number, id: number) {
  f.box(0x6f6865, 0, h - 0.016, -d / 2, w, 0.069, d);
  f.box(deep, 0, h + 0.13, -d + 0.18, w, 0.339, 0.278);
  for (const side of sides) {
    f.box(deep, (w / 2 - 0.118) * side, h + 0.13, -d / 2, 0.235, 0.341, d);
  }
  if (id % 3 === 0) {
    // A slate mansard with two dormers.
    f.box(deep, 0, h + 0.716, -d / 2, w - 0.178, 1.398, d - 1.42);
    f.box(0x4e5759, 0, h + 0.683, -0.426, w - 0.08, 0.082, 1.79, 'trim', 0, 1.04);
    for (const s of sides) {
      const x = w * s * 0.26;
      f.box(0xc4ad92, x, h + 0.958, -0.541, 1.368, 1.586, 0.964);
      f.box(0xa7adb1, x, h + 1.058, -0.031, 1.038, 1.168, 0.033, 'window');
      f.box(deep, x, h + 1.828, -0.54, 1.534, 0.211, 1.196);
      f.box(deep, x, h + 1.041, -0.008, 0.045, 1.185, 0.067);
    }
  }
  if (id % 4 === 0) {
    f.box(0x938983, 0, h + 1.072, -d * 0.6, 3.35, 2.148, 3.48);
    f.box(0xb4a89b, 0, h + 2.163, -d * 0.6, 3.53, 0.154, 3.623);
  }
  if (id % 3 !== 2) {
    const x = w * 0.372,
      z = -d * 0.693;
    f.box(0x8e5343, x, h + 0.994, z, 0.869, 2.037, 0.641);
    f.box(0xc3aca1, x, h + 2.03, z, 1.06, 0.125, 0.745);
    for (const s of sides) f.box(0x8c5240, x + s * 0.228, h + 2.281, z, 0.241, 0.429, 0.248);
  }
}

// Blocks are local approximations of a Newbury / Exeter streetscape. Every
// building shares a single corner wall with its other street-facing facade.
function block(batch: Batch, sx: number, sz: number, random: () => number) {
  const rental = sx === 1 && sz === 1;
  const corner = rental ? 0 : 12.5 + 1.9 * random();
  const newburyAngle = sz > 0 ? Math.PI : 0;
  const exeterAngle = (-sx * Math.PI) / 2;
  const front = (onNewbury: boolean, offset: number) =>
    onNewbury
      ? new Facade(batch, sx * offset, sz * 11, newburyAngle)
      : new Facade(batch, sx * 11, sz * offset, exeterAngle);
  function house(f: Facade, w: number, d: number, near: boolean, other?: Facade) {
    const id = Math.floor(random() * 999);
    const levels = other ? 4 : 2 + Math.floor(random() * 3);
    const pitch = 3.1 + random() * 0.54;
    const stone = limestone[Math.floor(random() * limestone.length)];
    const h = 4 + levels * pitch;
    f.wall(brick[id % brick.length], 0, h / 2, -d / 2, w, h, d);
    const cornerShops = (sx > 0 ? 8 : 0) + (sz > 0 ? 4 : 0);
    rowHouse(f, w, levels, pitch, id, stone, near, other ? cornerShops : id);
    if (other) rowHouse(other, w, levels, pitch, id + 2, stone, near, cornerShops + 2);
    roof(f, w, d, h, id);
  }
  if (!rental) {
    const mid = 11 + corner / 2;
    house(front(true, mid), corner, corner, true, front(false, mid));
  }
  for (const onNewbury of [false, true]) {
    let t = rental ? (onNewbury ? 49 : 45) : 11 + corner;
    while (t < 120) {
      const w = 7.614 + 3.49 * random();
      const d = 10 + random() * 2.5;
      house(front(onNewbury, t + w / 2), w - 0.016, d, t < 73);
      t += w;
    }
  }
  // Secondary streets behind the foreground perimeter.
  const base = new Facade(batch, 0, 0, 0);
  for (let i = 0; i < 7; i++) {
    const offset = 35 + 14 * i;
    for (const vertical of [false, true]) {
      if ((rental && offset < 50) || (i === 0 && vertical)) continue;
      const h = 12 + random() * 9;
      base.wall(
        0xb7a79d,
        (vertical ? 34 : offset) * sx,
        h / 2,
        (vertical ? offset : 34) * sz,
        13.25,
        h,
        13.25,
        'skyline',
      );
    }
  }
}

function skyline(batch: Batch, random: () => number) {
  const base = new Facade(batch, 0, 0, 0);
  // Copley Square's tall building silhouettes sit south of Newbury.
  for (let j = 0; j < 34; j++) {
    const angle = (j / 34) * Math.PI * 2;
    const alongRoad = Math.min(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))) < 0.14;
    const r = alongRoad ? 171 : 119 + random() * 47;
    const x = r * Math.cos(angle),
      z = r * Math.sin(angle);
    const h = 19 + random() * (z > 34 ? 54 : 20);
    const tint = j % 3 === 0 ? 0xc6b293 : j % 3 === 1 ? 0x9aaaba : 0x8498a7;
    base.wall(tint, x, h / 2, z, 17 + random() * 10, h, 14 + random() * 13, 'skyline');
    base.box(0x919698, x, h + 0.7, z, 11, 1.4, 10);
  }
  // The older tower with its pale crown and broadcast antenna.
  const x = -78,
    z = 102;
  base.wall(0xbac5c2, x, 59, z, 28, 118, 25.4, 'skyline');
  for (let i = -3; i <= 3; i++) {
    base.box(0xcdc6b9, x + 4.55 * i, 57, z - 12.79, 0.385, 114, 0.337);
    base.box(0xcdc6b9, x + 14.05, 57, z + 4.09 * i, 0.378, 114, 0.311);
  }
  base.box(0xcfcbbd, x, 116, z, 28.23, 5.312, 25.614);
  base.box(0x83898f, x, 120, z, 14.614, 4.824, 11.762);
  base.box(0xeae7d2, x, 131, z, 0.5, 24, 0.5);
  base.box(0xff8d58, x, 143, z, 0.583, 0.871, 0.583, 'light');
  // A blue-glass slab behind the southeastern block.
  base.wall(0x7e9db8, 88, 56, 84, 25, 112, 32, 'skyline');
}

export function createCity() {
  const random = seeded('Exeter at Newbury');
  const paint = materials(random);
  const district = new T.Group();
  const main = new Batch();
  exeter(main);
  const rental = main.finish(paint);
  rental.name = '28 Exeter';
  for (const x of sides)
    for (const z of sides) {
      const section = new Batch();
      block(section, x, z, random);
      district.add(section.finish(paint));
    }
  const distance = new Batch();
  skyline(distance, random);
  district.add(distance.finish(paint));
  return { rental, district, paint };
}

function Buildings({ ride }: { ride: RideVisual }) {
  const { rental, district, paint } = useMemo(createCity, []);
  // The bottom face of the exterior shell spans the shaft above the lobby.
  useFrame(() => {
    rental.visible = ride.height === 0;
  });
  useEffect(
    () => () => {
      dispose([district, rental], paint);
    },
    [district, rental, paint],
  );
  return (
    <group dispose={null}>
      <primitive object={district} />
      <primitive object={rental} />
    </group>
  );
}
export default memo(Buildings);
