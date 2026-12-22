'use client';
import { memo } from 'react';
import type { Campus } from '../../../lib/v005/columbia';
import type { Point } from '../../../lib/navigation';
import { address, type Front } from '../../../lib/v005/site';
const path = (p: Point[]) => p.map((v) => v.join(',')).join(' ');
export const MapLayer = memo(function MapLayer({
  campus,
  choose,
  tileX,
  tileZ,
}: {
  campus: Campus;
  choose?: (front: Front) => void;
  tileX?: number;
  tileZ?: number;
}) {
  const { buildings, land, streets, walks, fronts, roadWidth } = campus;
  const shown =
    tileX == null || tileZ == null
      ? buildings
      : buildings.filter(
          ({ path }) => Math.abs(path[0][0] - tileX * 120) < 360 && Math.abs(path[0][1] - tileZ * 120) < 325,
        );
  return (
    <>
      <rect x={-10000} y={-10000} width={20000} height={20000} fill="#9ac7d9" />
      {land.map((p, i) => (
        <polygon key={i} points={path(p)} fill="#e4e6d9" stroke="#77aebe" strokeWidth="3" />
      ))}
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        {walks.map((w, i) => (
          <polyline key={i} points={path(w.path)} stroke="#fcf8df" strokeWidth={w.width} />
        ))}
        {streets.map((r) => (
          <polyline key={r.id} points={path(r.path)} stroke="white" strokeWidth={roadWidth(r.name) + 2} />
        ))}
      </g>
      {shown.map((b) => {
        const f = fronts.get(b.id);
        return (
          <polygon
            key={b.id}
            points={path(b.path)}
            fill={f ? '#acbfbb' : '#ccd1c8'}
            stroke="#778d8f"
            strokeWidth=".7"
            className={f && choose ? 'lot' : ''}
            data-building={b.id}
            onClick={() => f && choose?.(f)}
          >
            {f && choose && <title>{address(f)}</title>}
          </polygon>
        );
      })}
    </>
  );
});
