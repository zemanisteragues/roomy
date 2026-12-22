'use client';
import * as T from 'three';
import { memo, useMemo, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { Batch } from '../v002/buildings/batch';
import { exeter } from '../v002/buildings/exeter';
import type { RideVisual } from '../v002/BuildingInterior';
import { buildBlock, finish, release } from './buildings/block';
import { makePaint, type Paint } from './buildings/materials';

const maps = ['diff', 'nor_gl', 'arm'].map((kind) => '/v003/buildings/brick_wall_006_' + kind + '_1k.jpg');
const interiors = ['comfy_cafe', 'phone_shop'].map((name) => '/v003/buildings/' + name + '_1k.hdr');
const Block = memo(function Block({
  a,
  b,
  detail,
  paint,
}: {
  a: number;
  b: number;
  detail: boolean;
  paint: Paint;
}) {
  const { group, faces, x0, z0, x1, z1 } = useMemo(
    () => buildBlock(a, b, detail, paint),
    [a, b, detail, paint],
  );
  useEffect(() => () => release(group), [group]);
  useFrame(({ camera }) => {
    const { x, z } = camera.position;
    const dx = Math.max(x0 - x, x - x1, 0),
      dz = Math.max(z0 - z, z - z1, 0);
    group.visible = dx * dx + dz * dz < 214 ** 2;
    // The masonry shell always casts shadows. Cull shopfronts on the
    // occluded sides without generating a new lot as the player turns.
    faces[0].visible = z < z0 + 1.55;
    faces[1].visible = z > z1 - 1.55;
    faces[2].visible = x < x0 + 1.55;
    faces[3].visible = x > x1 - 1.55;
  });
  return <primitive object={group} dispose={null} />;
});

function Buildings({ ride, ix, iz }: { ride: RideVisual; ix: number; iz: number }) {
  const street = useLoader(HDRLoader, '/v003/reflections.hdr');
  const shops = useLoader(HDRLoader, interiors);
  const masonry = useLoader(T.TextureLoader, maps);
  const paint = useMemo(() => makePaint(masonry, street, shops), [masonry, street, shops]);
  const rental = useMemo(() => {
    const main = new Batch();
    exeter(main);
    return finish(main, paint);
  }, [paint]);
  // Hide the street model on the same frame the cab leaves the lobby.
  // Its brick base spans the shaft before the lift reaches floor two.
  useFrame(() => {
    rental.visible = ride.height === 0 && Math.abs(ix) < 2 && Math.abs(iz) < 3;
  });
  useEffect(
    () => () => {
      release(rental);
      for (const mat of Object.values(paint)) mat.dispose();
      paint.text.map?.dispose();
      // The texture loader owns the image and HDR caches.
    },
    [rental, paint],
  );

  const blocks = [];
  for (let a = ix - 2; a <= ix + 1; a++)
    for (let b = iz - 3; b <= iz + 2; b++) {
      const detail = Math.abs(a + 0.5 - ix) < 1 && Math.abs(b + 0.5 - iz) < 1;
      blocks.push(<Block key={a + ':' + b} a={a} b={b} detail={detail} paint={paint} />);
    }
  return (
    <group dispose={null}>
      <primitive object={rental} />
      {blocks}
    </group>
  );
}
export default memo(Buildings);
