import type { RoomObject } from '../../../lib/v001/types';
import { Pieces, edges, mix, tone, type Tint } from './geometry';

// Small upholstered chairs can look like armchairs to the detector. Use
// distance to the edge of a dining-height table to disambiguate the set.
export function diningTable(seat: RoomObject, objects: readonly RoomObject[]) {
  if (seat.label !== 'chair' || seat.style === 'stool' || seat.width > 0.7) return;
  let nearest: RoomObject | undefined;
  let distance = Math.min(0.72, seat.depth * 0.75 + 0.2);
  for (const table of objects) {
    if (table.label !== 'table' || table.height < 0.66 || table.height > 0.85) continue;
    const x = seat.x - table.x,
      z = seat.z - table.z;
    const c = Math.cos(table.yaw),
      s = Math.sin(table.yaw);
    const gap = Math.hypot(
      Math.max(0, Math.abs(c * x - s * z) - table.width / 2),
      Math.max(0, Math.abs(s * x + c * z) - table.depth / 2),
    );
    if (gap < distance) {
      nearest = table;
      distance = gap;
    }
  }
  return nearest;
}

function frame(p: Pieces, timber: Tint, width: number, depth: number, height: number, leg: number) {
  // Mortised aprons, eased square legs and a narrow taper towards the foot.
  const rail = Math.min(0.067, 1.25 * leg);
  for (const side of edges) {
    p.box(
      'timber',
      tone(timber, 0.71),
      [0, height - rail / 2, (side * depth) / 2],
      [width, rail, leg * 0.54],
      0.003,
    );
    p.box(
      'timber',
      tone(timber, 0.71),
      [(side * width) / 2, height - rail / 2, 0],
      [leg * 0.54, rail, depth],
      0.003,
    );
    for (const end of edges) {
      const x = (side * width) / 2,
        z = (end * depth) / 2;
      const foot = p.box('timber', timber, [x, height / 2, z], [leg, height, leg], 0.003);
      const { position, color } = foot.attributes;
      for (let i = 0; i < position.count; i++) {
        const y = position.getY(i) / height;
        const taper = Math.min(1, 0.68 + y * 0.53);
        position.setX(i, x + (position.getX(i) - x) * taper);
        position.setZ(i, z + (position.getZ(i) - z) * taper);
        const ao = y < 0.08 ? 0.55 : y > 0.86 ? 0.74 : 1;
        color.setXYZ(i, color.getX(i) * ao, color.getY(i) * ao, color.getZ(i) * ao);
      }
      p.contact(x, z, leg * 3.8, leg * 3.8, 0.47, true);
    }
  }
  p.contact(0, 0, width * 1.04, depth * 1.04, 0.29);
}

export function diningChair(p: Pieces, item: RoomObject) {
  const { width: w, height: h, depth: d } = item;
  const oak = mix(item.color, 0xac8059, 0.45);
  const y = h * 0.49,
    leg = Math.min(w * 0.094, 0.038);
  const span = w - leg * 1.4,
    front = d * 0.76;
  frame(p, oak, span, front, y, leg);
  p.box('timber', tone(oak, 0.7), [0, y, 0.04 * d], [w, 0.026, d * 0.9], 0.008);
  p.box(
    'linen',
    mix(item.color, 0xc7af8a, 0.32),
    [0, y + 0.03, 0.055 * d],
    [w * 0.96, 0.047, d * 0.84],
    0.02,
  );
  const rise = h - y,
    rake = d * 0.067;
  const tilt = -Math.atan2(rake, rise);
  for (const side of edges) {
    p.box(
      'timber',
      oak,
      [(side * span) / 2, y + rise / 2, -(front + rake) / 2],
      [leg, Math.hypot(rise, rake), leg],
      0.004,
      [tilt, 0, 0],
    );
  }
  // Cambered ladder rails. Warp both the face and the top edge along
  // the span so the lumbar curve catches a highlight on the upper bevel.
  for (const t of [0.32, 0.6, 0.87]) {
    const rail = p.box(
      'timber',
      tone(oak, 1.06),
      [0, y + t * rise, -front / 2 - rake * t],
      [span, rise * (t > 0.8 ? 0.19 : 0.145), leg * 0.59],
      0.004,
      [tilt, 0, 0],
    );
    const pos = rail.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const arch = 1 - ((2 * pos.getX(i)) / span) ** 2;
      pos.setY(i, pos.getY(i) + arch * 0.012);
      pos.setZ(i, pos.getZ(i) - arch * d * 0.043);
    }
    rail.computeVertexNormals();
  }
}

export function woodenTable(p: Pieces, item: RoomObject, objects?: readonly RoomObject[]) {
  const { width: w, depth: d, height: h } = item;
  const oak = mix(item.color, 0x996b42, 0.45);
  const top = Math.min(0.038, h * 0.08);
  const leg = Math.min(0.063, Math.min(w, d) * 0.09);
  frame(p, tone(oak, 0.83), w - leg * 2, d - leg * 2, h - top, leg);
  p.box('timber', tone(oak, 0.56), [0, h - top, 0], [w - 0.025, 0.01, d - 0.025], 0.004);
  const count = Math.max(1, Math.round(d / 0.185));
  for (let i = 0; i < count; i++) {
    p.box(
      'timber',
      tone(oak, 0.93 + p.random() * 0.14),
      [0, h - top / 2, ((i + 0.5) / count - 0.5) * d],
      [w, top, d / count],
      0.002,
    );
  }
  // A centerpiece sits on a woven runner. Keep its surface within the
  // original support height tolerance so other detected items stay grounded.
  if (h > 0.66 && objects?.some((o) => o.support === item.id && o.style === 'arrangement')) {
    const width = d * 0.39;
    p.box('linen', mix(oak, 0xada48b, 0.68), [0, h + 0.0007, 0], [w * 0.98, 0.0014, width], 0);
    for (const side of edges)
      p.box('linen', 0x665849, [0, h + 0.0016, side * width * 0.46], [w * 0.98, 0.0004, 0.003], 0);
  }
}
