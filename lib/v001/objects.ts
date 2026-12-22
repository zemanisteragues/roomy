import type { Plan, RoomObject } from './types';

// Hide the contents of a table with it. Restoring an individual object
// also brings back the surface it rests on.
export function toggleObject(plan: Plan, hidden: string[], id: string) {
  const item = plan.objects.find((o) => o.id === id);
  if (!item) return hidden;
  if (hidden.includes(id))
    return hidden.filter(
      (name) =>
        name !== id && name !== item.support && plan.objects.find((o) => o.id === name)?.support !== id,
    );
  return [...new Set([...hidden, id, ...plan.objects.filter((o) => o.support === id).map((o) => o.id)])];
}

export function aim(item: RoomObject, eye: { x: number; z: number; yaw: number; pitch: number }) {
  const dx = item.x - eye.x,
    dz = item.z - eye.z;
  const y = item.style === 'pendant' ? 3.06 - item.height * 0.76 : (item.base ?? 0) + item.height * 0.58;
  eye.yaw = Math.atan2(dx, -dz);
  eye.pitch = Math.min(1.32, Math.max(item.arc ? -0.36 : -0.91, Math.atan2(y - 1.5, Math.hypot(dx, dz))));
}
