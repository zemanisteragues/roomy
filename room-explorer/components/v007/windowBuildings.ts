import * as T from 'three';
import { polygonHit, type Building } from '../../lib/v005/site';
import type { City } from '../../lib/v006/city';
import type { Quality } from '../../lib/v007/preferences';
import { release } from '../v003/buildings/block';
import type { Paint } from '../v003/buildings/materials';
import { district, lotFor, type Front, type Tile } from '../v005/buildings/footprints';
import { elevation } from '../v005/buildings/elevations';
import { survey, stoops } from '../v006/architecture/foundations';
import { horizon } from '../v006/architecture/horizon';

const ranges = {
  Low: { walls: 36, trim: 0 },
  Medium: { walls: 65, trim: 30 },
  High: { walls: 105, trim: 55 },
};

export function windowBuildings(
  city: City,
  hosts: ReadonlySet<string>,
  x: number,
  z: number,
  quality: Quality,
  paint?: Paint,
  membrane?: T.Texture,
) {
  const group = new T.Group();
  const { walls, trim } = ranges[quality];
  const grade = survey(city.ground);
  const radius = 465;
  const bounds = new T.Box2(new T.Vector2(x - radius, z - radius), new T.Vector2(x + radius, z + radius));
  const far: Tile = { bounds, lots: [] };
  const nearby: Building[] = [];
  for (const b of city.nearBuildings(x, z, radius)) {
    if (hosts.has(b.id) || b.path.length < 3 || polygonHit(b.path, x, z, 4)) continue;
    // Use the nearest wall, not the centroid of a potentially block-long parcel.
    if (paint && polygonHit(b.path, x, z, walls)) nearby.push(b);
    else if (polygonHit(b.path, x, z, radius))
      far.lots.push(lotFor(b, undefined, grade(b), city.region(b.path[0])));
  }

  const detailed = new Set<Tile>();
  let roof: T.Material | undefined;
  if (paint && nearby.length) {
    const block = district(nearby, [], paint, grade, city.region);
    roof = block.roofMat;
    // Low roofs can fill a large part of an upper-floor view. Footprint
    // UVs are in metres. Use the existing bitumen scan for the roof felt.
    if (membrane) {
      block.roofMat.map = membrane;
      block.roofMat.color.setScalar(4.4);
      block.roofMat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
          vec2 roof=vMapUv/5.;
          float joint=abs(fract(vMapUv.y*.78)-.5);
          float seam=1.-smoothstep(.009,.02+fwidth(joint),joint);
          diffuseColor.rgb*=texture2D(map,roof).rgb*(1.-.32*seam);
        `,
        );
      };
    }
    // The observer stays within the apartment. Batch the whole block once
    // and skip trim on sides that stay out of sight as they move around.
    const near: Tile = { bounds, lots: block.tiles.flatMap((tile) => tile.lots) };
    detailed.add(near);
    const { shell, fronts } = block.build(near);
    group.add(shell);
    const plain: Front[] = [];
    const ornate: Front[] = [];
    for (const f of fronts) {
      const dx = x - f.x,
        dz = z - f.z;
      const nx = Math.sin(f.yaw),
        nz = Math.cos(f.yaw);
      const depth = dx * nx + dz * nz;
      if (depth < -8) continue;
      const side = Math.max(0, Math.abs(dx * nz - dz * nx) - f.width / 2);
      if (Math.hypot(depth, side) < trim) ornate.push(f);
      else plain.push(f);
    }
    if (plain.length) group.add(elevation(plain, paint, false));
    if (ornate.length) group.add(elevation(ornate, paint, true, stoops(city.ground)));
  }

  // Give the skyline the full roof survey for HVAC and antennas, while
  // suppressing the proxy walls and roofs where the street meshes take over.
  const skyline = horizon([far, ...detailed], group, { value: Number(quality === 'High') });
  skyline.update(new T.Vector2(x, z), detailed);
  return {
    group,
    dispose() {
      // Facade materials and their textures belong to the street scene.
      release(group);
      roof?.dispose();
      skyline.dispose();
    },
  };
}
