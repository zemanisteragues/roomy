import { useMemo } from 'react';
import Pedestrians, { type Stroll } from '../../v003/Pedestrians';
import { type Point } from '../../../lib/navigation';
import { length } from '../../../lib/v005/site';
import type { Journey } from '../../../lib/v005/journey';
import { walkable } from '../../../lib/v005/campus-space';
import { walks } from './ground/layout';

// Short back-and-forth circuits on the plaza, pathways and waterfront.
// Filter each side of the path against the same obstacles the player sees.
function routes() {
  const paths: Stroll[] = [];
  const squares: Point[][] = [
    [
      [181, 171],
      [185, 162],
      [192, 153],
      [206, 143],
      [212, 139],
    ],
    [
      [148, 177],
      [151, 163],
      [159, 155],
      [168, 149],
      [173, 142],
    ],
    [
      [318, -209],
      [334, -213],
      [371, -213],
    ],
    [
      [215, 132],
      [248, 131],
      [286, 134],
    ],
    [
      [-641, -576],
      [-613, -562],
      [-534, -521],
      [-467, -496],
    ],
  ];
  for (const path of [...squares, ...walks.map((w) => w.path)]) {
    let run: Point[] = [];
    function finish() {
      if (run.length < 10) {
        run = [];
        return;
      }
      const points = run,
        count = points.length - 1;
      run = [];
      const n = Math.max(1, Math.round(count / 22));
      for (let i = 0; i < n; i++) {
        const id = paths.length;
        const speed = 1.06 + ((id * 13) % 39) * 0.009;
        const start = 2 * count * ((i + 0.27 + ((id * 0.723) % 1) * 0.52) / n);
        paths.push({
          id: 'path' + id,
          speed,
          at(time) {
            const d = ((time * speed) / 2 + start) % (2 * count);
            const dir = d < count ? 1 : -1;
            const k = Math.min(count - 0.0001, dir === 1 ? d : 2 * count - d);
            const index = Math.floor(k),
              t = k - index,
              a = points[index],
              b = points[index + 1];
            const yaw = Math.atan2((b[0] - a[0]) * dir, (b[1] - a[1]) * dir);
            return {
              x: a[0] + (b[0] - a[0]) * t + 0.48 * Math.cos(yaw),
              z: a[1] + (b[1] - a[1]) * t - 0.48 * Math.sin(yaw),
              yaw,
            };
          },
        });
      }
    }
    let carry = 0;
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1],
        b = path[k],
        l = length(a, b);
      if (l < 0.05) continue;
      const dx = (b[0] - a[0]) / l,
        dz = (b[1] - a[1]) / l;
      for (; carry < l; carry += 2) {
        const x = a[0] + dx * carry,
          z = a[1] + dz * carry;
        if (walkable([x + 0.5 * dz, z - 0.5 * dx]) && walkable([x - 0.5 * dz, z + 0.5 * dx]))
          run.push([x, z]);
        else finish();
      }
      carry -= l;
    }
    finish();
  }
  return paths;
}
export default function Walkers({ j }: { j: Journey }) {
  const paths = useMemo(routes, []);
  return <Pedestrians simulation={j.traffic} ix={0} iz={0} strolls={paths} />;
}
