'use client';

import { useEffect, useMemo } from 'react';
import type { Recess } from '../v007/Kitchen';
import type { RoomObject } from '../../lib/v001/types';
import { Pieces } from './furniture/geometry';
import { material } from './furniture/materials';
import { sofa, chair, bed } from './furniture/seating';
import { framedPanel, plant, storage, table, workstation, monitorDesk } from './furniture/decor';
import { lamp } from './furniture/lighting';
import { diningChair, diningTable, woodenTable } from './furniture/dining';

// One draw per material within an object, preserving individual object identity
// for the scene inspector. The parent supplies translation and yaw in metres.
export function buildFurniture(
  item: RoomObject,
  realistic = false,
  objects?: readonly RoomObject[],
  cabinet?: Recess,
) {
  const radius = item.style === 'arc' && item.arc ? item.width / item.arc : 0;
  const pieces = new Pieces(item.id, radius, realistic);
  const dining = realistic && objects ? diningTable(item, objects) : undefined;
  switch (item.label) {
    case 'sofa':
      sofa(pieces, item);
      break;
    case 'chair':
      if (dining) diningChair(pieces, item);
      else chair(pieces, item);
      break;
    case 'bench':
    case 'counter':
    case 'desk':
    case 'table':
      if (realistic && item.label === 'table' && item.style === 'wood' && item.shape === 'box')
        woodenTable(pieces, item, objects);
      else table(pieces, item);
      break;
    case 'plant':
    case 'vase':
      plant(pieces, item);
      break;
    case 'lamp':
      lamp(pieces, item);
      break;
    case 'art':
    case 'mirror':
      framedPanel(pieces, item);
      break;
    case 'bed':
      bed(pieces, item);
      break;
    default:
      if (realistic && objects && workstation(item, objects)) monitorDesk(pieces, item);
      else if (
        cabinet &&
        item.label === 'cabinet' &&
        Math.cos(item.yaw + (cabinet.side * Math.PI) / 2) > 0.98
      )
        storage(pieces, item, cabinet);
      else storage(pieces, item);
  }
  // Bake support height into the mesh so exported furniture and the viewer
  // agree. The enclosing object supplies only x, z and yaw.
  const layers = pieces.finish();
  // An uncertain chair facing can point away from the table. A half turn
  // preserves its exact measured footprint and every collision boundary.
  if (dining && (dining.x - item.x) * Math.sin(item.yaw) + (dining.z - item.z) * Math.cos(item.yaw) < 0)
    for (const { geometry } of layers) geometry.rotateY(Math.PI);
  if (item.base) for (const { geometry } of layers) geometry.translate(0, item.base, 0);
  return layers;
}

type Props = { item: RoomObject; realistic?: boolean; objects?: readonly RoomObject[]; cabinet?: Recess };

export default function Furniture({ item, realistic, objects, cabinet }: Props) {
  const layers = useMemo(
    () => buildFurniture(item, realistic, objects, cabinet),
    [item, realistic, objects, cabinet],
  );
  useEffect(() => () => layers.forEach((layer) => layer.geometry.dispose()), [layers]);
  return (
    <group name={item.label + ' ' + item.id} dispose={null}>
      {layers.map(({ finish, geometry }) => (
        <mesh
          key={finish}
          geometry={geometry}
          material={material(finish, realistic)}
          castShadow={finish !== 'shade' && finish !== 'glass'}
          receiveShadow={finish !== 'shade'}
        />
      ))}
    </group>
  );
}
