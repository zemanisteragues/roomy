import { useMemo } from 'react';
import { deg, type Model, type Pose } from '../lib/navigation';

const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function Compass({ yaw }: { yaw: number }) {
  const angle = yaw / deg;
  const offset = Math.round(angle / 5);
  return (
    <div
      className="compass"
      aria-label="Heading"
      aria-valuetext={Math.round(((angle % 360) + 360) % 360) + '°'}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={((angle % 360) + 360) % 360}
    >
      {Array.from({ length: 31 }, (_, i) => {
        const tick = offset + i - 15;
        const cardinal = (((tick % 72) + 72) % 72) / 9;
        return (
          <span key={tick} style={{ transform: 'translateX(' + (tick * 5 - angle) * 2.36 + 'px)' }}>
            {Number.isInteger(cardinal) ? (
              <b>{directions[cardinal]}</b>
            ) : (
              <i className={tick % 3 === 0 ? 'long' : ''} />
            )}
          </span>
        );
      })}
      <svg viewBox="0 0 12 8" width="12" height="8">
        <path d="M0 8 6 0 12 8Z" fill="currentColor" />
      </svg>
    </div>
  );
}

export function Radar({ pose, model }: { pose: Pose; model: Model }) {
  const { line, scale } = useMemo(() => {
    const scale = 54 / Math.max(...model.boundary.map(([x, z]) => Math.hypot(x, z)));
    const line = model.boundary.map(([x, z]) => [x * scale, z * scale].join(',')).join(' ');
    return { line, scale };
  }, [model]);
  return (
    <svg viewBox="-80 -80 160 160" aria-hidden="true">
      <defs>
        <pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M0 12V0H12" stroke="white" fill="none" opacity=".18" />
        </pattern>
        <radialGradient id="beam" cx="0" cy="0" r="53" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="currentColor" stopOpacity=".66" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="65" fill="url(#grid)" />
      <circle r="74" stroke="#fff" opacity=".48" strokeWidth="3.5" fill="none" strokeDasharray="0.9 8.05" />
      {[1, 2, 3].map((n) => (
        <path key={n} d="M0 -75v6" stroke="white" strokeWidth="1.5" transform={'rotate(' + n * 90 + ')'} />
      ))}
      <text y="-64" fill="white" textAnchor="middle" fontSize="11" fontWeight="700">
        N
      </text>
      <polygon
        points={line}
        fill="#eee"
        fillOpacity=".21"
        stroke="#fff"
        strokeOpacity=".72"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <g
        transform={'translate(' + pose.x * scale + ' ' + pose.z * scale + ') rotate(' + pose.yaw / deg + ')'}
      >
        <path d="M0 0 -38 -38 A54 54 0 0 1 38 -38Z" fill="url(#beam)" />
        <path d="M0 -10 7 7 0 4 -7 7Z" fill="currentColor" stroke="#202518" strokeWidth="1.3" />
      </g>
    </svg>
  );
}
