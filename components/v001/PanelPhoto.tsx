'use client';
import { useMemo, useEffect } from 'react';
import { useLoader } from '@react-three/fiber';
import * as T from 'three';
import type { RoomObject } from '../../lib/v001/types';

export default function PanelPhoto({ item, photo }: { item: RoomObject; photo: string }) {
  const image = useLoader(T.TextureLoader, photo);
  const map = useMemo(() => {
    const [l, t, r, b] = item.uv!;
    const texture = image.clone();
    texture.colorSpace = T.SRGBColorSpace;
    texture.repeat.set(r - l, b - t);
    texture.offset.set(l, 1 - b);
    texture.needsUpdate = true;
    return texture;
  }, [image, item]);
  useEffect(() => () => map.dispose(), [map]);
  const { width, height, depth, base = 0 } = item;
  const trim = Math.min(0.024, 0.045 * Math.min(width, height));
  return (
    <mesh position={[0, base + height / 2, depth / 2 + 0.002]}>
      <planeGeometry args={[width - 2 * trim, height - 2 * trim]} />
      <meshBasicMaterial map={map} />
    </mesh>
  );
}
