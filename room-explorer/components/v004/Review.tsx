'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Motion } from '../../lib/v001/motion';
import type { Home } from '../../lib/v004/site';
import { aim, toggleObject } from '../../lib/v001/objects';
import Inspector from '../v001/Inspector';

// Keep manual corrections on this browser, scoped to the photo, home and model revision.
export function useRoom(home: Home, nav: Motion | null) {
  const plan = home.plan;
  const key = ['roam', 'v004', home.id, plan.id, plan.version ?? 1].join('.');
  const [choices, set] = useState<Record<string, string[]>>({});
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      if (Array.isArray(saved))
        set((prev) =>
          prev[key]
            ? prev
            : { ...prev, [key]: plan.objects.map((o) => o.id).filter((id) => saved.includes(id)) },
        );
    } catch {
      /* Storage may be disabled in private tabs. */
    }
  }, [key, plan]);
  const hidden = choices[key] ?? empty;
  const room = useMemo(
    () =>
      hidden.length
        ? { ...home, plan: { ...plan, objects: plan.objects.filter((o) => !hidden.includes(o.id)) } }
        : home,
    [home, plan, hidden],
  );
  useLayoutEffect(() => {
    nav?.updatePlan(room.plan);
  }, [nav, room]);
  const toggle = (id: string) => {
    const next = toggleObject(plan, hidden, id);
    set((prev) => ({ ...prev, [key]: next }));
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* The controls still work for this visit. */
    }
  };
  return { room, hidden, toggle };
}
const empty: string[] = [];

export default function Review({
  home,
  nav,
  hidden,
  toggle,
  close,
}: {
  home: Home;
  nav: Motion;
  hidden: string[];
  toggle: (id: string) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = home.plan.modeled ? 'Room objects' : 'Detected objects';
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <div className="lab">
      <dialog
        ref={dialog}
        className="panel-objects review4"
        aria-label={title}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <article>
          <div className="panel-heading">
            <div>
              <div className="overline">{home.title}</div>
              <h2>{title}</h2>
            </div>
            <button className="round" aria-label="Close objects" onClick={close}>
              <X />
            </button>
          </div>
          <Inspector
            plan={home.plan}
            hidden={hidden}
            toggle={toggle}
            pose={nav.pose}
            focus={(item) => {
              nav.cancel();
              aim(item, nav.pose);
              close();
            }}
          />
        </article>
      </dialog>
    </div>
  );
}
