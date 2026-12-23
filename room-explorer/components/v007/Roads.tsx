'use client';

import { memo, useEffect, useMemo } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import type { City } from '../../lib/v006/city';
import type { Journey } from '../../lib/v005/journey';
import type { Decks } from '../../lib/v007/roads';
import { Model, canvas, colorMap } from '../v003/streets/geometry';
import RoadTunnel from './RoadTunnel';
import { meadowNoise, surface } from '../v006/ground/paint';

const maps = ['asphalt_02', 'concrete_pavement'].flatMap((id) =>
  ['diff', 'nor_gl', 'arm'].map((key) => '/v003/streets/' + id + '_' + key + '_1k.jpg'),
);
maps.push(
  ...[
    'trident_maple_bark_diff',
    'trident_maple_bark_nor_gl',
    'island_tree_01_leaves_diff',
    'island_tree_01_leaves_alpha',
  ].map((name) => '/v003/streets/' + name + '_1k.jpg'),
);

// One repeated nine-metre lane marking. Same asphalt shader, snow, lamp
// response and wet aggregate as the streets below the elevated roadway.
function deckMask(width: number) {
  const ctx = canvas(512);
  ctx.scale(512 / (width * 2), 512 / 9);
  ctx.translate(width, 0);
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(-width, 0, width * 2, 9);
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#ef0000';
    for (const k of [-0.8, 0.8]) ctx.fillRect(side * 2 + k - 0.23, 0, 0.46, 9);
    ctx.fillStyle = side < 0 ? '#0000ff' : '#ff00ff';
    ctx.fillRect(side * (width - 0.8) - 0.07, 0, 0.14, 9);
  }
  ctx.fillStyle = '#ff00ff';
  ctx.fillRect(-0.075, 0, 0.15, 3.25);
  const texture = new T.CanvasTexture(ctx.canvas);
  texture.wrapT = T.RepeatWrapping;
  texture.flipY = false;
  texture.anisotropy = 8;
  return texture;
}

function wayfinding(deck: Decks, d: number) {
  const c = canvas(1024, 288);
  c.fillStyle = '#efefdd';
  c.fillRect(0, 0, 1024, 288);
  c.fillStyle = '#145944';
  c.fillRect(9, 9, 1006, 270);
  c.textAlign = 'center';
  c.fillStyle = '#213f7c';
  c.beginPath();
  c.arc(124, 112, 88, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = 'white';
  c.lineWidth = 6;
  c.stroke();
  c.fillStyle = '#b63935';
  c.fillRect(42, 68, 164, 42);
  c.fillStyle = '#fffef4';
  c.font = 'bold 25px sans-serif';
  c.fillText('INTERSTATE', 124, 99);
  c.font = 'bold 75px sans-serif';
  c.fillText('93', 124, 174);
  c.font = 'bold 62px sans-serif';
  c.fillText('NORTH', 365, 108);
  c.font = 'bold 78px sans-serif';
  c.fillText('Downtown', 757, 117);
  for (const x of [273, 752]) {
    c.fillRect(x - 9, 163, 18, 87);
    c.beginPath();
    c.moveTo(x - 50, 201);
    c.lineTo(x, 253);
    c.lineTo(x + 50, 201);
    c.lineWidth = 15;
    c.stroke();
  }
  const map = colorMap(c);
  const panel = new T.Mesh(
    new T.BoxGeometry(8.4, 2.36, 0.15),
    new T.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0x33332c }),
  );
  const { x, y, z, nx, nz } = deck.sample(d);
  panel.position.set(x, y + 6.65, z);
  panel.rotation.y = Math.atan2(-nz, nx);
  return panel;
}

// Strip a profile along the deck. Each cross-section shares its station
// and transverse normal with the height lookup and collision barriers.
export function deckGeometry(deck: Decks, ground: City['ground']) {
  const slab = new Model(),
    a = deck.paddedWidth;
  function strip(left: number, dy: number, right: number, ey: number, from = 0, to = deck.length) {
    const n = Math.ceil((to - from) / 1.55);
    const verts: number[] = [],
      indices: number[] = [],
      uv: number[] = [];
    for (let i = 0; i <= n; i++) {
      const d = from + ((to - from) * i) / n;
      for (const [k, h] of [
        [left, dy],
        [right, ey],
      ]) {
        const { x, y, z } = deck.sample(d, k);
        verts.push(x, Number.isFinite(h) ? y + h : ground(x, z) - 0.13, z);
        uv.push(0.5 + k / (2 * a), d / 9);
      }
      const m = i * 2;
      if (i < n) indices.push(m, m + 1, m + 2, m + 2, m + 1, m + 3);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  // Keep the lowest few metres of each end on the original textured road.
  // A tiny bias at the joins avoids coincident pavement in the mip levels.
  const deckTop = strip(-a, 0.005, a, 0.005, 5, deck.length - 5);
  for (const side of [-1, 1]) {
    const edge = side * a;
    slab.add(strip(edge, -0.58, edge, 0), 0x968f80);
    for (const [start, end] of [
      [5, deck.abutments[0]],
      [deck.abutments[1], deck.length - 5],
    ])
      slab.add(strip(edge, NaN, edge, -0.45, start, end), 0x928a7b);
    for (const [l, lo, r, hi, color] of [
      [0.38, -0.03, 0.36, 0.22, 0x736e66],
      [0.36, 0.22, 0.22, 0.43, 0xb0aa9d],
      [0.22, 0.43, 0.2, 0.93, 0xbcb5a7],
      [0.2, 0.93, -0.02, 0.93, 0xded7c2],
      [-0.02, 0.93, -0.02, -0.1, 0xaba597],
    ]) {
      slab.add(strip(edge - side * l, lo, edge - side * r, hi, 5, deck.length - 5), color);
    }
    for (let d = 8; d < deck.length - 8; d += 9) {
      const { x, y, z, nx, nz } = deck.sample(d, edge - side * 0.22);
      slab.box(side === 1 ? 0xfdf4d2 : 0xffab2a, [x, y + 0.77, z], [0.06, 0.11, 0.2], Math.atan2(-nz, nx));
    }
  }
  slab.add(strip(a, -0.56, -a, -0.56), 0x665f55);
  for (let k = -3.6; k <= 3.61; k += 1.8) {
    slab.add(strip(k, -1.16, k, -0.5), 0x4a5758);
    slab.add(strip(k + 0.2, -1.16, k - 0.2, -1.16), 0x374547);
  }
  for (const d of deck.abutments) {
    const { x, y, z, nx, nz } = deck.sample(d);
    const base = ground(x, z);
    slab.box(0x888477, [x, (y + base) / 2 - 0.26, z], [2 * a, y - base, 0.35], Math.atan2(-nz, nx));
  }
  for (const pier of deck.piers) {
    const { x, y, z, nx, nz } = deck.sample(pier.d);
    const base = ground(pier.x, pier.z);
    const shift = pier.offset;
    const extra = Math.max(0, Math.abs(shift) - a + 1) * Math.sign(shift);
    const axis = Math.atan2(-nz, nx);
    slab.tube(0xb9afa1, [pier.x, base - 0.16, pier.z], [pier.x, y - 1.8, pier.z], 0.82, 0.73, 12);
    slab.tube(0x9e988d, [pier.x, base - 0.18, pier.z], [pier.x, base + 0.36, pier.z], 0.97, 0.97, 12);
    slab.tube(0xbcb3a3, [pier.x, y - 2.55, pier.z], [pier.x, y - 1.68, pier.z], 0.73, 1.32, 12);
    slab.box(
      0xaaa393,
      [x + (extra * nx) / 2, y - 1.46, z + (extra * nz) / 2],
      [2 * a + Math.abs(extra), 0.78, 1.86],
      axis,
    );
  }
  for (const d of [160, 397]) {
    for (const k of [-a + 0.08, a - 0.08]) {
      const { x, y, z } = deck.sample(d, k);
      slab.tube(0x747979, [x, y + 0.87, z], [x, y + 7.8, z], 0.115, 0.09);
    }
    const p = deck.sample(d, -a),
      q = deck.sample(d, a);
    for (const h of [5.55, 7.73]) slab.tube(0x747979, [p.x, p.y + h, p.z], [q.x, q.y + h, q.z], 0.09);
  }
  return { deckTop, structure: slab.finish() };
}

function Viaduct({ city, deck, j }: { city: City; deck: Decks; j: Journey }) {
  const images = useLoader(T.TextureLoader, maps);
  const { group, dispose } = useMemo(() => {
    const group = new T.Group();
    group.name = 'I-93 North elevated deck';
    const { structure, deckTop } = deckGeometry(deck, city.ground);
    const concrete = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    const mask = deckMask(deck.paddedWidth),
      noise = meadowNoise();
    const asphalt = surface(images, mask, noise, true, city.v008);
    const road = new T.Mesh(deckTop, asphalt),
      supports = new T.Mesh(structure, concrete);
    road.receiveShadow = true;
    road.castShadow = true;
    supports.castShadow = true;
    supports.receiveShadow = true;
    const signs = [160, 397].map((d) => wayfinding(deck, d));
    group.add(road, supports, ...signs);
    function dispose() {
      for (const m of signs) {
        m.material.map?.dispose();
        m.geometry.dispose();
        m.material.dispose();
      }
      for (const resource of [deckTop, structure, mask, noise, asphalt, concrete]) resource.dispose();
    }
    return { group, dispose };
  }, [city, deck, images]);
  useEffect(() => dispose, [dispose]);
  useFrame(() => {
    group.visible = Math.abs(j.pos[0] + 1900) < 870 && Math.abs(j.pos[1] + 3230) < 1000;
  });
  return <primitive object={group} dispose={null} />;
}

function Roads({ city, j }: { city: City; j: Journey }) {
  return (
    <>
      {city.decks && <Viaduct city={city} j={j} deck={city.decks} />}
      {city.tunnel && <RoadTunnel city={city} tunnel={city.tunnel} />}
    </>
  );
}
export default memo(Roads);
