import { useEffect, useMemo } from 'react';
import * as T from 'three';
import { useFrame } from '@react-three/fiber';
import type { TrafficSimulation } from '../../../lib/v003/traffic';

import { Parts, dark, pi, sides, steps } from './panels';

// Both pedestrian faces at a corner refer to the street parallel to the walk.
// Share the light geometry across all poles and toggle only the active lenses.
function buildSignals() {
  const hardware = new Parts();
  const merged = new Map<string, { group: Parts; on: (sim: TrafficSimulation) => boolean }>();
  const post = 0x35423c;
  function mount(
    part: Parts,
    x: number,
    z: number,
    yaw: number,
    key?: string,
    enabled?: (sim: TrafficSimulation) => boolean,
  ) {
    part.transform(x, 0, z, yaw);
    if (key && enabled) {
      const same = merged.get(key);
      if (same) same.group.pieces.push(...part.pieces);
      else merged.set(key, { group: part, on: enabled });
    } else hardware.pieces.push(...part.pieces);
  }
  for (const a of sides)
    for (const b of sides) {
      const x = a * 6.55,
        z = b * 6.55;
      const mast = a === b;
      const support = new Parts();
      support.rod(post, [0, 0.06, 0], [0, 0.46, 0], 0.172, 0.143, 12);
      support.rod(post, [0, 0.42, 0], [0, mast ? 6.44 : 3.32, 0], 0.102, 0.072, 12);
      for (const h of [0.15, 0.43, 1.4, 2.11, 2.64])
        support.rod(dark, [0, h, 0], [0, h + 0.048, 0], 0.12, 0.12, 12);
      mount(support, x, z, 0);
      for (const street of ['Newbury', 'Exeter'] as const) {
        const yaw = street === 'Newbury' ? (-a * pi) / 2 : b > 0 ? pi : 0;
        const box = new Parts(),
          walker = new Parts(),
          palm = new Parts();
        box.box(dark, [0, 2.37, 0.282], [0.472, 0.501, 0.234]);
        box.box(0x0a1013, [0, 2.37, 0.409], [0.412, 0.423, 0.029]);
        box.box(post, [0, 2.633, 0.333], [0.49, 0.035, 0.404]);
        const white = 0xf7fff4;
        walker.rod(white, [0.022, 2.507, 0.427], [0.022, 2.507, 0.446], 0.034, 0.034, 12);
        const stroke = (from: [number, number], to: [number, number], r = 0.018) =>
          walker.rod(white, [from[0], from[1], 0.435], [to[0], to[1], 0.435], r);
        stroke([0.015, 2.473], [-0.018, 2.354], 0.028);
        stroke([-0.018, 2.354], [-0.094, 2.211]);
        stroke([-0.018, 2.354], [0.062, 2.297]);
        stroke([0.062, 2.297], [0.069, 2.216]);
        stroke([0.014, 2.446], [0.095, 2.352]);
        stroke([0.014, 2.446], [-0.077, 2.424]);
        stroke([-0.077, 2.424], [-0.096, 2.364]);
        const orange = 0xff5725;
        palm.box(orange, [0, 2.337, 0.441], [0.181, 0.142, 0.015]);
        for (let finger = 0; finger < 4; finger++) {
          const h = [0.098, 0.134, 0.151, 0.125][finger];
          palm.box(orange, [(finger - 1.5) * 0.047, 2.406 + h / 2, 0.441], [0.036, h, 0.015]);
        }
        palm.box(orange, [0.104, 2.358, 0.44], [0.053, 0.134, 0.014], [0, 0, -0.61]);
        mount(box, x, z, yaw);
        mount(walker, x, z, yaw, street + 'walk', (sim) => sim.walk(street));
        mount(palm, x, z, yaw, street + 'stop', (sim) => !sim.walk(street));
      }
      if (!mast) continue;
      const street = a === 1 ? 'Exeter' : 'Newbury',
        yaw = a === 1 ? pi : pi / 2;
      const arm = new Parts();
      arm.rod(post, [0, 6.279, 0], [a * 7, 6.279, 0], 0.097, 0.058, 12);
      arm.rod(post, [0, 5.612, 0], [a * 2.03, 6.26, 0], 0.042);
      for (const offset of [a * 0.84, a * 6.55]) {
        const y = offset === a * 0.84 ? 4.044 : 5.405;
        arm.rod(post, [offset, y, 0], [offset, offset === a * 0.84 ? y + 0.04 : 6.31, 0], 0.05);
        if (offset === a * 0.84) arm.rod(post, [0, y, 0], [offset, y, 0], 0.057);
        arm.box(dark, [offset, y, 0], [0.567, 1.378, 0.175]);
        arm.box(0xd1a34a, [offset, y, 0.089], [0.541, 1.349, 0.018]);
        arm.box(0x101618, [offset, y, 0.106], [0.48, 1.292, 0.026]);
        for (const [i, aspect] of (['red', 'amber', 'green'] as const).entries()) {
          const h = y + (1 - i) * 0.408;
          arm.rod(0x20262a, [offset, h, 0.12], [offset, h, 0.169], 0.19, 0.19, 20);
          arm.rod([0x421a14, 0x392d1a, 0x103022][i], [offset, h, 0.17], [offset, h, 0.171], 0.154, 0.154, 20);
          arm.strip(
            dark,
            steps(12).map((t) =>
              [0.152, 0.344].map((d) => [offset + 0.186 * Math.cos(t * pi), h + 0.186 * Math.sin(t * pi), d]),
            ),
          );
          const light = new Parts();
          const color = [0xff2916, 0xffb014, 0x13ffc1][i];
          light.rod(color, [offset, h, 0.173], [offset, h, 0.184], 0.148, 0.148, 22);
          mount(light, x, z, yaw, street + aspect, (sim) => sim.signal(street) === aspect);
        }
      }
      mount(arm, x, z, yaw);
    }
  return {
    hardware: hardware.merge(),
    displays: Array.from(merged.values(), (d) => ({ geometry: d.group.merge(), on: d.on })),
  };
}

export default function Signals({
  simulation,
  ix,
  iz,
}: {
  simulation: TrafficSimulation;
  ix: number;
  iz: number;
}) {
  const { root, displays } = useMemo(() => {
    const { hardware, displays } = buildSignals();
    const root = new T.Group();
    const post = new T.InstancedMesh(
      hardware,
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.54,
        metalness: 0.39,
        side: T.DoubleSide,
      }),
      15,
    );
    post.castShadow = post.receiveShadow = true;
    root.add(post);
    const lights = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true });
    for (const d of displays) root.add(new T.InstancedMesh(d.geometry, lights, 15));
    return { root, displays };
  }, []);
  useEffect(() => {
    const mx = new T.Matrix4();
    const { crossX, crossZ } = simulation.grid;
    for (const child of root.children) {
      const mesh = child as T.InstancedMesh;
      mesh.count = 0;
      for (let i = ix - 1; i <= ix + 1; i++)
        for (let k = iz - 2; k <= iz + 2; k++) {
          if (Math.hypot(crossX(i) - crossX(ix), crossZ(k) - crossZ(iz)) < 255) {
            const flow = simulation.grid.direction;
            mx.makeScale(flow ? -flow(false, k) : 1, 1, flow ? flow(true, i) : 1).setPosition(
              crossX(i),
              0,
              crossZ(k),
            );
            mesh.setMatrixAt(mesh.count++, mx);
          }
        }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [root, ix, iz, simulation]);
  useFrame(() => displays.forEach((d, i) => (root.children[i + 1].visible = d.on(simulation))));
  useEffect(
    () => () => {
      for (const child of root.children) {
        const mesh = child as T.InstancedMesh<T.BufferGeometry, T.Material>;
        mesh.geometry.dispose();
        mesh.material.dispose();
        mesh.dispose();
      }
    },
    [root],
  );
  return <primitive object={root} />;
}
