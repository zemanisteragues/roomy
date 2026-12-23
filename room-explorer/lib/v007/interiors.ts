import { Color } from 'three';
import type { Plan } from '../v001/types';
import type { FloorFinish } from '../../components/v007/floorGeometry';

export type RoomFinish = {
  floor: FloorFinish;
  paint: string;
  accent: string;
  side: number;
  treatment: 'paint' | 'panel' | 'slats' | 'brick' | 'boards';
  frame: string;
  shade: 'curtains' | 'roller' | 'transom' | 'bare';
  fabric: string;
  trim: string;
  door: string;
  paintedDoor: boolean;
  metal: string;
  light: string;
};

const blend = (a: string, b: string, fraction: number) =>
  '#' + new Color(a).lerp(new Color(b), fraction).getHexString();

// In the camera's local frame, find a solid wall behind a piece of furniture.
// Never paint a feature across a window or behind a wall of kitchen units.
function featureSide(plan: Plan, labels: string[]) {
  const [[left, back], , [right, front]] = plan.boundary;
  const occupied = new Set(plan.windows.map((w) => w.side));
  for (const label of labels) {
    const item = plan.objects.find((o) => o.label === label);
    if (!item) continue;
    const distances = [item.z - back, right - item.x, front - item.z, item.x - left];
    const side = [0, 1, 2, 3].filter((s) => !occupied.has(s)).sort((a, b) => distances[a] - distances[b])[0];
    if (side !== undefined) return side;
  }
  return [0, 1, 3, 2].find((s) => !occupied.has(s)) ?? -1;
}

// The stored swatches are measured in the source image. They already include
// shadows and light reflected off other surfaces. Lift dark walls and limit a
// window's colour cast, without whitening every surface to the same grey.
export function roomFinish(plan: Plan, name = '', homeId = ''): RoomFinish {
  const has = (label: string) => plan.objects.some((o) => o.label === label);
  const kitchen = /\bkitchen(?:ette)?\b/i.test(name) || (has('counter') && !has('sofa'));
  const bed = !kitchen && (has('bed') || /\bbedroom\b/i.test(name));
  const wood = new Color(plan.floor);
  const wall = new Color(plan.wall);
  const cool = wall.b > wall.r + 0.025;
  const darkFloor = wood.r * 0.3 + wood.g * 0.59 + wood.b * 0.11 < 0.2;
  const tile = kitchen && !has('table');
  const accent = plan.objects.find((o) => o.label === (bed ? 'bed' : 'sofa'))?.color ?? plan.rug ?? plan.wall;
  const frame = cool ? '#374148' : '#71533c';
  const trim = cool ? '#e1e7e7' : '#efe4ce';
  const paint = blend(plan.wall, cool ? '#e9f0f1' : '#fff5e6', 0.47);
  const finish: RoomFinish = {
    floor: {
      material: tile ? 'tile' : darkFloor ? 'walnut' : 'oak',
      rug: bed ? 'stripe' : darkFloor ? 'woven' : 'border',
      tint: blend(plan.floor, tile ? '#e8e6dd' : darkFloor ? '#745339' : '#dbbf96', 0.61),
    },
    paint,
    accent: blend(accent, cool ? '#415d72' : '#7d7767', 0.48),
    side: kitchen ? -1 : featureSide(plan, ['bed', 'sofa', 'desk', 'table']),
    treatment: bed ? 'slats' : has('sofa') ? 'panel' : 'paint',
    frame,
    trim,
    shade: bed ? 'roller' : kitchen ? 'bare' : 'curtains',
    fabric: blend(accent, trim, 0.5),
    paintedDoor: cool,
    door: cool ? '#dce2e0' : '#a1744d',
    metal: cool ? '#b4c2c5' : '#d6b579',
    light: cool ? '#f1f7ff' : '#ffe1b6',
  };
  // The built-in tours have authored finishes. Uploaded rooms always use
  // their own evidence, regardless of the address or the title of the home.
  switch (homeId) {
    case 'demo-daylight':
      if (name === 'Sunroom')
        return {
          ...finish,
          paint: '#e2dece',
          accent: '#75927e',
          treatment: 'boards',
          shade: 'transom',
          frame: '#e6e0d5',
          trim: '#ecebdc',
          floor: { material: 'tile', rug: 'woven', tint: '#cfb99d' },
        };
      if (name === 'Gallery')
        return {
          ...finish,
          paint: '#e1d6bc',
          accent: '#864831',
          treatment: 'paint',
          shade: 'bare',
          floor: { material: 'parquet', rug: 'border', tint: '#916849' },
        };
      return {
        ...finish,
        paint: '#d3dbdf',
        accent: '#597483',
        frame: '#deddd3',
        shade: 'curtains',
        fabric: '#faf8f4',
        floor: { material: 'oak', rug: 'border', tint: '#bd9770' },
      };
    case 'demo-harbor':
      return {
        ...finish,
        paint: plan.wall,
        accent: bed ? '#527975' : '#28575a',
        treatment: bed ? 'slats' : 'boards',
        shade: bed ? 'curtains' : 'bare',
        frame: '#29404a',
        trim: '#eee9db',
        paintedDoor: true,
        door: '#48605d',
        metal: '#c6a66f',
        floor: { material: 'parquet', rug: bed ? 'woven' : 'stripe', tint: plan.floor },
      };
    case 'demo-loft':
      return {
        ...finish,
        paint: '#e8e3da',
        accent: '#14667a',
        treatment: 'paint',
        shade: 'bare',
        frame: '#303337',
        side: featureSide(plan, ['tv', 'sofa']),
        floor: { material: 'parquet', rug: 'woven', tint: '#c4aa8d' },
      };
    case 'demo-villa':
      return {
        ...finish,
        paint: '#c9a785',
        accent: '#805334',
        treatment: 'slats',
        shade: 'bare',
        frame: '#483222',
        trim: '#795537',
        paintedDoor: false,
        door: '#74412d',
        light: '#ffdaa5',
        floor: { material: 'walnut', rug: 'border', tint: '#735341' },
      };
    case 'demo-studio':
      return {
        ...finish,
        paint: '#cccac6',
        accent: '#ac6750',
        treatment: 'brick',
        shade: 'transom',
        trim: '#414241',
        frame: '#202329',
        paintedDoor: true,
        door: '#374447',
        floor: { material: 'tile', rug: 'stripe', tint: '#a29e99' },
      };
    default:
      return finish;
  }
}
