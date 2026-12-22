import { type MouseEvent } from 'react';
import IndoorMap from '../v002/Map';
import type { Journey } from '../../lib/v003/journey';
import { fixturesNear, crossX, crossZ, streetX, streetZ } from '../../lib/v003/district';

const gold = '#f6cd7e';
const range = (i: number, n: number) => Array.from({ length: n * 2 + 1 }, (_, k) => i + k - n);
type Props = {
  journey: Journey;
  wide?: boolean;
  onGo?: (x: number, z: number) => void;
  onRental?: () => void;
};
export default function MapView({ journey: j, wide = false, onGo, onRental }: Props) {
  if (j.place !== 'street' && !wide) return <IndoorMap journey={j} onGo={onGo} />;
  const {
    ix,
    iz,
    pose: { x, z, yaw },
  } = j;
  const cx = x,
    cz = wide || j.driving ? z : z + 4;
  const width = wide ? 528 : 82,
    height = wide ? 318 : 58,
    scale = wide ? 2.3 : 1;
  const xs = range(ix, wide ? 2 : 1),
    zs = range(iz, wide ? 3 : 1);
  const { trees, parking } = fixturesNear(ix, iz);
  const close = ({ x, z }: { x: number; z: number }) => Math.abs(x - cx) < 46 && Math.abs(z - cz) < 34;
  function click(e: MouseEvent<SVGSVGElement>) {
    const m = e.currentTarget.getScreenCTM();
    if (!m || !onGo) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    onGo(p.x, p.y);
  }
  return (
    <svg
      role="img"
      aria-label={wide ? 'Back Bay street map' : 'Street location'}
      viewBox={[cx - width / 2, cz - height / 2, width, height].join(' ')}
      width="100%"
      height="100%"
      onClick={click}
    >
      <rect x={cx - width} y={cz - height} width={width * 2} height={height * 2} fill="#17232b" />
      {xs.flatMap((a) =>
        zs.map((b) => {
          const u = crossX(a) + 11,
            v = crossZ(b) + 11,
            w = crossX(a + 1) - u - 11,
            h = crossZ(b + 1) - v - 11;
          return (
            <g key={a + ':' + b}>
              <rect x={u - 5} y={v - 5} width={w + 10} height={h + 10} fill="#43535b" rx={1.2} />
              <rect x={u} y={v} width={w} height={h} fill="#334047" stroke="#788383" strokeWidth=".45" />
              {wide ? (
                <path d={'M' + u + ' ' + (v + h / 2) + 'h' + w} stroke="#28343a" strokeWidth="3" />
              ) : (
                Array.from({ length: Math.ceil(w / 10) }, (_, k) => (
                  <path
                    key={k}
                    d={'M' + (u + k * 10) + ' ' + v + 'v' + h}
                    stroke="#52636c"
                    strokeWidth=".33"
                  />
                ))
              )}
            </g>
          );
        }),
      )}
      {!wide && (
        <>
          {trees
            .filter(([x, z]) => close({ x, z }))
            .map(([x, z], i) => (
              <circle key={i} cx={x} cy={z} r={1.28} fill="#77947f" />
            ))}
          {parking.filter(close).map((car, i) => (
            <rect
              key={i}
              x="-1"
              y="-2.22"
              width="2"
              height="4.44"
              rx=".52"
              fill="#778589"
              transform={'translate(' + car.x + ' ' + car.z + ') rotate(' + (car.yaw * 180) / Math.PI + ')'}
            />
          ))}
          {j.traffic.cars.filter(close).map((car, i) => (
            <rect
              key={i}
              x="-1"
              y="-2.22"
              width="2"
              height="4.44"
              rx=".52"
              fill="#ced6d5"
              transform={'translate(' + car.x + ' ' + car.z + ') rotate(' + (car.yaw * 180) / Math.PI + ')'}
            />
          ))}
        </>
      )}
      <g
        fontSize={wide ? 10 : 3.95}
        textAnchor="middle"
        fill="#eef4f7"
        stroke="#1e2a31"
        strokeWidth={wide ? 1.9 : 0.65}
        paintOrder="stroke"
      >
        {xs.map((i) => (
          <text
            key={i}
            transform={'translate(' + (crossX(i) + 1) + ' ' + (cz + (wide ? -48 : 15)) + ') rotate(-90)'}
          >
            {streetX(i)}
          </text>
        ))}
        {zs.map((i) => (
          <text key={i} x={cx - (wide ? 90 : 18)} y={crossZ(i) + 1}>
            {streetZ(i)}
          </text>
        ))}
      </g>
      <g
        onClick={
          onRental
            ? (e) => {
                e.stopPropagation();
                onRental();
              }
            : undefined
        }
        style={{ cursor: onRental ? 'pointer' : undefined }}
      >
        <rect
          x={11}
          y={11}
          width={38}
          height={34}
          rx={1}
          stroke={gold}
          strokeWidth={wide ? 1.6 : 0.4}
          fill="#776447"
        />
        <circle cx={11} cy={24} r={scale * 2.2} fill={gold} stroke="#23292d" strokeWidth={scale * 0.4} />
        {wide && <rect x={55} y={16} width={70} height={22} rx={5} fill={gold} />}
        <text
          x={wide ? 90 : 19}
          y={wide ? 30 : 25}
          textAnchor="middle"
          fontSize={wide ? 10 : 3.4}
          fontWeight={700}
          fill={wide ? '#201b10' : gold}
        >
          {wide ? '28 Exeter' : '28'}
        </text>
      </g>
      {!!j.route.length && (
        <polyline
          points={[[x, z], ...j.route].join(' ')}
          stroke={gold}
          strokeDasharray={scale * 1.7 + ' ' + scale * 0.8}
          strokeWidth={scale * 0.65}
          fill="none"
        />
      )}
      <g
        transform={
          'translate(' + x + ' ' + z + ') rotate(' + (yaw * 180) / Math.PI + ') scale(' + scale + ')'
        }
      >
        <path d="M0 0L-8 -9Q0 -14 8 -9Z" fill={gold} opacity=".3" />
        <path d="M0 -4.4L3.15 2.8L0 1.77L-3.15 2.8Z" stroke="#181913" strokeWidth=".55" fill={gold} />
      </g>
    </svg>
  );
}
