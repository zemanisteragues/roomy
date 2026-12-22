import { type MouseEvent } from 'react';
import type { Journey } from '../../lib/v002/journey';
import { footprint } from '../../lib/v001/motion';
import roads from '../../lib/v002/back-bay.json';
import { trees, parking } from '../../lib/v002/site';

const accent = '#ceff62',
  dim = '#aab9b3';
function StreetMap({ j, wide, onRental }: { j: Journey; wide: boolean; onRental?: () => void }) {
  return (
    <>
      <rect x="-450" y="-240" width="900" height="480" fill="#394541" />
      {wide && (
        <>
          <rect x="-270" y="-128" width="550" height="26" fill="#4c7657" />
          {[-48, 47, 145].map((z) => (
            <path key={z} d={'M-260 ' + z + 'h520'} stroke="#26302f" strokeWidth={4} />
          ))}
          {roads.lines.map((l) => (
            <polyline
              key={l.id}
              points={l.path.join(' ')}
              fill="none"
              stroke="#192320"
              strokeWidth={l.name === 'Boylston' ? 21 : 14}
              strokeLinecap="round"
            />
          ))}
          {[-201, 189].map((x, i) => (
            <text
              key={x}
              textAnchor="middle"
              transform={'translate(' + x + ' 50) rotate(-90)'}
              fontSize={9}
              fill="#edf3ea"
            >
              {i ? 'Dartmouth St' : 'Fairfield St'}
            </text>
          ))}
          {['Commonwealth Ave', 'Boylston St', 'Newbury St'].map((street, i) => (
            <text key={street} x={-118} y={[-112, 98, 3][i]} textAnchor="middle" fill="#f3f5ed" fontSize="10">
              {street}
            </text>
          ))}
          <text
            x="0"
            y="2"
            transform="translate(0 -53) rotate(-90)"
            fontSize={9}
            fill="white"
            textAnchor="middle"
          >
            Exeter St
          </text>
          <path
            d="M-67 -13H-13V-67H13V-13H67V13H13V67H-13V13H-67Z"
            stroke={accent}
            strokeWidth={0.9}
            fill={accent}
            fillOpacity={0.065}
            strokeDasharray="3 2"
          />
        </>
      )}
      {!wide && (
        <>
          <path d="M-158 -6H-6V-158H6V-6H158V6H6V158H-6V6H-158Z" fill="#182122" />
          {[-1, 1].flatMap((a) =>
            [-1, 1].map((b) => (
              <g key={a + '-' + b} transform={'scale(' + a + ' ' + b + ')'}>
                <path d="M11 150V11H150" stroke="#899692" strokeWidth={0.65} fill="none" />
                {Array.from({ length: 13 }, (_, k) => (
                  <path
                    key={k}
                    d={'M' + (12 + k * 10) + ' 11v22M11 ' + (12 + k * 10) + 'h22'}
                    stroke="#6b7975"
                    strokeWidth={0.32}
                  />
                ))}
                {Array.from({ length: 6 }, (_, k) => (
                  <path
                    key={k}
                    d={'M' + (k + 0.4) + ' 7v2.2M7 ' + (k + 0.4) + 'h2.2'}
                    stroke="#97a5a0"
                    strokeWidth={0.46}
                  />
                ))}
              </g>
            )),
          )}
          {trees.map(([x, z], i) => (
            <circle key={i} cx={x} cy={z} r={1.3} fill="#66925a" />
          ))}
          {parking.map(({ x, z, yaw }, i) => (
            <rect
              key={i}
              x={-1}
              y={-2.25}
              width="2"
              height="4.5"
              rx=".45"
              transform={'translate(' + x + ' ' + z + ') rotate(' + (yaw * 180) / Math.PI + ')'}
              fill="#60736e"
            />
          ))}
          {j.traffic.cars.map((v, i) => (
            <rect
              key={i}
              width={v.width}
              height={v.length}
              x={-v.width / 2}
              y={-v.length / 2}
              rx=".54"
              fill={v.variant === 2 ? '#ffc466' : '#c4cbc9'}
              transform={'translate(' + v.x + ' ' + v.z + ') rotate(' + (v.yaw * 180) / Math.PI + ')'}
            />
          ))}
          <g fill="white" fontSize="3.65" fontWeight={500}>
            <text x="-33" y="-1.56">
              Newbury St
            </text>
            <text transform="translate(-1.65 26) rotate(-90)">Exeter St</text>
          </g>
        </>
      )}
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
        {onRental && <title>View rental at 28 Exeter</title>}
        <rect
          x="11"
          y="11"
          width="38"
          height="34"
          rx="1"
          fill="#576e42"
          stroke={accent}
          strokeWidth={wide ? 1.6 : 0.5}
        />
        <circle
          cx={11}
          cy={24}
          r={wide ? 5 : 2.05}
          fill={accent}
          stroke="#222f24"
          strokeWidth={wide ? 1.1 : 0.6}
        />
        {!wide && (
          <text x="17" y="25" fontSize="3.25" fill={accent} fontWeight={700}>
            28
          </text>
        )}
        {wide && (
          <g transform="translate(80 27)">
            <rect x="-25" y="-10" width="70" height="20" rx="6" fill={accent} />
            <text x="10" y="3" fontSize="10" fontWeight={700} textAnchor="middle" fill="#273414">
              28 Exeter
            </text>
          </g>
        )}
      </g>
    </>
  );
}
export default function MapView({
  journey: j,
  wide = false,
  onGo,
  onRental,
}: {
  journey: Journey;
  wide?: boolean;
  onRental?: () => void;
  onGo?: (x: number, z: number) => void;
}) {
  const { x, z, yaw } = j.pose,
    outdoor = j.place === 'street' || wide;
  const scale = wide ? 2.48 : outdoor ? 1 : 0.206;
  const bounds = wide
    ? '-245 -154 490 296'
    : outdoor
      ? [x - 38, z - (j.driving ? 27 : 19), 76, 54].join(' ')
      : '9.95 18.6 14.8 10.8';
  function click(e: MouseEvent<SVGSVGElement>) {
    const m = e.currentTarget.getScreenCTM();
    if (!m || !onGo) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    onGo(point.x, point.y);
  }
  return (
    <svg
      role="img"
      aria-label={wide ? 'Back Bay street map' : outdoor ? 'Street location' : 'Floor plan'}
      viewBox={bounds}
      width="100%"
      height="100%"
      onClick={click}
      preserveAspectRatio="xMidYMid meet"
    >
      {outdoor ? (
        <StreetMap j={j} wide={wide} onRental={onRental} />
      ) : (
        <>
          <polygon points={j.nav.plan.boundary.join(' ')} fill="#34413f" stroke={dim} strokeWidth=".09" />
          {j.nav.plan.objects
            .filter((o) => o.x > 11 && o.x < 23 && o.z > 19 && o.z < 29)
            .map((o, i) => (
              <polygon
                key={i}
                points={footprint(o).join(' ')}
                fill="#6e817d"
                stroke={dim}
                strokeWidth=".05"
              />
            ))}
          <rect
            x="21"
            y="22.7"
            width="2.55"
            height="2.6"
            stroke="#ecd695"
            strokeWidth=".087"
            fill="#826849"
            fillOpacity=".5"
          />
          <path d="M21 22.93v2.14" stroke="#efd38a" strokeWidth=".13" />
          <text transform="translate(22.5 24) rotate(-90)" textAnchor="middle" fontSize=".63" fill="#fff">
            LIFT
          </text>
          {j.upper && <path d="M17.05 23.2v1.6" stroke={accent} strokeWidth=".14" />}
        </>
      )}
      {!!j.route.length && (
        <polyline
          points={[[x, z], ...j.route].join(' ')}
          stroke={accent}
          strokeDasharray={scale * 1.7 + ' ' + scale * 0.8}
          strokeWidth={scale * 0.62}
          strokeLinecap="round"
          fill="none"
        />
      )}
      <g
        transform={
          'translate(' + x + ' ' + z + ') rotate(' + (yaw * 180) / Math.PI + ') scale(' + scale + ')'
        }
      >
        <path d="M0 0L-8 -9Q0 -14 8 -9Z" fill={accent} opacity=".3" />
        <path d="M0 -4.4L3.15 2.8L0 1.77L-3.15 2.8Z" stroke="#17231a" strokeWidth=".53" fill={accent} />
      </g>
    </svg>
  );
}
