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
}: {
  city: City;
  tx: number;
  tz: number;
  range: number;
  choose?: (front: Front) => void;
}) {
  const radius = range + 80;
  const b = city.bounds;
  return (
    <>
      <image
        href={'/v006/atlas.webp?v=' + revision}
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
              stroke="#fffdf6"
              strokeWidth={city.roadWidth(r.name) + 1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {city.nearBuildings(tx, tz, radius).map((lot) => {
            const f = city.fronts.get(lot.id);
            return (
              <polygon
                key={lot.id}
                data-building={lot.id}
                points={path(lot.path)}
                fill={f ? '#acbfbb' : '#ccd1c8'}
                stroke="#839999"
                strokeWidth={0.56}
                className={f && choose ? 'lot' : ''}
                onClick={() => {
                  if (f && choose) choose(f);
                }}
              />
            );
          })}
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
