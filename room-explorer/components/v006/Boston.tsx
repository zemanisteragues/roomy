'use client';

import { useEffect, useState } from 'react';
import { Layers3, RotateCw } from 'lucide-react';
import type { Plan } from '../../lib/v001/types';
import { makeCity, type City } from '../../lib/v006/city';
import revision7 from '../../public/v007/revision.json';
import revision from '../../public/v006/revision.json';
import { initSky } from '../../lib/v006/atmosphere';
import { runtime, observeRefresh } from '../../lib/v008/runtime';
import { decodeTerrain } from '../../lib/v008/terrain';
import Explorer from '../v005/Explorer';

async function load(url: string, v007: boolean) {
  const response = await fetch((v007 ? '/v007/' : '/v006/') + url + '?v=' + (v007 ? revision7 : revision));
  if (!response.ok || !response.body) throw Error('Map data unavailable');
  return response;
}
async function prepare(v007: boolean, v008: boolean) {
  const [map, heights] = await Promise.all([
    v007
      ? load('city.gz', true).then((r) =>
          new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).json(),
        )
      : load('boston.json', false).then((r) => r.json()),
    load('terrain.gz', v007).then(async (r) => {
      const bytes = r.body!.pipeThrough(new DecompressionStream('gzip'));
      if (v008) return decodeTerrain(bytes);
      return { grid: await new Response(bytes).arrayBuffer(), backend: undefined };
    }),
  ]);
  return makeCity(map, heights.grid, v007, heights.backend && runtime(heights.backend));
}
const loads: Partial<Record<string, Promise<City>>> = {};
export default function Boston({
  plans,
  v007 = false,
  v008 = false,
}: {
  plans: Plan[];
  v007?: boolean;
  v008?: boolean;
}) {
  const [city, show] = useState<City>();
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    initSky();
    const key = v008 ? 'v008' : v007 ? 'v007' : 'v006';
    const pending = (loads[key] ??= prepare(v007, v008));
    const cancel = v008
      ? observeRefresh((hz) => {
          void pending.then(
            (c) => {
              if (live && c.runtime) c.runtime.refresh = hz;
            },
            () => {},
          );
        })
      : undefined;
    pending
      .then((c) => {
        if (live) show(c);
      })
      .catch(() => {
        if (live) {
          delete loads[key];
          fail(true);
        }
      });
    return () => {
      live = false;
      cancel?.();
    };
  }, [attempt, v007, v008]);
  if (city) return <Explorer plans={plans} campus={city} />;
  return (
    <div className="load6" role="status">
      <Layers3 size={32} />
      <strong>
        Roam <small>{v008 ? 'v008' : v007 ? 'v007' : 'v006'}</small>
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
