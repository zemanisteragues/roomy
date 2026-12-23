'use client';
import Atlas7 from '../v007/Atlas';
import Link from 'next/link';
import { DistrictMap, stopLabel } from '../v006/Atlas';
import { isCity } from '../../lib/v006/isCity';
import { MapLayer } from './campus/MapLayer';
import { useMemo, useRef, useState, memo, useEffect, type FormEvent } from 'react';
import {
  ArrowRight,
  Landmark,
  GraduationCap,
  Waves,
  DoorOpen,
  Trees,
  Zap,
  Maximize2,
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
import type { Journey } from '../../lib/v005/journey';
import { type Point } from '../../lib/navigation';
import {
  address,
  grid,
  bounds,
  fronts,
  buildings,
  streets,
  rows,
  columns,
  length,
  type Front,
  type Home,
} from '../../lib/v005/site';
import { streetRoute, walkRoute, tripLength } from '../../lib/v005/routes';
const backBay = {
  x: (bounds.left + bounds.right) / 2,
  z: (bounds.top + bounds.bottom) / 2,
  w: Math.max(bounds.right - bounds.left, (bounds.bottom - bounds.top) / 0.64) * 1.04,
};
const path = (p: Point[]) => p.map((v) => v.join(',')).join(' ');
const lots = buildings.map((b) => ({
  id: b.id,
  points: path(b.path),
  f: fronts.get(b.id),
  center: b.path[0],
}));
const lines = streets.map((s) => ({ points: path(s.path), alley: s.name.startsWith('Public Alley') }));
const collator = new Intl.Collator('en', { numeric: true });
const backBayChoices = Array.from(fronts.values()).sort((a, b) => collator.compare(address(a), address(b)));
export const distance = (d: number) => (d > 999 ? (d / 1000).toFixed(1) + ' km' : Math.ceil(d) + ' m');
export const describe = (h: Home) =>
  h.venue
    ? h.venue === 'cafe'
      ? 'Café'
      : h.venue === 'garage'
        ? 'Parking garage'
        : 'Market'
    : h.kind === 'house'
      ? 'House'
      : 'Apartment · Floor ' + h.floor;
// Roads beyond the city extract follow the same axes as the streamed blocks.
function Extension({ x, z, mini }: { x: number; z: number; mini: boolean }) {
  const ix = grid.indexX(x),
    iz = grid.indexZ(z);
  const span = mini ? 4 : 22;
  const lines = [];
  for (let i = -span; i <= span; i++) {
    lines.push(
      'M' + grid.crossX(ix + i) + ' ' + (z - 4000) + 'v8000',
      'M' + (x - 4500) + ' ' + grid.crossZ(iz + i) + 'h9000',
    );
  }
  return (
    <>
      <path d={lines.join(' ')} stroke="#f9faf5" strokeWidth="12" opacity=".72" />
      <rect
        x={bounds.left}
        y={bounds.top}
        width={bounds.right - bounds.left}
        height={bounds.bottom - bounds.top}
        fill="#e9e8df"
      />
    </>
  );
}
const Base = memo(function Base({
  choose,
  tileX,
  tileZ,
  areaX = 0,
  areaZ = 0,
}: {
  areaX?: number;
  areaZ?: number;
  choose?: (f: Front) => void;
  tileX?: number;
  tileZ?: number;
}) {
  const visible =
    tileX === undefined || tileZ === undefined
      ? lots
      : lots.filter(
          ({ center: [x, z] }) => Math.abs(x - tileX * 120) < 285 && Math.abs(z - tileZ * 120) < 235,
        );
  return (
    <>
      <rect x={-99999} y={-99999} width={199998} height={199998} fill="#dfe4dd" />
      <Extension
        x={tileX === undefined ? areaX * 500 : tileX * 120}
        z={tileZ === undefined ? areaZ * 500 : tileZ * 120}
        mini={tileX !== undefined}
      />
      <path d={`M${bounds.left} -116H${bounds.right}`} stroke="#bdd2a5" strokeWidth="33" />
      {lines.map((s, i) => (
        <polyline
          key={i}
          points={s.points}
          fill="none"
          stroke={s.alley ? '#f5f4ed' : '#fff'}
          strokeWidth={s.alley ? 3 : 13}
        />
      ))}
      {visible.map(({ id, points, f }) => (
        <polygon
          key={id}
          points={points}
          fill={f ? '#b5c5c2' : '#cdd5cd'}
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
        {isCity(j.campus) ? (
          <DistrictMap
            city={j.campus}
            tx={Math.round(x / 120) * 120}
            tz={Math.round(z / 120) * 120}
            range={160}
          />
        ) : j.campus ? (
          <MapLayer campus={j.campus} tileX={Math.round(x / 120)} tileZ={Math.round(z / 120)} />
        ) : (
          <Base tileX={Math.round(x / 120)} tileZ={Math.round(z / 120)} />
        )}
        <polyline
          points={path(j.preview)}
          fill="none"
          stroke={isCity(j.campus) && j.campus.v007 ? '#ffb767' : '#bd712c'}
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
  onSelect: (home: Home, action?: 'walk' | 'drive' | 'fast' | 'door') => void;
  onAdded: (home: Home) => void;
};
function Upload({
  front,
  back,
  done,
  area,
}: {
  area: string;
  front: Front;
  back: () => void;
  done: (h: Home) => void;
}) {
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
      const res = await fetch(area === 'Boston' ? '/service/v006/homes' : '/service/v005/homes', {
        method: 'POST',
        body: data,
      });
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
      <p>{area} · Boston, MA</p>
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
export default function Atlas(props: Props) {
  const city = props.j.campus;
  return isCity(city) && city.v007 ? <Atlas7 {...props} city={city} /> : <PreviousAtlas {...props} />;
}
function PreviousAtlas({ j, homes, adding, onClose, onSelect, onAdded }: Props) {
  const { campus, resolve: frontOf } = j;
  const city = isCity(campus) ? campus : undefined;
  const area = city ? 'Boston' : campus ? 'UMass Boston' : 'Back Bay';
  const coverage = city ? { x: -2200, z: -2300, w: 7490 } : campus ? { x: -295, z: 6, w: 3000 } : backBay;
  const [pick, setPick] = useState(adding);
  const choices = useMemo(
    () =>
      !pick
        ? []
        : campus
          ? [...campus.fronts.values()].sort((a, b) => collator.compare(address(a), address(b)))
          : backBayChoices,
    [campus, pick],
  );
  const [front, setFront] = useState<Front | null>(null);
  const [query, search] = useState('');
  const [focus, setFocus] = useState(j.home);
  const [spot, setSpot] = useState<Point | null>(null);
  const [view, set] = useState(city ? coverage : campus && !adding ? { x: 13, z: -55, w: 1710 } : coverage);
  const [water, setWater] = useState(false);
  const jump = (pos: Point, yaw: number, pitch = 0) => {
    j.explore(pos, yaw);
    j.pitch = pitch;
    onClose();
  };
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
  const drive = campus ? [] : streetRoute(j.pos, target),
    walk = campus ? [] : walkRoute(j.pos, target);
  const byCar = j.driving || length(j.pos, target.door) > 110;
  const route = city && !pick ? city.route(j.pos, target.step) : byCar ? drive : walk;
  const zoom = (k: number) => set((v) => ({ ...v, w: Math.min(coverage.w * 1.25, Math.max(72, v.w * k)) }));
  const choose = (f: Front) => {
    setFront(f);
    setPick(true);
    set({ x: f.door[0], z: f.door[1], w: 185 });
  };
  const filtering = query.trim().toLowerCase();
  const results = filtering ? choices.filter((c) => address(c).toLowerCase().includes(filtering)) : choices;
  const buttons = (h: Home) => (
    <div className="v4actions">
      {campus ? (
        <button className="mint" onClick={() => onSelect(h, 'door')}>
          <DoorOpen size={17} />
          Go to door
        </button>
      ) : (
        <>
          <button className={byCar ? undefined : 'mint'} onClick={() => onSelect(h, 'walk')}>
            <Footprints size={17} />
            Walk
          </button>
          <button className={byCar ? 'mint' : undefined} onClick={() => onSelect(h, 'drive')}>
            <CarFront size={17} />
            Drive there
          </button>
        </>
      )}
      <button className="jump5" onClick={() => onSelect(h, 'fast')}>
        <Zap size={17} />
        Fast travel
      </button>
    </div>
  );
  return (
    <dialog
      ref={dialog}
      className="v4map"
      aria-label={area + ' homes'}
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
            viewBox={[
              view.x - view.w * 0.5,
              view.z - view.w * (city ? 0.49 : 0.32),
              view.w,
              view.w * (city ? 0.98 : 0.64),
            ].join(' ')}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label="Map of Boston homes"
            onClickCapture={(e) => {
              if (gone.current) {
                e.stopPropagation();
                gone.current = false;
              }
            }}
            onClick={(e) => {
              const el = e.target as Element;
              if ((pick && !city) || el.closest('.homePin, .stop5')) return;
              const matrix = e.currentTarget.getScreenCTM();
              if (!matrix) return;
              const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
              if (city && pick) {
                if (!el.closest('.lot'))
                  set({ x: point.x, z: point.y, w: Math.max(115, Math.min(580, view.w * 0.55)) });
                return;
              }
              const front = (campus?.fronts ?? fronts).get(el.getAttribute('data-building') || '');
              if (campus && !campus.onLand(point.x, point.y)) {
                setSpot(null);
                setWater(true);
                return;
              }
              setWater(false);
              setSpot(j.landing(front?.step ?? [point.x, point.y]));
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
            {city ? (
              <DistrictMap
                city={city}
                tx={Math.round(view.x / 128) * 128}
                tz={Math.round(view.z / 128) * 128}
                range={view.w > 1200 ? 0 : Math.ceil(view.w / 128) * 128}
                choose={pick ? choose : undefined}
              />
            ) : campus ? (
              <MapLayer campus={campus} choose={pick ? choose : undefined} />
            ) : (
              <>
                <Base
                  choose={pick ? choose : undefined}
                  areaX={Math.round(view.x / 500)}
                  areaZ={Math.round(view.z / 500)}
                />
                {rows.map((r, k) => (
                  <text
                    key={k}
                    x={view.x + view.w * 0.154}
                    y={r.at}
                    className="streetLabel"
                    fontSize={Math.min(24, view.w / 51)}
                  >
                    {r.name}
                  </text>
                ))}
                {columns.map((r, k) => (
                  <text
                    key={k}
                    transform={'translate(' + r.at + ' ' + (view.z + view.w * 0.095) + ') rotate(-90)'}
                    className="streetLabel"
                    fontSize={Math.min(24, view.w / 51)}
                  >
                    {r.name}
                  </text>
                ))}
              </>
            )}
            {!pick && (!campus || city) && (
              <polyline
                points={path(route)}
                stroke="#c17032"
                strokeWidth={view.w * (city ? 0.0048 : 0.006)}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
                pointerEvents="none"
              />
            )}
            {(!pick || front) && (
              <polygon
                points={path(target.building.path)}
                fill="#df9859"
                stroke="#87502b"
                strokeWidth={1}
                pointerEvents="none"
              />
            )}
            {campus && !pick && (
              <>
                <text
                  x={620}
                  y={80}
                  fontSize={Math.min(40, view.w / 46)}
                  fill="#39748f"
                  textAnchor="middle"
                  fontStyle="italic"
                  pointerEvents="none"
                >
                  Dorchester Bay
                </text>
                {campus.stops.map((stop, i) => (
                  <g
                    className="stop5"
                    key={stop.name}
                    transform={
                      'translate(' +
                      stop.pos.join(' ') +
                      ') scale(' +
                      (city ? view.w / 540 : Math.min(view.w / 640, 3.5)) +
                      ')'
                    }
                    onClick={() => jump(stop.pos, stop.yaw, stop.pitch)}
                  >
                    <circle r={9} fill="#194954" stroke="#fff" strokeWidth={1.8} />
                    <text fill="#fff" textAnchor="middle" fontSize="10" fontWeight="700" y="3.6">
                      {String.fromCharCode(65 + i)}
                    </text>
                    {(view.w < 2050 ||
                      (city &&
                        !['JFK Library', 'HarborWalk', 'University Drive', 'Harbor Point'].includes(
                          stop.name,
                        ))) && (
                      <text
                        className="stopLabel5"
                        {...(city ? stopLabel(stop.name) : { y: i === 0 ? 23 : -14 })}
                      >
                        {stop.name}
                      </text>
                    )}
                  </g>
                ))}
              </>
            )}
            <Pin p={j.pos} yaw={j.yaw} size={city ? view.w * 0.016 : Math.min(view.w * 0.014, 15)} />
            {homes.map((h, k) => {
              const f = frontOf(h),
                active = h === focus && !pick;
              const same = homes.slice(0, k).filter((a) => a.buildingId === h.buildingId).length;
              return (
                <g
                  key={h.id}
                  className="homePin"
                  onClick={() => {
                    if (pick) choose(f);
                    else {
                      setSpot(null);
                      setWater(false);
                      setFocus(h);
                    }
                  }}
                  transform={
                    'translate(' +
                    (f.door[0] + same * view.w * 0.035) +
                    ' ' +
                    f.door[1] +
                    ') scale(' +
                    (city ? Math.min(view.w * 0.0018, 8) : Math.min(view.w * 0.00155, 1.5)) +
                    ')'
                  }
                >
                  <path
                    d="M-11 -6 Q-20 -13 -11 -24 Q0 -34 11 -24 Q20 -13 11 -6 L0 6Z"
                    fill={active ? '#ba6128' : '#1e3132'}
                    stroke="#fff"
                    strokeWidth="1.8"
                  />
                  <text x="0" y="-10" fill="white" fontSize="14" fontWeight="700" textAnchor="middle">
                    {k + 1}
                  </text>
                </g>
              );
            })}
            {spot && !pick && (
              <g
                transform={'translate(' + spot.join(' ') + ') scale(' + view.w / 600 + ')'}
                pointerEvents="none"
              >
                <circle r="14" fill="#0a6fbc" opacity=".24" />
                <circle r="7" fill="#0a6fbc" stroke="white" strokeWidth="2" />
              </g>
            )}
          </svg>
          {spot && !pick && (
            <button
              className="explore5"
              onClick={() => {
                j.explore(spot);
                onClose();
              }}
            >
              <Footprints size={17} /> Explore here
            </button>
          )}
          {city ? (
            <div className="atlas-tag terrainTag">
              <MapPin size={15} /> Boston · 6.8 × 6.6 km
            </div>
          ) : (
            <div className="atlas-tag areas5">
              <Link prefetch={false} href="/v005" aria-current={!campus ? 'page' : undefined}>
                <MapPin size={15} />
                Back Bay
              </Link>
              <Link prefetch={false} href="/v005/umass" aria-current={campus ? 'page' : undefined}>
                <GraduationCap size={17} />
                UMass Boston
              </Link>
            </div>
          )}
          {water && !pick && <span className="water5">Pick a spot on land</span>}
          <div className="mapButtons">
            <button aria-label="Show full map" onClick={() => set(coverage)}>
              <Maximize2 />
            </button>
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
              <Upload
                area={area}
                key={front.building.id}
                front={front}
                back={() => setFront(null)}
                done={onAdded}
              />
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
                <p>
                  {city
                    ? 'Tap the map to zoom in and select an outline, or search by address.'
                    : 'Select a building on the map or find its street address.'}
                </p>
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
                  {!results.length && <p>No matching buildings in this area.</p>}
                </div>
              </>
            )
          ) : (
            <>
              <div className="overline">
                Boston · {city ? 'Massachusetts' : campus ? 'Columbia Point' : 'Back Bay'}
              </div>
              <h2>{city ? 'Hill to harbor' : campus ? 'UMass Boston' : 'Explore homes'}</h2>
              <p>
                {campus
                  ? 'Jump to a landmark or tap the map to explore.'
                  : 'Choose a home or tap the map to explore on foot.'}
              </p>
              <div className="homeList">
                {campus && (
                  <>
                    {campus.stops.map((stop, i) => {
                      const Icon =
                        (
                          {
                            'Campus Center': GraduationCap,
                            'UMass Boston': GraduationCap,
                            'JFK Library': Landmark,
                            'Beacon Hill': Landmark,
                            'Dorchester Heights': Landmark,
                            HarborWalk: Waves,
                            'Fort Point': Waves,
                            'University Drive': CarFront,
                            'Campus quad': Trees,
                            'Boston Common': Trees,
                            'Mission Hill': Trees,
                          } as Record<string, typeof MapPin>
                        )[stop.name] ?? Building2;
                      return (
                        <button
                          className="stopRow5"
                          key={stop.name}
                          onClick={() => jump(stop.pos, stop.yaw, stop.pitch)}
                        >
                          <span>{String.fromCharCode(65 + i)}</span>
                          <Icon size={18} />
                          <div>
                            <strong>{stop.name}</strong>
                            <small>
                              {stop.description}
                              {city ? ' · ' + Math.round(city.ground(...stop.pos)) + ' m' : ''}
                            </small>
                          </div>
                          <ArrowRight size={16} />
                        </button>
                      );
                    })}
                    <div className="overline homeLabel5">Homes</div>
                  </>
                )}
                {homes.map((h, k) => (
                  <button
                    key={h.id}
                    className="homeRow"
                    aria-pressed={focus.id === h.id}
                    onClick={() => {
                      setSpot(null);
                      setWater(false);
                      setFocus(h);
                      const [x, z] = frontOf(h).door;
                      set({
                        x: (x + j.pos[0]) / 2,
                        z: (z + j.pos[1]) / 2,
                        w: Math.max(540, Math.abs(x - j.pos[0]) * 1.32, Math.abs(z - j.pos[1]) * 2),
                      });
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
              <button
                className="addRow"
                onClick={() => {
                  setSpot(null);
                  setPick(true);
                }}
              >
                <Plus size={17} />
                Add home
              </button>
              <div className="routeInfo">
                <span className={campus ? 'campusHome5' : undefined}>
                  {city && route.length > 1
                    ? 'By road · ' + distance(tripLength(route))
                    : campus
                      ? focus.title
                      : (byCar ? 'Drive' : 'Walk') + ' · ' + distance(tripLength(route))}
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
