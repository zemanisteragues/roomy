import type { Point } from '../navigation';

// All distances in the occupancy test are CSS pixels. Recalculate at every
// zoom level so separate buildings gradually detach from a shared pin.
export function atlasLayout(
  center: Point,
  unit: number,
  width: number,
  height: number,
  player: Point,
  homes: { id: string; door: Point }[],
  others: Point[],
  stops: { name: string; pos: Point }[],
  districts: [string, number, number][],
) {
  const px = ([x, y]: Point): Point => [
    (x - center[0]) / unit + width / 2,
    (y - center[1]) / unit + height / 2,
  ];
  const small = width < 600;
  const used: [number, number, number, number][] = [
    [60, 26, 62, 29],
    [width - 28, height - 91, 34, 88],
    [66, height - 15, 66, 19],
  ];
  if (!small) used.push([width - 44, 33, 48, 29]);
  const fits = (x: number, y: number, rx: number, ry: number) =>
    x > rx &&
    x + rx < width &&
    y > ry &&
    y + ry < height &&
    used.every(([a, b, w, h]) => Math.abs(x - a) >= w + rx || Math.abs(y - b) >= h + ry);
  const [a, b] = px(player);
  used.push([a, b, 19, 19]);
  for (const p of others) used.push([...px(p), 14, 14]);

  const pins: { id: string; door: Point; x: number; y: number; lift: number; ids: string[] }[] = [];
  for (const { id, door } of homes) {
    const [x, y] = px(door);
    // Keep the full player arrow visible, even when standing at the front door.
    const lift = Math.abs(x - a) < 32 && Math.abs(y - 19 - b) < 33 ? Math.ceil(y + 15 - b) : 0;
    const cy = y - 19 - lift;
    const cluster = pins.find((p) => Math.hypot(p.x - x, p.y - cy) < 40);
    if (cluster) cluster.ids.push(id);
    else {
      pins.push({ id, door, x, y: cy, lift, ids: [id] });
      used.push([x, cy, 20, 20]);
    }
  }
  const places = stops.flatMap((s) => {
    const [x, y] = px(s.pos);
    if (!fits(x, y, 14, 14)) return [];
    used.push([x, y, 14, 14]);
    return [{ name: s.name, x, y, dy: 0 }];
  });
  const labeled = new Set<string>();
  for (const place of places) {
    const { x, y, name } = place;
    const rx = name.length * 3.7 + 6;
    for (const dy of [-24, 24]) {
      if (!fits(x, y + dy, rx, 9)) continue;
      used.push([x, y + dy, rx, 9]);
      place.dy = dy + 4;
      labeled.add(name.toUpperCase());
      break;
    }
  }
  const names = districts.filter(([name, x, y]) => {
    const [u, v] = px([x, y]);
    const rx = name.length * 4.5 + 4;
    if (labeled.has(name) || !fits(u, v - 4, rx, 10)) return false;
    used.push([u, v - 4, rx, 10]);
    return true;
  });
  return { pins, places, names };
}
