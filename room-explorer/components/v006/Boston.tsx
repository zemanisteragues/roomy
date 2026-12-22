'use client';

import { useEffect, useState } from 'react';
import { Layers3, RotateCw } from 'lucide-react';
import type { Plan } from '../../lib/v001/types';
import { makeCity, type City } from '../../lib/v006/city';
import revision from '../../public/v006/revision.json';
import { initSky } from '../../lib/v006/atmosphere';
import Explorer from '../v005/Explorer';

async function load(url: string) {
  const response = await fetch('/v006/' + url + '?v=' + revision);
  if (!response.ok || !response.body) throw Error('Map data unavailable');
  return response;
}
async function prepare() {
  const [map, heights] = await Promise.all([
    load('boston.json').then((r) => r.json()),
    load('terrain.gz').then((r) =>
      new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    ),
  ]);
  return makeCity(map, heights);
}
let pending: Promise<City> | undefined;
export default function Boston({ plans }: { plans: Plan[] }) {
  const [city, show] = useState<City>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    initSky();
    pending ??= prepare();
    pending
      .then((c) => {
        if (live) show(c);
      })
      .catch(() => {
        if (live) {
          pending = undefined;
          fail(true);
        }
      });
    return () => {
      live = false;
    };
  }, [attempt]);
  if (city) return <Explorer plans={plans} campus={city} />;
  return (
    <div className="load6" role="status">
      <Layers3 size={32} />
      <strong>
        Roam <small>v006</small>
      </strong>
      {failed ? (
        <>
          <span>Boston map or terrain data could not load.</span>
          <button
            onClick={() => {
              fail(false);
              retry((n) => n + 1);
            }}
          >
            <RotateCw size={16} /> Try again
          </button>
        </>
      ) : (
        <span>Preparing Boston’s streets and terrain…</span>
      )}
    </div>
  );
}
