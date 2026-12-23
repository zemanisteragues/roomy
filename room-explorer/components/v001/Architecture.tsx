import * as T from 'three';
import { useEffect, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import type { Plan, Opening } from '../../lib/v001/types';
import type { RoomFinish } from '../../lib/v007/interiors';
import { surface, plaster } from './surfaces';
import Floor from '../v007/floor';
import { Kitchen, type Recess } from '../v007/Kitchen';

const trim = '#614834';
const mix = (a: string, b: string, t: number) => new T.Color(a).lerp(new T.Color(b), t).getStyle();
function Block({
  x,
  y,
  z,
  w,
  h,
  d,
  color,
  shadow = true,
}: {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  shadow?: boolean;
}) {
  return (
    <mesh position={[x, y, z]} castShadow={shadow} receiveShadow>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial color={color} roughness={0.62} />
    </mesh>
  );
}

function Drapes({ height, width, color }: { height: number; width: number; color: string }) {
  const cloth = useMemo(() => {
    const mesh = new T.PlaneGeometry(width, height, 120, 10);
    const { position: p } = mesh.attributes;
    for (let i = 0; i < p.count; i++) {
      const v = p.getY(i) / height + 0.5,
        u = p.getX(i) / width;
      const t = u * 44 + Math.sin(6 * u + v * 3) * 0.52;
      p.setXYZ(
        i,
        u * width * (1.08 - 0.15 * v),
        p.getY(i) + 0.009 * Math.cos(t),
        Math.sin(t) * 0.049 + Math.cos(t * 2.1) * 0.012,
      );
    }
    mesh.computeVertexNormals();
    return mesh;
  }, [width, height]);
  return (
    <mesh geometry={cloth} receiveShadow castShadow>
      <meshStandardMaterial color={color} side={T.DoubleSide} roughness={1} />
    </mesh>
  );
}

function Glass({
  opening: o,
  photo,
  corridor,
  finish,
}: {
  opening: Opening;
  photo: string;
  corridor: boolean;
  finish?: RoomFinish;
}) {
  const image = useLoader(T.TextureLoader, photo);
  const glass = useMemo(() => {
    const [x0, y0, x1, y1] = o.uv;
    const t = image.clone();
    t.colorSpace = T.SRGBColorSpace;
    t.repeat.set(x1 - x0, y1 - y0);
    t.offset.set(x0, 1 - y1);
    t.needsUpdate = true;
    return t;
  }, [image, o]);
  useEffect(() => () => glass.dispose(), [glass]);
  const { width: w, height: h, bottom: b } = o;
  const bars = o.bars?.length ? o.bars : w > 3 ? [0.33, 0.67] : [0.5];
  const frame = corridor ? '#592e24' : (finish?.frame ?? '#332c24');
  const shade = finish?.shade ?? 'curtains';
  return (
    <group position={[o.x, 0, o.z]} rotation-y={o.yaw}>
      <mesh position={[0, b + h / 2, 0.002]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={glass} color={new T.Color(1.16, 1.16, 1.16)} />
      </mesh>
      {!corridor && (
        <>
          {[0, ...bars, 1].map((u) => (
            <Block
              key={u}
              x={w * (u - 0.5)}
              y={b + h / 2}
              z={0.037}
              w={0.051}
              h={h}
              d={0.084}
              color={frame}
            />
          ))}
          {[b, b + h].map((y) => (
            <Block key={y} x={0} y={y} z={0.038} w={w + 0.052} h={0.044} d={0.083} color={frame} />
          ))}
          <Block x={0} y={b - 0.034} z={0.061} w={w + 0.18} h={0.068} d={0.15} color={finish?.trim ?? trim} />
          {shade === 'transom' && (
            <Block x={0} y={b + h * 0.8} z={0.042} w={w} h={0.048} d={0.091} color={frame} />
          )}
          {shade === 'roller' && (
            <>
              <Block
                x={0}
                y={b + h - 0.108}
                z={0.089}
                w={w + 0.07}
                h={0.24}
                d={0.011}
                color={finish!.fabric}
              />
              <Block x={0} y={b + h - 0.233} z={0.092} w={w + 0.07} h={0.019} d={0.021} color={frame} />
              <Block
                x={0}
                y={b + h + 0.018}
                z={0.082}
                w={w + 0.12}
                h={0.097}
                d={0.133}
                color={finish!.trim}
              />
            </>
          )}
          {shade === 'curtains' && (
            <>
              <Block x={0} y={2.87} z={0.16} w={w + 0.37} h={0.027} d={0.027} color={frame} />
              {[-1, 1].map((side) => (
                <group key={side} position={[side * (w / 2 - 0.088), 1.466, 0.167]}>
                  <Drapes color={finish?.fabric ?? '#eddcc3'} height={2.8} width={Math.min(w * 0.12, 0.44)} />
                </group>
              ))}
            </>
          )}
        </>
      )}
    </group>
  );
}

type Doorway = { x: number; z: number; yaw: number };

function Wall({
  plan,
  side,
  len,
  recess,
  openings,
  x,
  z,
  finish,
}: {
  plan: Plan;
  side: number;
  len: number;
  recess?: Recess;
  openings?: readonly Doorway[];
  x: number;
  z: number;
  finish?: RoomFinish;
}) {
  const realistic = !!finish;
  const o = plan.windows.find((item) => item.side === side);
  const h = plan.height;
  const wall = useMemo(
    () =>
      realistic && !plan.corridor
        ? plaster(plan, len, x, z, side, finish)
        : surface(
            plan.corridor ? 'brick' : 'plaster',
            len,
            h,
            plan.corridor ? '#ac6045' : mix(plan.wall, '#f1ece2', 0.48),
          ),
    [plan, h, len, x, z, side, realistic, finish],
  );
  useEffect(() => () => wall.dispose(), [wall]);
  // Cut every floor-level opening in the same contour, in wall-local order.
  // Raised windows are interior holes and must leave the wall below intact.
  const { shape, boards, shared } = useMemo(() => {
    const s = new T.Shape();
    const l = -len / 2,
      r = len / 2;
    const along = (p: { x: number; z: number }) => [p.x - x, p.z - z, x - p.x, z - p.z][side];
    const cuts: { left: number; right: number; top: number }[] = [];
    for (const door of openings ?? []) {
      if ((Math.round((door.yaw * 2) / Math.PI) + 4) % 4 !== side) continue;
      const center = along(door);
      cuts.push({ left: center - 0.51, right: center + 0.51, top: 2.12 });
    }
    const shared = cuts.length > 0;
    if (o) {
      const left = along(o) - o.width / 2,
        right = left + o.width,
        top = o.bottom + o.height;
      if (o.bottom === 0) cuts.push({ left, right, top });
      else {
        const hole = new T.Path();
        hole.moveTo(left, o.bottom);
        hole.lineTo(left, top);
        hole.lineTo(right, top);
        hole.lineTo(right, o.bottom);
        hole.closePath();
        s.holes.push(hole);
      }
    }
    if (recess) {
      const { center, width, top } = recess;
      cuts.push({ left: center - width / 2, right: center + width / 2, top });
    }
    const boards: { x: number; w: number }[] = [];
    let start = l;
    const boardTo = (end: number) => {
      if (end > start) boards.push({ x: (start + end) / 2, w: end - start });
    };
    s.moveTo(l, 0);
    for (const { left, right, top } of cuts.sort((a, b) => a.left - b.left)) {
      s.lineTo(left, 0);
      s.lineTo(left, top);
      s.lineTo(right, top);
      s.lineTo(right, 0);
      if (shared) {
        boardTo(left);
        start = right;
      }
    }
    boardTo(r);
    s.lineTo(r, 0);
    s.lineTo(r, h);
    s.lineTo(l, h);
    s.closePath();
    const geo = new T.ShapeGeometry(s);
    const { uv, position: p } = geo.attributes;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / len + 0.5, p.getY(i) / h);
    return { shape: geo, boards, shared };
  }, [len, h, x, z, side, o, recess, openings]);
  useEffect(() => () => shape.dispose(), [shape]);
  return (
    <>
      <group position={[x, 0, z]} rotation-y={(-side * Math.PI) / 2}>
        <mesh geometry={shape} receiveShadow castShadow={!!o}>
          <meshStandardMaterial
            map={wall}
            bumpMap={finish?.side === side && finish?.treatment !== 'paint' ? wall : undefined}
            bumpScale={0.013}
            roughness={0.92}
            side={T.DoubleSide}
          />
        </mesh>
        {recess && (
          // Keep the 0.645 m deep recess within this side of a 0.14 m shared wall.
          <group scale-z={shared ? 0.1 : 1}>
            <Kitchen recess={recess} />
          </group>
        )}
        {!plan.corridor &&
          boards.map(({ x, w }) =>
            realistic ? (
              <group key={x} position-x={x}>
                <Block
                  x={0}
                  y={0.04}
                  z={0.009}
                  w={w}
                  h={0.08}
                  d={0.018}
                  color={finish!.trim}
                  shadow={false}
                />
                <Block
                  x={0}
                  y={0.082}
                  z={0.006}
                  w={w}
                  h={0.007}
                  d={0.012}
                  color={finish!.trim}
                  shadow={false}
                />
              </group>
            ) : (
              <Block key={x} x={x} y={0.054} z={0.014} w={w} h={0.108} d={0.028} color={trim} />
            ),
          )}
        {!realistic && !plan.corridor && (
          <>
            <Block
              x={0}
              y={h - 0.085}
              z={0.031}
              w={len}
              h={0.17}
              d={0.062}
              color={mix(plan.wall, '#efdfcc', 0.6)}
            />
            <Block x={0} y={h - 0.157} z={0.046} w={len} h={0.023} d={0.095} color={trim} />
            {!o &&
              !shared &&
              Array.from({ length: Math.round(len / 0.085) }, (_, i) => (
                <Block
                  key={i}
                  x={-len / 2 + 0.045 + i * 0.085}
                  y={h * 0.49}
                  z={0.022}
                  w={0.059}
                  h={h - 0.18}
                  d={0.041}
                  color={i % 3 === 0 ? '#966744' : '#a17351'}
                  shadow={false}
                />
              )).slice(0, Math.floor(len * 2.4))}
          </>
        )}
      </group>
      {o && <Glass finish={finish} opening={o} photo={plan.photo} corridor={plan.corridor} />}
    </>
  );
}

export default function Architecture({
  plan,
  finish,
  recess,
  openings,
}: {
  plan: Plan;
  finish?: RoomFinish;
  recess?: Recess;
  openings?: readonly Doorway[];
}) {
  const [[left, top], , [right, bottom]] = plan.boundary;
  const w = right - left,
    d = bottom - top,
    cz = (bottom + top) / 2,
    h = plan.height;
  const realistic = !!finish;
  const wood = realistic && !plan.corridor;
  const [floor, ceiling, rug] = useMemo(
    () =>
      [
        wood
          ? null
          : surface(
              plan.corridor ? 'paving' : 'boards',
              w,
              d,
              mix(plan.floor, plan.corridor ? '#777572' : '#b88860', 0.35),
            ),
        surface(
          'plaster',
          w,
          d,
          mix(finish?.paint ?? plan.wall, realistic ? '#f4f4f1' : '#fff4ec', 0.77),
          realistic,
        ),
        !wood && plan.rug ? surface('rug', 3.55, 2.47, plan.rug) : null,
      ] as const,
    [plan, w, d, wood, realistic, finish],
  );
  useEffect(
    () => () => {
      floor?.dispose();
      ceiling.dispose();
      rug?.dispose();
    },
    [floor, ceiling, rug],
  );
  const table = plan.objects.find((item) => item.label === 'table');
  const cx = T.MathUtils.clamp(table?.x || 0, left + 1.84, right - 1.84);
  const rz = T.MathUtils.clamp(table?.z ?? cz, top + 1.27, bottom - 1.27);
  return (
    <group name="Room">
      {floor ? (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0, cz]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial map={floor} roughness={0.53} bumpMap={floor} bumpScale={0.003} />
        </mesh>
      ) : (
        <Floor plan={plan} finish={finish!.floor} />
      )}
      {rug && (
        <mesh rotation-x={-Math.PI / 2} position={[cx, 0.006, rz]} receiveShadow>
          <planeGeometry args={[3.55, 2.47]} />
          <meshStandardMaterial map={rug} roughness={1} bumpMap={rug} bumpScale={0.002} />
        </mesh>
      )}
      <mesh rotation-x={Math.PI / 2} position={[0, h, cz]}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial map={ceiling} />
      </mesh>
      {[
        [w, 0, top],
        [d, right, cz],
        [w, 0, bottom],
        [d, left, cz],
      ].map(([len, x, z], side) => (
        <Wall
          recess={recess?.side === side ? recess : undefined}
          openings={openings}
          finish={finish}
          key={side}
          plan={plan}
          side={side}
          len={len}
          x={x}
          z={z}
        />
      ))}
      {[-1, 1].flatMap((i) =>
        [-1, 0, 1].map((j) => (
          <group
            key={i + '-' + j}
            position={[i * w * 0.295, h - 0.006, cz + j * d * 0.327]}
            rotation-x={Math.PI / 2}
          >
            <mesh>
              <ringGeometry args={realistic ? [0.047, 0.058, 32] : [0.071, 0.092, 28]} />
              <meshStandardMaterial color={finish?.metal ?? '#493624'} />
            </mesh>
            <mesh>
              <circleGeometry args={[realistic ? 0.047 : 0.071, 28]} />
              <meshBasicMaterial color={finish?.light ?? '#fff5d7'} />
            </mesh>
          </group>
        )),
      )}
    </group>
  );
}
