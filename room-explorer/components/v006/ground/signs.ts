import * as T from 'three';
import type { City } from '../../../lib/v006/city';
import { canvas, colorMap } from '../../v003/streets/geometry';
import type { Fixture } from './fixtures';

// Double-sided enamel street plates at intervals along each street.
// All visible names share one reusable atlas and one draw call.
export function streetPlates(city: City) {
  const ctx = canvas(1024, 512);
  const map = colorMap(ctx);
  const material = new T.MeshStandardMaterial({ map, roughness: 0.56 });
  const mesh = new T.Mesh(new T.BufferGeometry(), material);
  mesh.castShadow = mesh.receiveShadow = true;
  let last: Fixture[] = [];
  const update = (markers: Fixture[]) => {
    if (markers.length === last.length && markers.every((m, i) => last[i] === m)) return;
    last = markers;
    const labels = Array.from(new Set(markers.map((m) => m.street!))).slice(0, 32);
    ctx.fillStyle = '#113a35';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.lineWidth = 2;
    ctx.fillStyle = ctx.strokeStyle = '#fcf9eb';
    for (let i = 0; i < labels.length; i++) {
      const x = (i % 4) * 256,
        y = Math.floor(i / 4) * 64;
      ctx.strokeRect(x + 6, y + 6, 244, 52);
      ctx.fillText(labels[i].toUpperCase(), x + 128, y + 34, 224);
    }
    map.needsUpdate = true;
    const pos: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    for (const marker of markers) {
      const id = labels.indexOf(marker.street!);
      if (id === -1) continue;
      const w = Math.min(2.16, Math.max(1.28, marker.street!.length * 0.151));
      const nx = Math.sin(marker.yaw),
        nz = Math.cos(marker.yaw);
      const y = city.ground(marker.x, marker.z) + 3.08;
      for (const sign of [-1, 1]) {
        const base = pos.length / 3;
        for (const [u, v] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]) {
          const span = (sign === 1 ? u : 1 - u) * w;
          pos.push(
            marker.x + span * nx - sign * nz * 0.021,
            y + v * 0.385,
            marker.z + span * nz + sign * nx * 0.021,
          );
          uv.push(((id % 4) + u) / 4, 1 - (Math.floor(id / 4) + 1 - v) / 8);
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    mesh.geometry.dispose();
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    mesh.geometry = g;
  };
  return { mesh, map, update };
}
