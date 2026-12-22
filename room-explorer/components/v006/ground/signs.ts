import * as T from 'three';
import type { City } from '../../../lib/v006/city';
import { atmosphere } from '../../../lib/v006/atmosphere';
import { canvas, colorMap } from '../../v003/streets/geometry';
import type { Fixture } from './fixtures';

// The last atlas cell holds a reflective pedestrian warning diamond.
function crossingIcon(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.translate(800, 480);
  ctx.fillStyle = '#ddeb4a';
  ctx.fillRect(-32, -32, 64, 64);
  ctx.fillStyle = ctx.strokeStyle = '#181c15';
  ctx.lineWidth = 2;
  ctx.stroke(new Path2D('M0 -27 L27 0 L0 27 L-27 0 Z'));
  ctx.beginPath();
  ctx.arc(3, -12, 3.1, 0, 2 * Math.PI);
  ctx.fill();
  ctx.lineWidth = 3.6;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.stroke(new Path2D('M3 -6 L9 -4 L9 2 M1 -7 L-5 -1 L-10 1 M0 3 L-4 11 M0 2 L8 10'));
  ctx.lineWidth = 6;
  ctx.stroke(new Path2D('M2 -6 L0 2'));
  ctx.restore();
}

// Double-sided enamel street plates at intervals along each street.
// All visible names share one reusable atlas and one draw call.
export function streetPlates(city: City) {
  const ctx = canvas(1024, 512);
  const map = colorMap(ctx);
  const material = new T.MeshStandardMaterial({ map, roughness: 0.56 });
  material.onBeforeCompile = (s) => {
    s.uniforms.night = atmosphere.night;
    s.fragmentShader =
      'uniform float night;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance=diffuseColor.rgb*night*.61;',
      );
  };
  const mesh = new T.Mesh(new T.BufferGeometry(), material);
  mesh.castShadow = mesh.receiveShadow = true;
  let last: Fixture[] = [];
  let labels: string[] = [];
  const update = (markers: Fixture[]) => {
    if (markers.length === last.length && markers.every((m, i) => last[i] === m)) return;
    last = markers;
    const names = Array.from(new Set(markers.map((m) => m.street!))).slice(0, 31);
    // An approaching pole can reuse an existing street name. Only
    // repaint and upload the atlas when its text has actually changed.
    if (names.length !== labels.length || names.some((name, i) => labels[i] !== name)) {
      labels = names;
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
      crossingIcon(ctx);
      map.needsUpdate = true;
    }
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
        if (!marker.crossing) continue;
        const corner = pos.length / 3;
        for (const [u, v] of [
          [-1, 0],
          [0, -1],
          [1, 0],
          [0, 1],
        ]) {
          pos.push(
            marker.x + sign * (u * 0.51 * nx - nz * 0.071),
            y - 0.61 + v * 0.51,
            marker.z + sign * (u * 0.51 * nz + nx * 0.071),
          );
          uv.push((800 + u * 31) / 1024, 1 - (480 - v * 31) / 512);
        }
        indices.push(corner, corner + 1, corner + 2, corner, corner + 2, corner + 3);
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
