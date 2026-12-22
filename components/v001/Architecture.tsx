import * as T from 'three';
import { useEffect, useMemo } from 'react';
import { useLoader } from '@react-three/fiber';
import type { Plan, Opening } from '../../lib/v001/types';
import { surface } from './surfaces';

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

function Drapes({ height, width }: { height: number; width: number }) {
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
      <meshStandardMaterial color="#eddcc3" side={T.DoubleSide} roughness={1} />
    </mesh>
  );
}

function Glass({ opening: o, photo, corridor }: { opening: Opening; photo: string; corridor: boolean }) {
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
  const frame = corridor ? '#592e24' : '#332c24';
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
          <Block x={0} y={b - 0.034} z={0.061} w={w + 0.18} h={0.068} d={0.15} color={trim} />
          <Block x={0} y={2.87} z={0.16} w={w + 0.37} h={0.027} d={0.027} color={frame} />
          {[-1, 1].map((side) => (
            <group key={side} position={[side * (w / 2 - 0.088), 1.466, 0.167]}>
              <Drapes height={2.8} width={Math.min(w * 0.12, 0.44)} />
            </group>
          ))}
        </>
      )}
    </group>
  );
}

function Wall({ plan, side, len, x, z }: { plan: Plan; side: number; len: number; x: number; z: number }) {
  const o = plan.windows.find((item) => item.side === side);
  const h = plan.height;
  const wall = useMemo(
    () =>
      surface(
        plan.corridor ? 'brick' : 'plaster',
        len,
        h,
        plan.corridor ? '#ac6045' : mix(plan.wall, '#f1ece2', 0.48),
      ),
    [plan, h, len],
  );
  useEffect(() => () => wall.dispose(), [wall]);
  // Reserve an opening in the shadow caster as well as the visible wall.
  const shape = useMemo(() => {
    const s = new T.Shape();
    const l = -len / 2,
      r = len / 2;
    const mid = o ? [o.x - x, o.z - z, x - o.x, z - o.z][side] : 0;
    const left = mid - (o?.width ?? 0) / 2,
      right = 2 * mid - left;
    s.moveTo(l, 0);
    const cut = (p: T.Path) => {
      p.lineTo(left, o!.bottom + o!.height);
      p.lineTo(right, o!.bottom + o!.height);
      p.lineTo(right, o!.bottom);
    };
    if (o && o.bottom === 0) {
      s.lineTo(left, 0);
      cut(s);
    } else if (o) {
      const hole = new T.Path();
      hole.moveTo(left, o.bottom);
      cut(hole);
      hole.closePath();
      s.holes.push(hole);
    }
    s.lineTo(r, 0);
    s.lineTo(r, h);
    s.lineTo(l, h);
    s.closePath();
    const geo = new T.ShapeGeometry(s);
    const { uv, position: p } = geo.attributes;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / len + 0.5, p.getY(i) / h);
    return geo;
  }, [len, h, x, z, side, o]);
  return (
    <>
      <group position={[x, 0, z]} rotation-y={(-side * Math.PI) / 2}>
        <mesh geometry={shape} receiveShadow castShadow={!!o}>
          <meshStandardMaterial map={wall} roughness={0.92} side={T.DoubleSide} />
        </mesh>
        {!plan.corridor && (
          <>
            <Block x={0} y={0.054} z={0.014} w={len} h={0.108} d={0.028} color={trim} />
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
      {o && <Glass opening={o} photo={plan.photo} corridor={plan.corridor} />}
    </>
  );
}

export default function Architecture({ plan }: { plan: Plan }) {
  const [[left, top], , [right, bottom]] = plan.boundary;
  const w = right - left,
    d = bottom - top,
    cz = (bottom + top) / 2,
    h = plan.height;
  const [floor, ceiling, rug] = useMemo(
    () =>
      [
        surface(
          plan.corridor ? 'paving' : 'boards',
          w,
          d,
          mix(plan.floor, plan.corridor ? '#777572' : '#b88860', 0.35),
        ),
        surface('plaster', w, d, mix(plan.wall, '#fff4ec', 0.77)),
        plan.rug ? surface('rug', 3.55, 2.47, plan.rug) : null,
      ] as const,
    [plan, w, d],
  );
  useEffect(
    () => () => {
      floor.dispose();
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
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, cz]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial map={floor} roughness={0.53} bumpMap={floor} bumpScale={0.003} />
      </mesh>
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
        <Wall key={side} plan={plan} side={side} len={len} x={x} z={z} />
      ))}
      {[-1, 1].flatMap((i) =>
        [-1, 0, 1].map((j) => (
          <group
            key={i + '-' + j}
            position={[i * w * 0.295, h - 0.006, cz + j * d * 0.327]}
            rotation-x={Math.PI / 2}
          >
            <mesh>
              <ringGeometry args={[0.071, 0.092, 28]} />
              <meshStandardMaterial color="#493624" />
            </mesh>
            <mesh>
              <circleGeometry args={[0.071, 28]} />
              <meshBasicMaterial color="#fff5d7" />
            </mesh>
          </group>
        )),
      )}
    </group>
  );
}
