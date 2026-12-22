import * as T from 'three';
import type { Journey } from '../../../lib/v005/journey';

const { clamp, smoothstep } = T.MathUtils;

// Bend each knee in its animated plane to reach the slope. Tilting the
// whole character instead would put their weight downhill of both boots.
export function legs(actor: T.Object3D) {
  const pair = ['Left', 'Right'].map((side) => ({
    thigh: actor.getObjectByName(side + 'UpLeg')!,
    shin: actor.getObjectByName(side + 'Leg')!,
    foot: actor.getObjectByName(side + 'Foot')!,
    hip: new T.Vector3(),
    knee: new T.Vector3(),
    ankle: new T.Vector3(),
    orientation: new T.Quaternion(),
    rise: 0,
    upper: 0,
    lower: 0,
  }));
  const parent = new T.Quaternion(),
    turn = new T.Quaternion();
  const u = new T.Vector3(),
    v = new T.Vector3(),
    axis = new T.Vector3(),
    bend = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);
  function align(joint: T.Object3D, from: T.Vector3, to: T.Vector3) {
    joint.parent!.getWorldQuaternion(parent);
    turn.setFromUnitVectors(from.normalize(), to.normalize());
    joint.quaternion.premultiply(parent).premultiply(turn).premultiply(parent.invert());
  }
  function plant(j: Journey, root: T.Group) {
    let drop = 0;
    for (const leg of pair) {
      const { hip, knee, ankle } = leg;
      leg.thigh.getWorldPosition(hip);
      leg.shin.getWorldPosition(knee);
      leg.foot.getWorldPosition(ankle);
      leg.foot.getWorldQuaternion(leg.orientation);
      leg.upper = hip.distanceTo(knee);
      leg.lower = knee.distanceTo(ankle);
      const { x, z } = ankle;
      const contact = 1 - smoothstep(ankle.y - root.position.y, 0.21, 0.45);
      const dx = (j.ground(x + 0.12, z) - j.ground(x - 0.12, z)) / 0.24;
      const dz = (j.ground(x, z + 0.12) - j.ground(x, z - 0.12)) / 0.24;
      const normal = u
        .set(-clamp(dx, -0.32, 0.32) * contact, 1, -clamp(dz, -0.32, 0.32) * contact)
        .normalize();
      leg.orientation.premultiply(turn.setFromUnitVectors(up, normal));
      leg.rise = clamp(j.ground(x, z) - root.position.y, -0.11, 0.11) * contact;
      // Both legs share a pelvis. Lower it just enough to keep the
      // downhill leg within reach without stretching either bone.
      axis.subVectors(ankle, hip);
      const reach = Math.sqrt(Math.max(0, (leg.upper + leg.lower) ** 2 - axis.x ** 2 - axis.z ** 2));
      drop = Math.min(drop, reach + axis.y + leg.rise);
    }
    for (const { thigh, shin, foot, hip, knee, ankle, upper, lower, orientation, rise } of pair) {
      // Keep the pole direction of the source clip, including during a sprint.
      axis.subVectors(ankle, hip).normalize();
      u.subVectors(knee, hip);
      bend.copy(u).addScaledVector(axis, -axis.dot(u)).normalize();
      ankle.y += rise - drop;
      const length = axis.subVectors(ankle, hip).length();
      axis.normalize();
      const along = (upper ** 2 - lower ** 2 + length ** 2) / (2 * length);
      v.copy(axis)
        .multiplyScalar(along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, upper ** 2 - along ** 2)));
      align(thigh, u, v);
      shin.getWorldPosition(knee);
      foot.getWorldPosition(u);
      align(shin, u.sub(knee), v.subVectors(ankle, knee));
      shin.getWorldQuaternion(parent);
      foot.quaternion.copy(parent.invert()).multiply(orientation);
    }
    actor.position.y += drop;
  }
  return { joints: pair.flatMap(({ thigh, shin, foot }) => [thigh, shin, foot]), plant };
}

// Keep the lowest vertex per 5 cm patch, including the curved heel and
// toe. These contacts follow the skinned soles as the ankle rolls forward.
function soles(mesh: T.SkinnedMesh) {
  const p = mesh.geometry.attributes.position;
  const cells = new Map<number, number>();
  const points = Array.from({ length: 4 }, () => ({
    sample: new T.Vector3(),
    indices: [] as number[],
    height: 0,
  }));
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0.026) continue;
    const key = Math.floor(p.getX(i) * 20) * 100 + Math.floor(p.getZ(i) * 20);
    const other = cells.get(key);
    if (other === undefined || p.getY(other) > p.getY(i)) cells.set(key, i);
  }
  for (const i of cells.values()) {
    const leg = p.getX(i) > 0 ? 0 : 2;
    points[leg + (p.getZ(i) > 0.102 ? 1 : 0)].indices.push(i);
  }
  return points;
}

export function footing(mesh: T.SkinnedMesh) {
  const points = soles(mesh);
  const vertex = new T.Vector3();
  // Fade each end of each footprint independently during the heel-to-toe
  // roll. Bake the broad ambient shadow and all four lobes into one draw.
  const segments = 8;
  const g = new T.PlaneGeometry(1, 1, segments, segments).rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position') as T.BufferAttribute;

  const layers = points.length + 1;
  const coords = new T.BufferAttribute(new Float32Array(pos.count * 3 * layers), 3).setUsage(
    T.DynamicDrawUsage,
  );
  const colors = new T.BufferAttribute(new Float32Array(pos.count * 4 * layers), 4).setUsage(
    T.DynamicDrawUsage,
  );
  const indices = Array.from(g.index!.array);
  g.setIndex(Array.from({ length: layers }, (_, k) => indices.map((i) => i + pos.count * k)).flat());
  g.setAttribute('position', coords);
  g.setAttribute('color', colors);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const mat = new T.MeshBasicMaterial({
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadow = new T.Mesh(g, mat);
  shadow.frustumCulled = false;

  function update(j: Journey, root: T.Group, actor: T.Object3D, sprint: number) {
    const { x, y, z } = root.position;
    const c = Math.cos(root.rotation.y),
      s = Math.sin(root.rotation.y);
    root.updateMatrixWorld(true);
    let min = Infinity;
    for (const pt of points) {
      pt.sample.set(0, 0, 0);
      pt.height = Infinity;
      for (const i of pt.indices) {
        mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
        pt.height = Math.min(pt.height, vertex.y - j.ground(vertex.x, vertex.z));
        pt.sample.add(vertex);
      }
      min = Math.min(min, pt.height);
      pt.sample.divideScalar(pt.indices.length);
      const dx = pt.sample.x - x,
        dz = pt.sample.z - z;
      pt.sample.set(dx * c - dz * s, 0, dz * c + dx * s);
    }
    // During a sprint both feet are briefly in the air. Preserve the
    // flight portion of the clip while limiting penetration at touchdown.
    const correction = clamp(-min - 0.002, -0.095 + 0.073 * sprint, 0.12);
    actor.position.y += correction;
    for (let layer = 0; layer < layers; layer++) {
      const foot = points[layer];
      const opacity = foot ? 0.71 * (1 - smoothstep(foot.height + correction, 0.01, 0.18)) : 0.41;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) * 2,
          v = pos.getZ(i) * 2;
        const a = foot ? foot.sample.x + u * 0.165 : u * 0.52;
        const b = foot ? foot.sample.z + v * 0.218 : v * 0.48;
        const d = layer * pos.count + i;
        const pavement = j.ground(x + c * a + s * b, z - s * a + c * b);
        coords.setXYZ(d, a, pavement - y + 0.005, b);
        colors.setW(d, opacity * Math.max(0, 1 - u * u - v * v) ** 2);
      }
    }
    colors.needsUpdate = coords.needsUpdate = true;
  }
  return { shadow, update };
}
