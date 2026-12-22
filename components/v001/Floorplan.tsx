'use client';

import { useId, useMemo, type MouseEvent } from 'react';
import { deg, type Point, type Pose } from '../../lib/navigation';
import { footprint } from '../../lib/v001/motion';
import type { Plan } from '../../lib/v001/types';

type Props = {
  plan: Plan;
  pose: Pose;
  route: Point[];
  selected?: string;
  onGo?: (x: number, z: number) => void;
};

const lime = '#ceff62';

export default function Floorplan({ plan, pose, route, selected, onGo }: Props) {
  const id = useId();
  const { viewBox, unit, walls, objects } = useMemo(() => {
    const xs = plan.boundary.map(([x]) => x);
    const zs = plan.boundary.map(([, z]) => z);
    const x = Math.min(...xs),
      z = Math.min(...zs);
    const w = Math.max(...xs) - x,
      h = Math.max(...zs) - z;
    const unit = Math.max(w, h) / 150;
    const pad = 6 * unit;
    return {
      viewBox: [x - pad, z - pad, w + 2 * pad, h + 2 * pad].join(' '),
      unit,
      walls: plan.boundary.join(' '),
      objects: plan.objects.map((o) => ({
        id: o.id,
        solid: o.solid,
        points: footprint(o)
          .map(([x, z]) => x.toFixed(4) + ',' + z.toFixed(4))
          .join(' '),
      })),
    };
  }, [plan]);

  // Only the floor polygon handles clicks. Its inverse transform accounts for
  // letterboxing in both the small locator and the expanded map.
  function go(event: MouseEvent<SVGPolygonElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix || !onGo) return;
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    onGo(p.x, p.y);
  }

  const destination = route.at(-1);
  const marker = `translate(${pose.x} ${pose.z}) rotate(${pose.yaw / deg}) scale(${unit})`;
  return (
    <svg
      width="100%"
      height="100%"
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={`${plan.title} floor plan${onGo ? '. Select a destination to walk there.' : ''}`}
      strokeLinejoin="round"
      style={{ display: 'block' }}
    >
      <defs>
        <clipPath id={`${id}-room`}>
          <polygon points={walls} />
        </clipPath>
        <pattern id={`${id}-grid`} width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M0 1V0H1" fill="none" stroke="white" strokeOpacity=".17" strokeWidth={unit} />
        </pattern>
        <radialGradient id={`${id}-beam`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="48">
          <stop stopColor={lime} stopOpacity=".65" />
          <stop offset="1" stopColor={lime} stopOpacity="0" />
        </radialGradient>
      </defs>

      <polygon
        points={walls}
        fill="#303736"
        onClick={onGo ? go : undefined}
        cursor={onGo ? 'crosshair' : undefined}
      />
      <g pointerEvents="none">
        <polygon points={walls} fill={`url(#${id}-grid)`} stroke="#e3eae5" strokeWidth={unit * 1.7} />
        {plan.windows.map(({ x, z, yaw, width }, i) => (
          <g key={i} transform={`translate(${x} ${z}) rotate(${-yaw / deg})`}>
            <rect
              x={-width / 2}
              y={-unit * 2}
              width={width}
              height={unit * 4}
              fill="#94dbea"
              stroke="#192021"
              strokeWidth={unit}
            />
          </g>
        ))}
        {objects.map((o) => (
          <polygon
            key={o.id}
            points={o.points}
            fill={selected === o.id ? lime : '#9eaaa7'}
            fillOpacity={selected === o.id ? 0.65 : o.solid ? 0.55 : 0.15}
            stroke={selected === o.id ? lime : '#c6cfca'}
            strokeWidth={unit * (selected === o.id ? 1.8 : 0.8)}
          />
        ))}
        <g clipPath={`url(#${id}-room)`}>
          <path transform={marker} d="M0 0 -30 -38 A48 48 0 0 1 30 -38Z" fill={`url(#${id}-beam)`} />
        </g>
        {destination && (
          <g stroke={lime} strokeWidth={2 * unit} fill="none">
            <polyline
              points={[[pose.x, pose.z], ...route].join(' ')}
              strokeDasharray={`${3 * unit} ${4 * unit}`}
              strokeLinecap="round"
            />
            <circle cx={destination[0]} cy={destination[1]} r={3.6 * unit} fill="#242e22" />
          </g>
        )}
        <g transform={marker} fill={lime} stroke="#192219" strokeWidth="1.4">
          <path d="M-4 -4 0 -11 4 -4Z" />
          <circle r="5.5" />
        </g>
      </g>
    </svg>
  );
}
