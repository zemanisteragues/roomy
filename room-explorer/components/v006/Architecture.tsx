'use client';

import { memo, useMemo, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { Journey } from '../../lib/v005/journey';
import type { Entry } from '../../lib/v005/site';
import type { City } from '../../lib/v006/city';
import { release } from '../v003/buildings/block';
import { district, type Tile } from '../v005/buildings/footprints';
import { makePaint } from '../v005/buildings/materials';
import { entrances } from '../v005/buildings/entrances';
import { elevation } from '../v005/buildings/elevations';
import { buildLandmarks, custom } from '../v005/campus/architecture/landmarks';
import { survey, threshold, stoops } from './architecture/foundations';
import { horizon } from './architecture/horizon';
import { lightWindows } from './architecture/windows';
import { rooflines, roofPart } from './architecture/landmarks';

const bricks = ['diff', 'nor_gl', 'arm'].map((k) => '/v003/buildings/brick_wall_006_' + k + '_1k.jpg');
const rooms = ['comfy_cafe', 'phone_shop'].map((k) => '/v003/buildings/' + k + '_1k.hdr');
type Props = { city: City; entries: Entry[]; j: Journey };
type Paint = ReturnType<typeof makePaint>;
type Block = ReturnType<ReturnType<typeof district>['build']> & {
  simplified?: T.Group;
  detailed?: T.Group;
};

export function architecture(city: City, entries: Entry[], paint: Paint) {
  const group = new T.Group();
  const groundFloor = survey(city.ground);
  const stoop = stoops(city.ground);
  const { tiles, build, roofMat } = district(
    city.buildings.filter((b) => !custom(b) && !roofPart(b)),
    entries,
    paint,
    groundFloor,
  );
  const skyline = horizon(tiles, group);
  // Keep the individual moving leaves, sign and sill together at the
  // same threshold. Several homes can share a single street entrance.
  const doors = entries.map((entry) => {
    const door = entrances([entry], paint);
    door.group.position.y = threshold(entry, city.ground);
    group.add(door.group);
    return { entry, ...door };
  });
  const campus = buildLandmarks(city.buildings.filter(custom), entries, paint, groundFloor);
  const landmarks = rooflines(city.buildings, entries, paint, groundFloor);
  group.add(campus.parent, landmarks.group);
  const resident = new Map<Tile, Block>();
  const near = new Set<Tile>();
  const here = new T.Vector2(Infinity, Infinity);
  const centre = here.clone();
  let nearby: Tile[] = [];
  let pending = false;

  function evict(tile: Tile, block: Block) {
    group.remove(block.shell);
    release(block.shell);
    resident.delete(tile);
  }

  function update(x: number, z: number) {
    const distance = Math.abs(here.x - x) + Math.abs(here.y - z);
    if (!pending && distance < 1.5) return;
    here.set(x, z);
    // Reuse the nearby set for the next 64 m. Its margin includes the
    // full retention radius, so even a U-turn never drops a visible block.
    if (here.distanceToSquared(centre) > 64 ** 2) {
      centre.copy(here);
      for (const [tile, block] of resident) if (tile.bounds.distanceToPoint(here) > 205) evict(tile, block);
      nearby = tiles.filter(({ bounds }) => bounds.distanceToPoint(here) <= 205 + 64);
    }
    for (const { entry, group } of doors) group.visible = Math.hypot(entry.x - x, entry.z - z) < 170;
    for (const { group, bounds } of campus.sections)
      group.visible =
        x > bounds.min.x - 1150 &&
        x < bounds.max.x + 1150 &&
        z > bounds.min.z - 1150 &&
        z < bounds.max.z + 1150;
    near.clear();
    // Spread coincident detail transitions across successive frames. The
    // old silhouette stays visible until its replacement is ready. Jumps
    // and close façades always resolve in the same frame.
    let built = false;
    pending = false;
    for (const tile of nearby) {
      const dist = tile.bounds.distanceToPoint(here);
      let block = resident.get(tile);
      if (dist > (block?.shell.visible ? 152 : 143)) {
        if (!block) continue;
        block.shell.visible = false;
        if (dist > 205) evict(tile, block);
        continue;
      }
      const detail = dist < (block?.detailed?.visible ? 43 : 37);
      const level = detail ? 'detailed' : 'simplified';
      if (!block?.[level] && built && distance < 12 && dist > 26) {
        if (block?.shell.visible) near.add(tile);
        pending = true;
        continue;
      }
      near.add(tile);
      if (!block) {
        block = build(tile);
        resident.set(tile, block);
        group.add(block.shell);
      }
      const { shell, fronts } = block;
      shell.visible = true;
      if (!block[level]) {
        built = true;
        const facades = elevation(fronts, paint, detail, stoop);
        // The parcel survey gives a conservative bound without iterating
        // through thousands of window, cornice and railing transforms.
        const { min, max } = tile.bounds;
        let low = Infinity,
          high = -Infinity;
        for (const lot of tile.lots) {
          low = Math.min(low, lot.grade!.bottom);
          high = Math.max(high, lot.grade!.floor + lot.top);
        }
        const sphere = new T.Box3(new T.Vector3(min.x, low, min.y), new T.Vector3(max.x, high, max.y))
          .expandByScalar(3)
          .getBoundingSphere(new T.Sphere());
        for (const mesh of facades.children) {
          if (mesh instanceof T.InstancedMesh) mesh.boundingSphere = sphere;
        }
        block[level] = facades;
        shell.add(facades);
      }
      if (block.simplified) block.simplified.visible = !detail;
      if (block.detailed) {
        block.detailed.visible = detail;
        if (dist > 77) {
          shell.remove(block.detailed);
          release(block.detailed);
          block.detailed = undefined;
        }
      }
    }
    skyline.update(here, near);
  }
  return {
    group,
    update,
    animate(active: string, t: number) {
      for (const { entry, doors: panels } of doors) {
        const amount = active === entry.buildingId ? t : 0;
        for (const { panel, closed, travel } of panels.get(entry.buildingId)!)
          panel.position.x = closed + amount * travel;
      }
    },
    dispose() {
      release(group);
      campus.dispose();
      landmarks.dispose();
      skyline.material.dispose();
      roofMat.dispose();
      for (const { decorations } of doors)
        for (const material of decorations) {
          material.map?.dispose();
          material.dispose();
        }
    },
  };
}

function Architecture({ city, entries, j }: Props) {
  const street = useLoader(HDRLoader, '/v003/reflections.hdr');
  const interiors = useLoader(HDRLoader, rooms);
  const maps = useLoader(T.TextureLoader, bricks);
  const paint = useMemo(
    () => lightWindows(makePaint(maps, street, interiors, true)),
    [maps, street, interiors],
  );
  const model = useMemo(() => architecture(city, entries, paint), [city, entries, paint]);
  useEffect(() => model.dispose, [model]);
  useEffect(
    () => () => {
      paint.text.map?.dispose();
      for (const mat of Object.values(paint)) mat.dispose();
    },
    [paint],
  );
  useFrame(() => {
    // The street can be visible through the door during the transition.
    // Keep the outdoor view resident while the camera uses lift coordinates.
    if (j.inside) return;
    model.update(...j.pos);
    model.animate(j.home.buildingId, j.doorOpen);
  });
  return <primitive object={model.group} dispose={null} />;
}

export default memo(Architecture);
