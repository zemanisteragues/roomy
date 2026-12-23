import revision7 from '../../public/v007/revision.json';
import revision from '../../public/v006/revision.json';
import { memo } from 'react';
import type { City } from '../../lib/v006/city';
import type { Front } from '../../lib/v005/site';
import type { Point } from '../../lib/navigation';

const path = (p: Point[]) => p.map((pair) => pair.join(',')).join(' ');
export const DistrictMap = memo(function DistrictMap({
  city,
  tx,
  tz,
  range,
  choose,
  light = false,
}: {
  city: City;
  tx: number;
  tz: number;
  range: number;
  light?: boolean;
  choose?: (front: Front) => void;
}) {
  const radius = range + 80;
  const b = city.bounds;
  const ink = city.v007 && !light;
  return (
    <>
      <image
        href={
          city.v007
            ? '/v007/' + (ink ? 'atlas' : 'relief') + '.webp?v=' + revision7
            : '/v006/atlas.webp?v=' + revision
        }
        x={b.left}
        y={b.top}
        width={b.right - b.left}
        height={b.bottom - b.top}
        preserveAspectRatio="none"
      />
      {range > 0 && (
        <>
          {city.nearStreets(tx, tz, radius).map((r) => (
            <polyline
              key={r.id}
              points={path(r.path)}
              fill="none"
              stroke={ink ? '#78868b' : '#fffdf6'}
              strokeWidth={city.roadWidth(r.name) + 1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {city.decks && (
            <polyline
              points={path(city.decks.street.path)}
              fill="none"
              stroke={ink ? '#c5a477' : '#b59764'}
              strokeWidth={9.3}
            />
          )}
          {city.nearBuildings(tx, tz, radius).map((lot) => {
            const f = city.fronts.get(lot.id);
            return (
              <polygon
                key={lot.id}
                data-building={lot.id}
                points={path(lot.path)}
                fill={ink ? (f ? '#495e63' : '#34464d') : f ? '#acbfbb' : '#ccd1c8'}
                stroke={ink ? '#1f3138' : '#839999'}
                strokeWidth={0.56}
                className={f && choose ? 'lot' : ''}
                onClick={() => {
                  if (f && choose) choose(f);
                }}
              />
            );
          })}
          {city.v007 && range < 700 && range > 170 && (
            <Labels city={city} tx={tx} tz={tz} range={range} ink={!!ink} />
          )}
        </>
      )}
    </>
  );
});

// Place clustered labels away from the nearby pins on the full-city view.
export function stopLabel(name: string) {
  if (name === 'Boston Common' || name === 'Mission Hill')
    return { x: 16, y: 8, style: { textAnchor: 'start' as const } };
  if (name === 'Back Bay' || name === 'UMass Boston')
    return { x: -13, y: 20, style: { textAnchor: 'end' as const } };
  return { x: 0, y: -15 };
}

function Labels({
  city,
  tx,
  tz,
  range,
  ink,
}: {
  city: City;
  tx: number;
  tz: number;
  range: number;
  ink: boolean;
}) {
  const used = new Set<string>(),
    size = Math.max(2.75, range * 0.019);
  return city.nearStreets(tx, tz, range).map((s) => {
    const [x, y] = s.path[0],
      [a, b] = s.path.at(-1)!;
    if (used.has(s.name) || Math.hypot(a - x, b - y) < s.name.length * size * 0.72) return null;
    used.add(s.name);
    const angle = (Math.atan2(b - y, a - x) * 180) / Math.PI;
    return (
      <text
        key={s.id}
        pointerEvents="none"
        textAnchor="middle"
        transform={
          'translate(' +
          (x + a) / 2 +
          ' ' +
          (y + b) / 2 +
          ') rotate(' +
          (Math.abs(angle) > 90 ? angle + 180 : angle) +
          ')'
        }
        fontSize={size}
        fontWeight="600"
        fill={ink ? '#fbf8ee' : '#405058'}
        stroke={ink ? '#455963' : '#fff'}
        strokeWidth={size * 0.24}
        paintOrder="stroke"
      >
        {s.name}
      </text>
    );
  });
}
