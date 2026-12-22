import * as T from 'three';
import type { Entry } from '../../../lib/v004/site';
import { Batch, Facade } from '../../v002/buildings/batch';
import { finish } from '../../v003/buildings/block';
import type { Paint } from '../../v003/buildings/materials';

const limestone = 0xcebca3,
  brass = 0xcca465,
  iron = 0x1d2827;
const sides = [-1, 1];

function numberPlaque(e: Entry) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 196;
  const ctx = canvas.getContext('2d')!;
  const house = e.kind === 'house';
  ctx.font = 'bold 173px Georgia,serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8dc9b';
  ctx.fillText(e.number, 384, 105, 695);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const mesh = new T.Mesh(new T.PlaneGeometry(1.065, 0.273), mat);
  const offset = house ? 0.346 : 1.498;
  mesh.position.set(e.x + offset * Math.sin(e.yaw), house ? 3.161 : 3.239, e.z + offset * Math.cos(e.yaw));
  mesh.rotation.y = e.yaw;
  return mesh;
}

// One smoked glass texture per entrance. Only the two leading panes
// carry a gold-leaf street number, so the seals stay whole as they part.
function doorGlass(e: Entry) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1344;
  const c = canvas.getContext('2d')!;
  const wall = c.createLinearGradient(0, 0, 0, canvas.height);
  wall.addColorStop(0, '#2a2321');
  wall.addColorStop(0.24, '#554b41');
  wall.addColorStop(0.68, '#212824');
  wall.addColorStop(1, '#696254');
  c.fillStyle = wall;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.translate(384, 454);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = 'bold 50px Georgia,serif';
  c.strokeStyle = c.fillStyle = '#ffdf9f';
  for (const r of [87, 80]) {
    c.lineWidth = r === 87 ? 3 : 1.5;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
  }
  c.fillText(e.number, 0, 4, 122);
  for (const side of sides) {
    c.beginPath();
    c.moveTo(0, side * 41);
    c.lineTo(7, side * 50);
    c.lineTo(0, side * 59);
    c.lineTo(-7, side * 50);
    c.fill();
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return new T.MeshStandardMaterial({
    map: tex,
    metalness: 0.51,
    roughness: 0.16,
    envMapIntensity: 0.66,
  });
}

// A full leaf would emerge through the next storefront. Two parallel
// tracks let each pair stack behind a 62 cm stone jamb. The inner track
// clears the live interior at local z=.08, including at an angled bay.
function slidingDoors(e: Entry, paint: Paint, color: number, glass?: T.MeshStandardMaterial) {
  const frame = new T.Group();
  frame.position.set(e.x, 0, e.z);
  frame.rotation.y = e.yaw;
  const panels = [];
  for (const side of sides) {
    for (const leading of [false, true]) {
      const batch = new Batch();
      const f = new Facade(batch, 0, 0, 0);
      const width = leading ? 0.468 : 0.5;
      f.box(color, 0, 1.382, 0, width, 2.36, 0.046);
      f.box(brass, 0, 0.296, 0.026, width - 0.038, 0.115, 0.011, 'brass');
      if (glass) {
        for (const edge of sides) {
          f.box(brass, edge * 0.191, 1.446, 0.03, 0.012, 2.036, 0.014, 'brass');
          f.box(brass, 0, 1.446 + edge * 1.01, 0.031, 0.38, 0.015, 0.015, 'brass');
        }
      } else {
        f.box(0xd2bb93, 0, 1.773, 0.028, 0.378, 1.295, 0.017, 'window');
        f.box(iron, 0, 0.727, 0.032, 0.377, 0.62, 0.026);
        f.box(color, 0, 0.727, 0.046, 0.32, 0.545, 0.021);
        f.box(color, 0, 1.755, 0.044, 0.39, 0.052, 0.024);
      }
      if (leading) {
        f.box(0x101918, -side * 0.229, 1.382, 0.024, 0.01, 2.356, 0.009);
        const handle = -side * 0.131;
        for (const end of sides) {
          const y = 1.306 + end * 0.234;
          f.box(brass, handle, y, 0.041, 0.062, 0.071, 0.019, 'brass');
          f.box(brass, handle, y, 0.064, 0.027, 0.026, 0.054, 'brass');
        }
        f.box(brass, handle, 1.306, 0.086, 0.033, 0.588, 0.032, 'brass');
      }
      const panel = finish(batch, paint);
      if (glass) {
        const geometry = new T.PlaneGeometry(0.38, 2.02);
        const uv = geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + Number(leading)) / 2);
        const pane = new T.Mesh(geometry, glass);
        pane.position.set(0, 1.446, 0.027);
        panel.add(pane);
      }
      const closed = side * (leading ? 0.234 : 0.69);
      panel.position.set(closed, 0, leading ? 0.198 : 0.113);
      frame.add(panel);
      panels.push({ panel, closed, travel: side * 1.19 - closed });
    }
  }
  return { frame, panels };
}

// A brass number on the awning remains visible above the street even
// when walking with the map and on-screen markers hidden.
export function entrances(entries: Entry[], paint: Paint) {
  const batch = new Batch();
  const group = new T.Group();
  const decorations: (T.MeshBasicMaterial | T.MeshStandardMaterial)[] = [];
  const doors = new Map<string, ReturnType<typeof slidingDoors>['panels']>();
  for (const e of entries) {
    const house = e.kind === 'house';
    const color = house ? 0x214136 : 0x172524;
    const plaque = numberPlaque(e);
    const glass = house ? undefined : doorGlass(e);
    const { frame, panels } = slidingDoors(e, paint, color, glass);
    doors.set(e.buildingId, panels);
    decorations.push(plaque.material);
    if (glass) decorations.push(glass);
    group.add(plaque, frame);

    // Clear opening x = ±0.92, y = 0.204 to 2.56. Keep the rear plate
    // recessed behind the interior view, including when viewed obliquely.
    const f = new Facade(batch, e.x, e.z, e.yaw);
    f.box(iron, 0, 1.594, 0.012, 2.04, 2.951, 0.086);
    f.box(brass, 0, 0.173, 0.183, 2.36, 0.062, 0.39, 'brass');
    f.box(iron, 0, 2.585, 0.16, 2.05, 0.05, 0.297);
    f.box(brass, 0, 2.572, 0.313, 1.85, 0.019, 0.018, 'brass');
    f.box(0xd9b172, 0, 2.78, 0.117, 1.883, 0.361, 0.045, 'window');
    for (let i = -2; i <= 2; i++) f.box(color, 0.324 * i, 2.782, 0.151, 0.041, 0.389, 0.049);

    for (const s of sides) {
      f.box(limestone, s * 1.278, 1.736, 0.145, 0.524, 3.224, 0.4);
      f.box(limestone, s * 1.278, 0.372, 0.164, 0.56, 0.483, 0.433);
      f.box(iron, s * 0.974, 1.594, 0.175, 0.108, 2.951, 0.313);
      f.box(brass, s * 0.981, 1.63, 0.341, 0.041, 2.956, 0.041, 'brass');
      f.box(iron, s * 1.266, 1.921, 0.362, 0.206, 0.714, 0.11);
      f.box(0xffdaa8, s * 1.266, 1.921, 0.424, 0.131, 0.556, 0.089, 'light');
      for (const v of sides) f.box(brass, s * 1.266, 1.921 + v * 0.227, 0.471, 0.17, 0.022, 0.035, 'brass');
    }
    if (house) {
      f.box(color, 0, 3.16, 0.21, 2.173, 0.403, 0.258);
      f.box(limestone, 0, 3.476, 0.182, 3.255, 0.238, 0.526);
      f.box(iron, 0, 3.621, 0.212, 3.394, 0.071, 0.617);
      f.box(brass, 0, 3.383, 0.453, 3.183, 0.035, 0.053, 'brass');
    } else {
      f.box(color, 0, 3.245, 0.719, 3.2, 0.484, 1.542);
      for (const y of [3.045, 3.432]) f.box(brass, 0, y, 1.492, 3.228, 0.026, 0.035, 'brass');
      for (const s of sides) {
        f.box(brass, s * 1.049, 3.242, 1.494, 0.758, 0.022, 0.042, 'brass');
        f.box(brass, s * 1.416, 3.684, 0.622, 0.035, 0.041, 1.245, 'brass', 0, 0.339);
        f.box(0xffdfb8, s * 0.691, 2.997, 0.862, 0.964, 0.036, 0.071, 'light');
      }
    }
  }
  group.add(finish(batch, paint));
  return { group, decorations, doors };
}
