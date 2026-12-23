import * as T from 'three';
import type { Journey } from '../../lib/v005/journey';

// Repose from the idle clip in world space. Both hips share one fixed
// seat height and the ankles follow the ground ahead of the wooden slats.
export function posture() {
  const hip = new T.Vector3(),
    knee = new T.Vector3(),
    ankle = new T.Vector3();
  const origin = new T.Vector3(),
    vector = new T.Vector3();
  const original = new T.Quaternion(),
    parent = new T.Quaternion(),
    bend = new T.Quaternion();
  function turn(joint: T.Object3D, from: T.Vector3, to: T.Vector3) {
    joint.parent!.getWorldQuaternion(parent);
    bend.setFromUnitVectors(from.normalize(), to.normalize());
    joint.quaternion.premultiply(parent).premultiply(bend).premultiply(parent.invert());
  }
  return (j: Journey, root: T.Group, actor: T.Object3D, joints: T.Object3D[]) => {
    const yaw = root.rotation.y;
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    joints[0].getWorldPosition(hip);
    actor.position.y += root.position.y + 0.56 - hip.y;
    for (let i = 0; i < 6; i += 3) {
      const thigh = joints[i],
        shin = joints[i + 1],
        foot = joints[i + 2];
      thigh.getWorldPosition(hip);
      shin.getWorldPosition(knee);
      foot.getWorldQuaternion(original);
      const s = i ? 0.046 : -0.046;
      turn(thigh, origin.subVectors(knee, hip), vector.set(0.395 * dx + s * dz, -0.053, 0.395 * dz - s * dx));
      shin.getWorldPosition(knee);
      foot.getWorldPosition(ankle);
      const dy = j.ground(knee.x, knee.z) + 0.088 - knee.y;
      turn(shin, origin.subVectors(ankle, knee), vector.set(0.081 * dx, dy, 0.081 * dz));
      shin.getWorldQuaternion(parent);
      foot.quaternion.copy(parent.invert()).multiply(original);
    }
  };
}
