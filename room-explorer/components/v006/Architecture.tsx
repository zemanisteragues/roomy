'use client';

import { memo, useMemo, useEffect, useContext, useLayoutEffect } from 'react';
import { WindowContext } from '../v007/windowResources';
import { useFrame, useLoader } from '@react-three/fiber';
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { Journey } from '../../lib/v005/journey';
import type { Entry } from '../../lib/v005/site';
import type { City } from '../../lib/v006/city';
import { preferences } from '../../lib/v007/preferences';
import { release } from '../v003/buildings/block';
import { district, type Tile } from '../v005/buildings/footprints';
import { makePaint } from '../v005/buildings/materials';
import { entrances } from '../v005/buildings/entrances';
import { elevation } from '../v005/buildings/elevations';
import { buildLandmarks, custom } from '../v005/campus/architecture/landmarks';
import { survey, threshold, stoops } from './architecture/foundations';
import { horizon } from './architecture/horizon';
import { lightWindows } from './architecture/windows';
import { detailedFacades } from './architecture/facades';
import { rooflines, roofPart } from './architecture/landmarks';

const bricks = ['diff', 'nor_gl', 'arm'].map((k) => '/v003/buildings/brick_wall_006_' + k + '_1k.jpg');
const rooms = ['comfy_cafe', 'phone_shop'].map((k) => '/v003/buildings/' + k + '_1k.hdr');
type Props = { city: City; entries: Entry[]; j: Journey };
type Paint = ReturnType<typeof makePaint>;
type Block = ReturnType<ReturnType<typeof district>['build']> & {
  simplified?: T.Group;
  detailed?: T.Group;
};

// Separate entry and exit distances (metres) prevent trim and masonry from
// flickering when the player reverses at the edge of a block.
const ranges = {
  v006: { shell: 143, shellExit: 152, detail: 37, detailExit: 43, keepDetail: 77, keep: 205, doors: 170 },
  Low: { shell: 98, shellExit: 113, detail: 22, detailExit: 30, keepDetail: 47, keep: 150, doors: 120 },
  Medium: { shell: 149, shellExit: 165, detail: 40, detailExit: 51, keepDetail: 77, keep: 205, doors: 170 },
  High: { shell: 194, shellExit: 211, detail: 65, detailExit: 77, keepDetail: 99, keep: 251, doors: 218 },
};

export function architecture(
  city: City,
  entries: Entry[],
  paint: Paint,
  facadeQuality = city.v007 ? { value: 0 } : undefined,
) {
  const group = new T.Group();
  const groundFloor = survey(city.ground);
  const stoop = stoops(city.ground);
  const { tiles, build, roofMat } = district(
    city.buildings.filter((b) => !custom(b) && !roofPart(b)),
    entries,
    paint,
    groundFloor,
    city.v007 ? city.region : undefined,
  );
  const skyline = horizon(tiles, group, facadeQuality);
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
  const priority = new Map<Tile, number>();
  const rankedAt = here.clone();
  let rankedYaw = NaN;
  let pending = false;
  let previous: keyof typeof ranges | undefined;

  function evict(tile: Tile, block: Block) {
    group.remove(block.shell);
    release(block.shell);
    resident.delete(tile);
  }

  function update(x: number, z: number, quality = preferences.quality, yaw = 0) {
    const preset = city.v007 ? quality : 'v006';
    if (facadeQuality) facadeQuality.value = Number(preset === 'High');
    const range = ranges[preset];
    const changed = preset !== previous;
    previous = preset;
    const distance = Math.abs(here.x - x) + Math.abs(here.y - z);
    if (!pending && !changed && distance < 1.5) return;
    here.set(x, z);
    // Reuse the nearby set for the next 64 m. Its margin includes the
    // full retention radius, so even a U-turn never drops a visible block.
    if (changed || here.distanceToSquared(centre) > 64 ** 2) {
      centre.copy(here);
      for (const [tile, block] of resident)
        if (tile.bounds.distanceToPoint(here) > range.keep) evict(tile, block);
      nearby = tiles.filter(({ bounds }) => bounds.distanceToPoint(here) <= range.keep + 64);
      if (city.v008) rankedAt.set(Infinity, Infinity);
      else if (city.v007)
        nearby.sort((a, b) => a.bounds.distanceToPoint(here) - b.bounds.distanceToPoint(here));
    }
    // Static distance order becomes stale at speed. Resolve the nearest
    // facades first, then favour oncoming blocks down the camera axis.
    // A backward glance reorders unfinished work without losing any shells.
    if (city.v008 && (rankedAt.distanceToSquared(here) > 8 ** 2 || Math.cos(yaw - rankedYaw) < 0.93)) {
      rankedAt.copy(here);
      rankedYaw = yaw;
      const fx = Math.sin(yaw),
        fz = -Math.cos(yaw);
      priority.clear();
      for (const tile of nearby) {
        const { min, max } = tile.bounds;
        const dx = (min.x + max.x) * 0.5 - x,
          dz = (min.y + max.y) * 0.5 - z;
        const facing = (fx * dx + fz * dz) / Math.max(1, Math.hypot(dx, dz));
        const d = tile.bounds.distanceToPoint(here);
        priority.set(tile, d + Math.min(40, Math.max(0, d - 12) * 0.6) * (1 - facing));
      }
      nearby.sort((a, b) => priority.get(a)! - priority.get(b)!);
    }
    for (const { entry, group } of doors) group.visible = Math.hypot(entry.x - x, entry.z - z) < range.doors;
    for (const { group, bounds } of campus.sections)
      group.visible =
        x > bounds.min.x - 1150 &&
        x < bounds.max.x + 1150 &&
        z > bounds.min.z - 1150 &&
        z < bounds.max.z + 1150;
    near.clear();
    // Spread coincident detail transitions across successive frames. The
    // old silhouette stays visible until its replacement is ready. Even
    // after a jump v008 spends one build per frame outside the immediate
    // door and shadow radius. Distant proxies fill the remaining blocks.
    let built = false;
    pending = false;
    for (const tile of nearby) {
      const dist = tile.bounds.distanceToPoint(here);
      let block = resident.get(tile);
      // A stable offset staggers neighbouring blocks along a straight
      // street. Hysteresis keeps both thresholds quiet while reversing.
      const offset = city.v007 ? tile.lots[0].seed % 11 : 0;
      const shellRange = block?.shell.visible ? range.shellExit : range.shell;
      if (dist > shellRange + offset) {
        if (!block) continue;
        block.shell.visible = false;
        if (dist > range.keep) evict(tile, block);
        continue;
      }
      const radius = block?.detailed?.visible ? range.detailExit : range.detail;
      const detail = dist < radius + offset * 0.5;
      const level = detail ? 'detailed' : 'simplified';
      // After fast travel keep the skyline on screen while the outer
      // blocks stream in. Do not build a whole district in a single tick.
      const defer = city.v008 ? dist > 12 : distance < 12 ? dist > 26 : city.v007 && dist > 68;
      if (!block?.[level] && built && defer) {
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
        if (dist > range.keepDetail) {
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
      skyline.dispose();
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
  const facadeQuality = useMemo(() => (city.v007 ? { value: 0 } : undefined), [city.v007]);
  const paint = useMemo(() => {
    const materials = lightWindows(makePaint(maps, street, interiors, true));
    return facadeQuality ? detailedFacades(materials, facadeQuality) : materials;
  }, [maps, street, interiors, facadeQuality]);
  const windows = useContext(WindowContext);
  useLayoutEffect(() => {
    if (!windows || !city.v007) return;
    windows.paint = paint;
    windows.reflections = street;
    return () => {
      windows.paint = undefined;
      windows.reflections = undefined;
    };
  }, [windows, city, paint, street]);
  const model = useMemo(
    () => architecture(city, entries, paint, facadeQuality),
    [city, entries, paint, facadeQuality],
  );
  useEffect(() => model.dispose, [model]);
  useEffect(
    () => () => {
      paint.text.map?.dispose();
      for (const mat of Object.values(paint)) mat.dispose();
    },
    [paint],
  );
  const forward = useMemo(() => new T.Vector3(), []);
  useFrame(({ camera }) => {
    // The street can be visible through the door during the transition.
    // Keep the outdoor view resident while the camera uses lift coordinates.
    if (j.inside) {
      if (facadeQuality) facadeQuality.value = Number(preferences.quality === 'High');
      return;
    }
    if (city.v008) {
      forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      model.update(...j.pos, preferences.quality, Math.atan2(forward.x, -forward.z));
    } else model.update(...j.pos);
    model.animate(j.home.buildingId, j.doorOpen);
  });
  return <primitive object={model.group} dispose={null} />;
}

export default memo(Architecture);
