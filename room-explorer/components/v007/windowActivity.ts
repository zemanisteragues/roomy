import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';
import type { City } from '../../lib/v006/city';
import type { BostonTraffic } from '../../lib/v006/traffic';
import type { Quality } from '../../lib/v007/preferences';
import { atmosphere } from '../../lib/v006/atmosphere';
import { animateCrowd, buildCrowd } from '../v003/Pedestrians';
import { makeFleet } from '../v003/Traffic';
import { instances } from '../v003/streets/geometry';
import { bench } from '../v005/campus/ground/planting';
import { lantern } from '../v006/ground/garden';
import { halos, lanternMaterial, pools } from '../v006/ground/lamps';

const ranges = {
  Low: { fixtures: 44, drivers: 62, walkers: 0 },
  Medium: { fixtures: 69, drivers: 96, walkers: 62 },
  High: { fixtures: 92, drivers: 145, walkers: 91 },
};

// High already repacks the visible walkers. On Medium, the standard mesh
// stores each actor's triangles together, starting with the torso. Skip
// skinning the unused end of the pool without rewriting the index buffer.
function limitCrowd({ actors, mesh }: ReturnType<typeof buildCrowd>) {
  const { geometry, skeleton } = mesh;
  const index = geometry.index!;
  const joints = geometry.attributes.skinIndex;
  let next = 0;
  const starts = actors.map(({ body }) => {
    const joint = skeleton.bones.indexOf(body);
    while (next < index.count && joints.getX(index.getX(next)) < joint) next += 3;
    return next;
  });
  return () => {
    let end = actors.length;
    while (end && !actors[end - 1].path) end--;
    geometry.setDrawRange(0, starts[end] ?? index.count);
  };
}

export function windowActivity(j: Journey, city: City, x: number, z: number, quality: Quality) {
  const group = new T.Group();
  group.name = 'Boston street life';
  const range = ranges[quality];
  const pavement = city.pavement ?? city.ground;
  const fixtures = (city.trees ?? []).filter(
    (f) => (f.kind === 'lamp' || f.kind === 'bench') && (f.x - x) ** 2 + (f.z - z) ** 2 < range.fixtures ** 2,
  );
  // The street mask already contains the contact shadows for these fixtures.
  const posts = instances(lantern(), lanternMaterial(), fixtures.length);
  const seats = instances(bench(), new T.MeshLambertMaterial({ vertexColors: true }), fixtures.length);
  for (const f of fixtures) {
    const y = f.level ?? pavement(f.x, f.z);
    if (f.kind === 'lamp') posts.at(f.x, y, f.z, f.yaw);
    else seats.at(f.x, y - 0.018, f.z, f.yaw);
  }
  if (seats.mesh.count) group.add(seats.mesh);
  const glow = halos(posts.mesh);
  glow.count = posts.mesh.count;
  const spill = glow.count && quality !== 'Low' ? pools(pavement) : null;
  if (glow.count) group.add(posts.mesh, glow);
  if (spill) group.add(spill.mesh);
  let lit = false;

  const traffic = j.traffic as BostonTraffic;
  const fleet = traffic && makeFleet(false, true, true);
  // A parked player car keeps its street position when the owner goes inside.
  const parked = j.parked ? [{ x: j.parked.p[0], z: j.parked.p[1], yaw: -j.parked.yaw, variant: 5 }] : [];
  const routes = traffic?.walkers?.routes;
  const crowd = routes && range.walkers ? buildCrowd(true, { quality }) : null;
  const trim = crowd && quality === 'Medium' ? limitCrowd(crowd) : null;
  // The window caches sunlight shadows. Only static fixtures belong in that
  // map. Tyre and foot contact patches move with the actors on each redraw.
  if (fleet) {
    for (const mesh of fleet.root.children) mesh.castShadow = false;
    group.add(fleet.root);
  }
  if (crowd) {
    const walkers = new T.Group();
    // Match the sidewalk offset used by the street's Pedestrians component.
    walkers.position.y = -0.136;
    crowd.mesh.castShadow = false;
    walkers.add(crowd.mesh, crowd.shade);
    group.add(walkers);
  }

  const frustum = new T.Frustum();
  const vp = new T.Matrix4();
  const sphere = new T.Sphere();
  function update(camera: T.PerspectiveCamera) {
    const lightsOn = atmosphere.night.value + atmosphere.dusk.value > 0.001;
    glow.visible = lightsOn;
    if (spill) {
      spill.mesh.visible = lightsOn;
      if (lightsOn && !lit) spill.update(posts.mesh, x, z);
      lit = lightsOn;
    }
    if (!fleet) return;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const seen = (u: number, v: number, radius: number, extent: number) => {
      if ((u - camera.position.x) ** 2 + (v - camera.position.z) ** 2 > radius ** 2) return false;
      sphere.center.set(u, city.ground(u, v) + 1, v);
      sphere.radius = extent;
      return frustum.intersectsSphere(sphere);
    };
    // Only the ground-level street network is present in this view.
    const cars = traffic.cars.filter(
      (car) => !car.elevated && seen(car.x, car.z, range.drivers, car.length * 0.5 + 1),
    );
    fleet.city(camera, parked, cars, city.ground, undefined, traffic.time);
    if (!crowd) return;
    const visible = routes.filter((path) => {
      const p = path.at(traffic.time);
      return seen(p.x, p.z, range.walkers, 1.7);
    });
    crowd.mesh.visible = crowd.shade.visible = visible.length > 0;
    if (visible.length) {
      animateCrowd(crowd, traffic.time, visible, camera.position, pavement);
      trim?.();
    }
  }

  function dispose() {
    fleet?.dispose();
    crowd?.dispose();
    for (const mesh of [seats.mesh, posts.mesh, glow]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    spill?.mesh.geometry.dispose();
    spill?.mesh.material.dispose();
    group.clear();
  }
  return { group, update, dispose };
}
