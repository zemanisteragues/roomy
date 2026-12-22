import type { Building, Entry } from '../../../lib/v005/site';
import type { Height } from '../../../lib/v006/terrain';
import type { Front, GroundFloor } from '../../v005/buildings/footprints';
import type { Facade } from '../../v002/buildings/batch';

const shoppingStreets =
  /\b(Newbury|Boylston|Tremont|Washington|Stuart|Hanover|Congress|Massachusetts|Summer|Winter|School|Federal|Franklin|Essex|Charles|Cambridge|Broadway)\b/i;

// The shared front doors have a 14 cm sill above their object origin.
export function threshold(entry: Entry, ground: Height) {
  return ground(entry.x, entry.z) - 0.14;
}

// Non-listing brownstones keep level floor courses along a sloping block.
// Join a raised threshold to the sidewalk with stone steps and an iron rail.
// Use a window instead if the threshold is underground or too high to reach.
export function stoops(ground: Height) {
  return (f: Facade, wall: Front, x: number, detail: boolean) => {
    const c = Math.cos(wall.yaw),
      s = Math.sin(wall.yaw);
    const level = 0.14;
    const rise = wall.floor! + level - ground(wall.x + x * c + 0.7 * s, wall.z - x * s + 0.7 * c);
    if (rise < -0.32 || rise > 1.6) return false;
    if (rise < 0.055) return true;
    const count = Math.ceil(rise / 0.185);
    const tread = Math.min(0.265, 1.45 / count);
    const step = rise / count;
    const width = 1.72;
    const bottom = level - rise - 0.29;
    const length = 0.32 + tread * count;
    if (!detail) {
      f.box(wall.stone, x, (level + bottom) / 2, length / 2, width, level - bottom, length);
      return true;
    }
    for (let i = 0; i < count; i++) {
      const depth = 0.32 + tread * (i + 1);
      const top = level - i * step;
      const start = i ? 0.32 + tread * i : 0;
      f.box(wall.stone, x, (top + bottom) / 2, (depth + start) / 2, width, top - bottom, depth - start);
      f.box(0xc6b9a4, x, top - 0.024, depth - 0.023, width + 0.05, 0.053, 0.106);
    }
    if (count < 3) return true;
    const iron = 0x252d2a;
    for (const side of [-1, 1]) {
      const dx = x + side * (width / 2 - 0.07);
      for (let i = 0; i < count; i++)
        f.box(iron, dx, level + 0.41 - i * step, 0.32 + tread * (i + 0.5), 0.043, 0.86, 0.043);
      f.box(
        iron,
        dx,
        level + 0.835 - (step * (count - 1)) / 2,
        0.32 + (tread * count) / 2,
        0.072,
        0.057,
        Math.hypot(tread * count, rise),
        'trim',
        0,
        Math.atan2(step, tread),
      );
    }
    return true;
  };
}

export function survey(ground: Height) {
  return (building: Building, entry?: Entry): GroundFloor => {
    const { path, address } = building;
    let total = 0,
      perimeter = 0,
      maximum = -Infinity,
      minimum = Infinity;
    // Weight observations by wall length. A round bay can have more
    // vertices than all four sides of the main building together.
    for (let i = 0; i < path.length; i++) {
      const [x, z] = path[i],
        [u, v] = path[(i + 1) % path.length];
      const length = Math.hypot(u - x, v - z);
      const count = Math.max(1, Math.ceil(length / 4));
      for (let k = 0; k < count; k++) {
        const t = k / count;
        const y = ground(x + (u - x) * t, z + (v - z) * t);
        minimum = Math.min(minimum, y);
        maximum = Math.max(maximum, y);
        total += (y * length) / count;
      }
      perimeter += length;
    }
    const mean = perimeter ? total / perimeter : minimum;
    const floor = entry ? threshold(entry, ground) : mean - 0.14;
    return {
      floor,
      bottom: Math.min(minimum, floor) - 1.25,
      // A few long sheds span a greater rise than their surveyed height.
      // Keep the roof above the uphill wall without moving the doorway.
      minHeight: maximum - floor + 0.85,
      shops: shoppingStreets.test(address ?? '') || building.height > 34,
    };
  };
}
