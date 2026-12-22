'use client';

import { useEffect, useMemo } from 'react';
import type { RoomObject } from '../../lib/v001/types';
import { Pieces } from './furniture/geometry';
import { material } from './furniture/materials';
import { sofa, chair, bed } from './furniture/seating';
import { framedPanel, plant, storage, table } from './furniture/decor';
import { lamp } from './furniture/lighting';

// One draw per material within an object, preserving individual object identity
// for the scene inspector. The parent supplies translation and yaw in metres.
export function buildFurniture(item: RoomObject) {
  const radius = item.style === 'arc' && item.arc ? item.width / item.arc : 0;
  const pieces = new Pieces(item.id, radius);
  switch (item.label) {
    case 'sofa':
      sofa(pieces, item);
      break;
    case 'chair':
      chair(pieces, item);
      break;
    case 'bench':
    case 'counter':
    case 'desk':
    case 'table':
      table(pieces, item);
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
      storage(pieces, item);
  }
  // Bake support height into the mesh so exported furniture and the viewer
  // agree. The enclosing object supplies only x, z and yaw.
  const layers = pieces.finish();
  if (item.base) for (const { geometry } of layers) geometry.translate(0, item.base, 0);
  return layers;
}

export default function Furniture({ item }: { item: RoomObject }) {
  const layers = useMemo(() => buildFurniture(item), [item]);
  useEffect(() => () => layers.forEach((layer) => layer.geometry.dispose()), [layers]);
  return (
    <group name={item.label + ' ' + item.id} dispose={null}>
      {layers.map(({ finish, geometry }) => (
        <mesh
          key={finish}
          geometry={geometry}
          material={material(finish)}
          castShadow={finish !== 'shade' && finish !== 'glass'}
          receiveShadow={finish !== 'shade'}
        />
      ))}
    </group>
  );
}
