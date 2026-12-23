export type Detail =
  | ['rail' | 'fire' | 'canopy', string, number]
  | ['roof', number, number, number, string]
  | ['cover' | 'drain', number, number, number];
export const span = 192;
// The collision map stays synchronous. Replace only decorative tiles as the
// camera moves, prefetch the next block, and abort obsolete work on teleport.
export function tiles(revision: string, fetchTile: typeof fetch = fetch) {
  const cells = new Map<string, Detail[]>(),
    pending = new Map<string, AbortController>();
  const failed = new Map<string, number>();
  let px = Infinity,
    pz = Infinity,
    dirty = false;
  function scan(x: number, z: number) {
    const a = Math.floor(x / span),
      b = Math.floor(z / span);
    if (a === px && b === pz && failed.size === 0) return;
    px = a;
    pz = b;
    const wanted = new Set<string>();
    for (const i of [0, -1, 1]) for (const k of [0, -1, 1]) wanted.add(a + i + '/' + (b + k));
    for (const [key, job] of pending)
      if (!wanted.has(key)) {
        job.abort();
        pending.delete(key);
      }
    for (const key of failed.keys()) if (!wanted.has(key)) failed.delete(key);
    for (const key of cells.keys())
      if (!wanted.has(key)) {
        cells.delete(key);
        dirty = true;
      }
    for (const key of wanted) {
      if (pending.has(key) || cells.has(key) || (failed.get(key) ?? 0) > Date.now()) continue;
      const job = new AbortController();
      pending.set(key, job);
      fetchTile('/service/v007/tiles/' + key + '?v=' + revision, { signal: job.signal })
        .then(async (r) => {
          if (!r.ok && r.status !== 404) throw Error('Detail unavailable');
          const items: Detail[] = r.ok ? await r.json() : [];
          if (job.signal.aborted) return;
          failed.delete(key);
          cells.set(key, items);
          dirty = true;
        })
        .catch(() => {
          if (!job.signal.aborted) failed.set(key, Date.now() + 30000);
        })
        .finally(() => {
          if (pending.get(key) === job) pending.delete(key);
        });
    }
  }
  function dispose() {
    for (const controller of pending.values()) controller.abort();
    pending.clear();
    cells.clear();
    failed.clear();
    px = pz = Infinity;
  }
  return {
    cells,
    scan,
    dispose,
    changed() {
      const changed = dirty;
      dirty = false;
      return changed;
    },
  };
}
