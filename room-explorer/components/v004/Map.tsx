'use client';
import { useRef, useState, memo, useEffect, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  CarFront,
  Building2,
  MapPin,
  House,
  LocateFixed,
  Minus,
  Plus,
  Search,
  UploadCloud,
  X,
  LoaderCircle,
  ArrowLeft,
  Footprints,
} from 'lucide-react';
import type { Journey } from '../../lib/v004/journey';
import { type Point } from '../../lib/navigation';
import {
  address,
  fronts,
  buildings,
  streets,
  rows,
  columns,
  frontOf,
  length,
  type Front,
  type Home,
} from '../../lib/v004/site';
import { streetRoute, walkRoute, tripLength } from '../../lib/v004/routes';
const path = (p: Point[]) => p.map((v) => v.join(',')).join(' ');
const lots = buildings.map((b) => ({ id: b.id, points: path(b.path), f: fronts.get(b.id) }));
const lines = streets.map((s) => ({ points: path(s.path), alley: s.name.startsWith('Public Alley') }));
const choices = Array.from(fronts.values()).sort((a, b) =>
  address(a).localeCompare(address(b), 'en', { numeric: true }),
);
export const distance = (d: number) => (d > 999 ? (d / 1000).toFixed(1) + ' km' : Math.ceil(d) + ' m');
export const describe = (h: Home) => (h.kind === 'house' ? 'House' : 'Apartment · Floor ' + h.floor);
const Base = memo(function Base({ choose }: { choose?: (f: Front) => void }) {
  return (
    <>
      <rect x={-99999} y={-99999} width={199998} height={199998} fill="#e9e8df" />
      <path d="M-500 -116H520" stroke="#b7d5bd" strokeWidth="33" />
      {lines.map((s, i) => (
        <polyline
          key={i}
          points={s.points}
          fill="none"
          stroke={s.alley ? '#f5f4ed' : '#fff'}
          strokeWidth={s.alley ? 3 : 13}
        />
      ))}
      {lots.map(({ id, points, f }) => (
        <polygon
          key={id}
          points={points}
          fill={f ? '#c7cfcb' : '#d9dcd5'}
          stroke="#e9e8df"
          strokeWidth=".75"
          data-building={id}
          className={f && choose ? 'lot' : ''}
          onClick={() => f && choose?.(f)}
        >
          {f && choose && <title>{address(f)}</title>}
        </polygon>
      ))}
    </>
  );
});
function Pin({ p, yaw, size }: { p: Point; yaw: number; size: number }) {
  return (
    <g transform={'translate(' + p.join(' ') + ') rotate(' + (yaw * 180) / Math.PI + ') scale(' + size + ')'}>
      <circle r="1.62" fill="#0279c1" opacity=".16" />
      <path
        d="M0 -1.4L1 1L0 .56L-1 1Z"
        stroke="#fff"
        strokeWidth=".24"
        fill="#146bb0"
        strokeLinejoin="round"
      />
    </g>
  );
}
export function Mini({ j, open }: { j: Journey; open: () => void }) {
  const [x, z] = j.pos,
    w = j.driving ? 226 : 151,
    h = w * 0.59;
  return (
    <button aria-label="Open street map" className="v4mini frost" onClick={open}>
      <svg
        viewBox={[x - w / 2, z - h / 2, w, h].join(' ')}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <Base />
        <polyline
          points={path(j.preview)}
          fill="none"
          stroke="#088b7d"
          strokeWidth={w * 0.022}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx={j.front.door[0]}
          cy={j.front.door[1]}
          r={w * 0.034}
          fill="#17473f"
          stroke="white"
          strokeWidth={w * 0.009}
        />
        <Pin p={j.pos} yaw={j.yaw} size={w * 0.048} />
      </svg>
      <span>
        {j.street}
        <ArrowRight size={15} />
      </span>
    </button>
  );
}
type Props = {
  j: Journey;
  homes: Home[];
  adding: boolean;
  onClose: () => void;
  onSelect: (home: Home, action?: 'walk' | 'drive') => void;
  onAdded: (home: Home) => void;
};
function Upload({ front, back, done }: { front: Front; back: () => void; done: (h: Home) => void }) {
  const [kind, setKind] = useState<Home['kind']>('apartment');
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    setError('');
    setBusy(true);
    const data = new FormData(event.currentTarget);
    data.set('buildingId', front.building.id);
    data.set('file', file);
    data.set('kind', kind);
    if (kind === 'house') data.set('floor', '1');
    try {
      if (file.size > 25 * 1024 * 1024) throw Error('Choose a photo up to 25 MB.');
      const res = await fetch('/service/v004/homes', { method: 'POST', body: data });
      const body = await res.json();
      if (!res.ok)
        throw Error(typeof body.detail === 'string' ? body.detail : 'Check the photo and home details.');
      done(body);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : 'Cannot reach the local reconstruction service.');
    }
  }
  return (
    <form onSubmit={submit} className="v4upload">
      <button type="button" className="quiet" disabled={busy} onClick={back}>
        <ArrowLeft size={15} />
        Change building
      </button>
      <h2>{address(front)}</h2>
      <p>Back Bay · Boston, MA</p>
      <div className="types">
        {(['apartment', 'house'] as const).map((k) => (
          <button key={k} type="button" disabled={busy} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {k === 'house' ? <House /> : <Building2 />}
            {k === 'house' ? 'House' : 'Apartment'}
          </button>
        ))}
      </div>
      <div className="fields">
        <label>
          Home name
          <input name="title" required maxLength={64} placeholder="e.g. The Garden Flat" disabled={busy} />
        </label>
        {kind === 'apartment' && (
          <label>
            Floor
            <input name="floor" type="number" min="1" max="40" defaultValue="2" required disabled={busy} />
          </label>
        )}
      </div>
      <label className="drop">
        <input
          type="file"
          aria-label="360° photo"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            setError('');
            setFile(e.target.files?.[0]);
          }}
        />
        {file ? <Check /> : <UploadCloud />}
        <strong>{file?.name || 'Choose a 360° photo'}</strong>
        <span>Stitched 2:1 · JPEG, PNG or WebP · 25 MB</span>
      </label>
      <p>Use a panorama exported from Insta360. Photos and reconstructed rooms stay on this local server.</p>
      {error && <p role="alert">{error}</p>}
      <button disabled={!file || busy} type="submit" className="mint">
        {busy ? (
          <>
            <LoaderCircle className="spin" />
            Building your room…
          </>
        ) : (
          <>
            Add to map
            <ArrowRight />
          </>
        )}
      </button>
    </form>
  );
}
export default function Atlas({ j, homes, adding, onClose, onSelect, onAdded }: Props) {
  const [pick, setPick] = useState(adding);
  const [front, setFront] = useState<Front | null>(null);
  const [query, search] = useState('');
  const [focus, setFocus] = useState(j.home);
  const [view, set] = useState({ x: 0, z: -64, w: 865 });
  const svg = useRef<SVGSVGElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ x: number; y: number; move: number; a: number; b: number } | null>(null);
  const gone = useRef(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const target = front || frontOf(focus);
  const drive = streetRoute(j.pos, target),
    walk = walkRoute(j.pos, target);
  const byCar = j.driving || length(j.pos, target.door) > 110;
  const route = byCar ? drive : walk;
  const zoom = (k: number) => set((v) => ({ ...v, w: Math.min(1150, Math.max(72, v.w * k)) }));
  const choose = (f: Front) => {
    setFront(f);
    setPick(true);
    set({ x: f.door[0], z: f.door[1], w: 185 });
  };
  const filtering = query.trim().toLowerCase();
  const results = filtering ? choices.filter((c) => address(c).toLowerCase().includes(filtering)) : choices;
  const buttons = (h: Home) => (
    <div className="v4actions">
      <button className={byCar ? undefined : 'mint'} onClick={() => onSelect(h, 'walk')}>
        <Footprints size={17} />
        Walk
      </button>
      <button className={byCar ? 'mint' : undefined} onClick={() => onSelect(h, 'drive')}>
        <CarFront size={17} />
        Drive there
      </button>
    </div>
  );
  return (
    <dialog
      ref={dialog}
      className="v4map"
      aria-label="Back Bay homes"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <div className="map-layout">
        <div className="tiles">
          <svg
            ref={svg}
            viewBox={[view.x - view.w * 0.5, view.z - view.w * 0.32, view.w, view.w * 0.64].join(' ')}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="Map of Boston homes"
            onClickCapture={(e) => {
              if (gone.current) {
                e.stopPropagation();
                gone.current = false;
              }
            }}
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY, a: view.x, b: view.z, move: 0 };
              gone.current = false;
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !e.buttons) return;
              const mx = e.clientX - d.x,
                my = e.clientY - d.y;
              if (Math.hypot(mx, my) < 4 && !gone.current) return;
              gone.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              const scale = e.currentTarget.getScreenCTM()?.a || 1;
              set((v) => ({ ...v, x: d.a - mx / scale, z: d.b - my / scale }));
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onWheel={(e) => zoom(e.deltaY > 0 ? 1.22 : 0.82)}
          >
            <Base choose={choose} />
            {rows.map((r, k) => (
              <text key={k} x={view.x} y={r.at} className="streetLabel" fontSize={Math.min(10, view.w / 48)}>
                {r.name}
              </text>
            ))}
            {columns.map((r, k) => (
              <text
                key={k}
                transform={'translate(' + r.at + ' ' + (view.z + 12) + ') rotate(-90)'}
                className="streetLabel"
                fontSize={Math.min(10, view.w / 48)}
              >
                {r.name}
              </text>
            ))}
            {!pick && (
              <polyline
                points={path(route)}
                stroke="#128876"
                strokeWidth={view.w * 0.006}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
                pointerEvents="none"
              />
            )}
            {(!pick || front) && (
              <polygon
                points={path(target.building.path)}
                fill="#328c7d"
                stroke="#0a5e53"
                strokeWidth={1}
                pointerEvents="none"
              />
            )}
            <Pin p={j.pos} yaw={j.yaw} size={view.w * 0.014} />
            {homes.map((h, k) => {
              const f = frontOf(h),
                active = h === focus && !pick;
              const same = homes.slice(0, k).filter((a) => a.buildingId === h.buildingId).length;
              return (
                <g
                  key={h.id}
                  className="homePin"
                  onClick={() => (pick ? choose(f) : setFocus(h))}
                  transform={
                    'translate(' +
                    (f.door[0] + same * view.w * 0.035) +
                    ' ' +
                    f.door[1] +
                    ') scale(' +
                    view.w * 0.00155 +
                    ')'
                  }
                >
                  <path
                    d="M-11 -6 Q-20 -13 -11 -24 Q0 -34 11 -24 Q20 -13 11 -6 L0 6Z"
                    fill={active ? '#116659' : '#1e3132'}
                    stroke="#fff"
                    strokeWidth="1.8"
                  />
                  <text x="0" y="-10" fill="white" fontSize="14" fontWeight="700" textAnchor="middle">
                    {k + 1}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="atlas-tag">
            <MapPin size={15} />
            Back Bay, Boston
          </div>
          <div className="mapButtons">
            <button aria-label="Zoom in" onClick={() => zoom(0.68)}>
              <Plus />
            </button>
            <button aria-label="Zoom out" onClick={() => zoom(1.5)}>
              <Minus />
            </button>
            <button aria-label="Locate me" onClick={() => set({ x: j.pos[0], z: j.pos[1], w: 278 })}>
              <LocateFixed />
            </button>
          </div>
          <a
            className="credit"
            target="_blank"
            rel="noreferrer"
            href="https://gisportal.boston.gov/arcgis/rest/services/Infrastructure/OpenData/MapServer/8"
          >
            City of Boston GIS
          </a>
        </div>
        <div className="list">
          <button className="x" aria-label="Close map" onClick={onClose}>
            <X />
          </button>
          {pick ? (
            front ? (
              <Upload key={front.building.id} front={front} back={() => setFront(null)} done={onAdded} />
            ) : (
              <>
                <button
                  className="quiet"
                  onClick={() => {
                    setPick(false);
                    search('');
                  }}
                >
                  <ArrowLeft size={15} />
                  All homes
                </button>
                <h2>Add a home</h2>
                <p>Select a building on the map or find its street address.</p>
                <label className="find">
                  <Search size={18} />
                  <input
                    type="search"
                    placeholder="Search street addresses"
                    aria-label="Search street addresses"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
                <div className="choices">
                  {!filtering && (
                    <button onClick={() => choose(j.front)}>
                      <MapPin size={16} /> {address(j.front)} · Selected
                    </button>
                  )}
                  {results.slice(0, 80).map((f) => (
                    <button key={f.building.id} onClick={() => choose(f)}>
                      {address(f)} <small>{f.building.id}</small>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                  {!results.length && <p>No matching buildings in this part of Back Bay.</p>}
                </div>
              </>
            )
          ) : (
            <>
              <div className="overline">Boston · Back Bay</div>
              <h2>Explore homes</h2>
              <p>Sample interiors are illustrative. Choose a home to see the route.</p>
              <div className="homeList">
                {homes.map((h, k) => (
                  <button
                    key={h.id}
                    className="homeRow"
                    aria-pressed={focus.id === h.id}
                    onClick={() => {
                      setFocus(h);
                      set({ x: 0, z: -64, w: 865 });
                    }}
                  >
                    <div className="rowPhoto" style={{ backgroundImage: 'url("' + h.plan.photo + '")' }}>
                      <b>{k + 1}</b>
                    </div>
                    <div>
                      <strong>{h.title}</strong>
                      <span>{address(frontOf(h))}</span>
                      <small>
                        {describe(h)} · {h.demo ? 'Demo' : 'Local'}
                      </small>
                    </div>
                  </button>
                ))}
              </div>
              <button className="addRow" onClick={() => setPick(true)}>
                <Plus size={17} />
                Add home
              </button>
              <div className="routeInfo">
                <span>
                  {byCar ? 'Drive' : 'Walk'} · {distance(tripLength(route))}
                </span>
                <button onClick={() => onSelect(focus)}>
                  Set destination <ArrowRight size={15} />
                </button>
              </div>
              {buttons(focus)}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
