'use client';
import { useRef, useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Building2,
  CarFront,
  Check,
  ChevronRight,
  Compass,
  DoorOpen,
  Footprints,
  House,
  Layers3,
  LocateFixed,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  Search,
  Star,
  X,
  Zap,
} from 'lucide-react';
import { address, length, type Front, type Home } from '../../lib/v005/site';
import type { Journey } from '../../lib/v005/journey';
import type { City } from '../../lib/v006/city';
import type { Point } from '../../lib/navigation';
import { tripLength } from '../../lib/v005/routes';
import { DistrictMap } from '../v006/Atlas';
import { atlasLayout } from '../../lib/v007/atlas';
import { Studio } from './Plan';
import { distance, describe } from '../v005/Map';

type Props = {
  city: City;
  j: Journey;
  homes: Home[];
  adding: boolean;
  onClose: () => void;
  onSelect: (h: Home, action?: 'door' | 'fast') => void;
  onAdded: (h: Home) => void;
};
type Saved = { name: string; p: Point };
function favorites(): Saved[] {
  try {
    const list = JSON.parse(localStorage.getItem('roam.pins') || '[]');
    if (Array.isArray(list))
      return list.filter(
        (v) =>
          typeof v?.name === 'string' && Array.isArray(v.p) && v.p.length === 2 && v.p.every(Number.isFinite),
      );
  } catch {}
  return [];
}
const key = 'roam.pins';
const numbers = (path: Point[]) => path.map((v) => v.join(',')).join(' ');
const districts: [string, number, number][] = [
  ['CHARLESTOWN', -1820, -6520],
  ['EAST BOSTON', 874, -6730],
  ['BOSTON HARBOR', 1630, -4080],
  ['BACK BAY', -3680, -4320],
  ['SOUTH END', -3350, -2610],
  ['FENWAY', -5010, -3620],
  ['SEAPORT', -580, -3770],
  ['DORCHESTER', -2480, 120],
  ['ROXBURY', -4120, -1240],
  ['SOUTH BOSTON', -440, -2640],
  ['DOWNTOWN', -1660, -5050],
  ['COLUMBIA POINT', -440, 585],
  ['Dorchester Bay', 530, -1230],
];
const tabs = ['Places', 'Homes', 'Saved'] as const;
export default function Atlas({ city, j, homes, adding, onClose, onSelect, onAdded }: Props) {
  const ref = useRef<HTMLDialogElement>(null),
    svg = useRef<SVGSVGElement>(null);
  const [editing, edit] = useState<Home>();
  const [pick, setPick] = useState(adding),
    [front, setFront] = useState<Front>();
  const [saved, save] = useState(favorites);
  const [tab, setTab] = useState<(typeof tabs)[number]>('Places'),
    [query, search] = useState('');
  const [focus, setFocus] = useState(j.home),
    [spot, mark] = useState<Point>(),
    [water, warn] = useState(false);
  const [light, toggle] = useState(false);
  const [{ width, height }, resize] = useState({ width: 740, height: 660 });
  const aspect = width / height;
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    const s = svg.current;
    if (!s) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) resize({ width, height });
    });
    observer.observe(s);
    return () => observer.disconnect();
  }, [front]);
  const b = city.bounds;
  const extent = { x: (b.left + b.right) / 2, z: (b.top + b.bottom) / 2, w: 0 };
  const [v, set] = useState(extent);
  const w = v.w || Math.max(b.right - b.left, (b.bottom - b.top) * aspect) * 1.085,
    h = w / aspect;
  const unit = w / width;
  const zoom = (k: number) => set({ ...v, w: Math.max(78, Math.min(12000, w * k)) });
  const drag = useRef<{ x: number; y: number; a: number; b: number; moved: boolean }>(null);
  const visit = (p: Point, yaw?: number, pitch = 0) => {
    j.explore(p, yaw);
    j.pitch = pitch;
    onClose();
  };
  const target = j.resolve(focus);
  const route = useMemo(() => (pick ? [] : city.route(j.pos, target.step)), [pick, city, target, j]);
  const match = query.toLowerCase().trim();
  const choices = useMemo(
    () =>
      pick || match
        ? [...city.fronts.values()]
            .filter((f) => !match || address(f).toLowerCase().includes(match))
            .slice(0, 65)
        : [],
    [match, city, pick],
  );
  const visible = homes.filter(
    (h) => !match || (h.title + ' ' + address(j.resolve(h))).toLowerCase().includes(match),
  );
  const listStops = city.stops.filter(
    (s) => !match || (s.name + ' ' + s.description).toLowerCase().includes(match),
  );
  const select = (home: Home, group: Home[] = []) => {
    if (pick) return setFront(j.resolve(home));
    setFocus(home);
    warn(false);
    mark(undefined);
    setTab('Homes');
    search('');
    if (group.length > 1) {
      const doors = group.map((h) => j.resolve(h).door);
      const xs = doors.map((p) => p[0]),
        zs = doors.map((p) => p[1]);
      const left = Math.min(...xs),
        top = Math.min(...zs);
      const dx = Math.max(...xs) - left,
        dz = Math.max(...zs) - top;
      set({ x: left + dx / 2, z: top + dz / 2, w: Math.min(w, Math.max(98, dx * 1.5, dz * aspect * 1.65)) });
      return;
    }
    const [x, z] = j.resolve(home).door;
    set({ x, z, w: 365 });
  };
  const toggleSave = (p: Point) => {
    const items = saved.some((s) => length(s.p, p) < 2)
      ? saved.filter((s) => length(s.p, p) >= 2)
      : [...saved, { p, name: city.areaName(p) }];
    save(items);
    try {
      localStorage.setItem(key, JSON.stringify(items));
    } catch {}
  };
  const isSaved = (p: Point) => saved.some((s) => length(s.p, p) < 2);
  const marker = spot ?? j.pos;

  const stops = [...city.stops].sort((a, b) => Number(b.name === 'Back Bay') - Number(a.name === 'Back Bay'));
  const sorted = pick ? [] : [...homes].sort((a, b) => Number(b.id === focus.id) - Number(a.id === focus.id));
  const { pins, places, names } = atlasLayout(
    [v.x, v.z],
    unit,
    width,
    height,
    j.pos,
    sorted.map((home) => ({ id: home.id, door: j.resolve(home).door })),
    [...saved.map((s) => s.p), ...(j.parked ? [j.parked.p] : [])],
    pick ? [] : stops,
    w > 3100 ? districts : [],
  );
  return (
    <dialog
      ref={ref}
      className="v4map atlas7"
      aria-label="Boston homes"
      onCancel={(e) => {
        e.preventDefault();
        if (front) {
          edit(undefined);
          setFront(undefined);
        } else onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {front ? (
        <Studio
          front={front}
          editing={editing}
          done={onAdded}
          back={() => {
            edit(undefined);
            setFront(undefined);
          }}
          close={onClose}
        />
      ) : (
        <div className="map-layout">
          <div className={'tiles' + (light ? ' light7' : '')}>
            <svg
              ref={svg}
              viewBox={[v.x - w / 2, v.z - h / 2, w, h].join(' ')}
              role="img"
              aria-label="Map of Boston homes"
              onPointerDown={(e) => {
                drag.current = { x: e.clientX, y: e.clientY, a: v.x, b: v.z, moved: false };
              }}
              onPointerMove={(e) => {
                const d = drag.current;
                if (!e.buttons || !d) return;
                const dx = e.clientX - d.x,
                  dy = e.clientY - d.y;
                if (Math.hypot(dx, dy) < 4 && !d.moved) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                d.moved = true;
                const scale = e.currentTarget.getScreenCTM()!.a;
                set({
                  x: Math.max(b.left, Math.min(b.right, d.a - dx / scale)),
                  z: Math.max(b.top, Math.min(b.bottom, d.b - dy / scale)),
                  w,
                });
              }}
              onClickCapture={(e) => {
                if (drag.current?.moved) e.stopPropagation();
                drag.current = null;
              }}
              onClick={(e) => {
                if ((e.target as Element).closest('.homePin,.stop5,.lot')) return;
                const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                  e.currentTarget.getScreenCTM()!.inverse(),
                );
                if (pick) {
                  set({ x: p.x, z: p.y, w: Math.max(120, Math.min(520, w * 0.6)) });
                  return;
                }
                const ok = city.onLand(p.x, p.y);
                warn(!ok);
                mark(ok ? j.landing([p.x, p.y]) : undefined);
              }}
              onWheel={(e) => zoom(e.deltaY > 0 ? 1.23 : 0.81)}
            >
              <DistrictMap
                city={city}
                tx={Math.round(v.x / 128) * 128}
                tz={Math.round(v.z / 128) * 128}
                range={w > 1250 ? 0 : Math.ceil(Math.max(h, w) / 200) * 140}
                choose={pick ? setFront : undefined}
                light={light}
              />
              {names.map(([name, x, y]) => {
                const bay = name === 'Dorchester Bay';
                return (
                  <text
                    key={name}
                    x={x}
                    y={y}
                    fontSize={unit * (bay ? 14 : 10.5)}
                    pointerEvents="none"
                    fontStyle={bay ? 'italic' : undefined}
                    fill={bay ? (light ? '#1d5577' : '#7cbcd6') : light ? '#33595b' : '#cce4df'}
                    fontWeight={bay ? undefined : '700'}
                    letterSpacing={bay ? undefined : unit * 1.5}
                    textAnchor="middle"
                  >
                    {name}
                  </text>
                );
              })}
              {!pick &&
                route.length > 1 &&
                [7, 3.5].map((n) => (
                  <polyline
                    key={n}
                    points={numbers(route)}
                    stroke={n === 7 ? '#182838' : '#ffb460'}
                    strokeWidth={n * unit}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    fill="none"
                    pointerEvents="none"
                  />
                ))}
              {!pick && <polygon points={numbers(target.building.path)} fill="#ffaf65" opacity=".9" />}
              {!pick &&
                stops.map((s) => {
                  const [x, y] = s.pos;
                  const visible = places.find((p) => p.name === s.name);
                  if (!visible) return null;
                  return (
                    <g
                      key={s.name}
                      className="stop5"
                      transform={'translate(' + x + ' ' + y + ') scale(' + unit + ')'}
                      onClick={() => visit(s.pos, s.yaw, s.pitch)}
                    >
                      <title>{s.name}</title>
                      <circle r="9.5" fill="#103d42" stroke="#72dfc4" strokeWidth="2" />
                      <circle r="3.1" fill="#a7fae0" />
                      {!!visible.dy && (
                        <text
                          textAnchor="middle"
                          y={visible.dy}
                          fontSize="12"
                          fontWeight="700"
                          fill="white"
                          stroke="#122731"
                          paintOrder="stroke"
                          strokeWidth="3.8"
                        >
                          {s.name}
                        </text>
                      )}
                    </g>
                  );
                })}
              {saved.map(({ p, name }, i) => (
                <g
                  key={i}
                  className="stop5"
                  transform={'translate(' + p.join(' ') + ') scale(' + unit + ')'}
                  onClick={() => {
                    warn(false);
                    mark(p);
                  }}
                >
                  <title>{name}</title>
                  <Star size={23} x={-11.5} y={-11.5} fill="#fcd98c" color="#452e01" />
                </g>
              ))}
              {j.parked && (
                <g transform={'translate(' + j.parked.p.join(' ') + ') scale(' + unit + ')'}>
                  <circle r={15} fill="#1669ac" />
                  <CarFront size={19} x={-9.5} y={-10} color="#fff" />
                </g>
              )}
              {!pick &&
                pins.map(({ id, door, lift, ids }) => {
                  const home = sorted.find((h) => h.id === id)!;
                  const active = home.id === focus.id;
                  const group = sorted.filter((h) => ids.includes(h.id));
                  return (
                    <g
                      key={id}
                      className="homePin"
                      data-count={ids.length}
                      onClick={() => select(home, group)}
                      transform={
                        'translate(' + door[0] + ' ' + (door[1] - lift * unit) + ') scale(' + unit + ')'
                      }
                    >
                      <title>{group.map((h) => h.title).join(' · ')}</title>
                      {lift > 0 && <line y1={6} y2={6 + lift} stroke="#e8f3ef" strokeWidth={1.5} />}
                      <path
                        d="M0 6Q-15 -6 -15 -13A15 15 0 1 1 15 -13Q15 -6 0 6Z"
                        fill={active ? '#ffc87d' : '#e8f3ef'}
                        stroke="#142831"
                        strokeWidth="1.8"
                      />
                      {ids.length > 1 ? (
                        <text x="0" y="-8" textAnchor="middle" fill="#173941" fontSize="14" fontWeight="800">
                          {ids.length}
                        </text>
                      ) : home.venue ? (
                        <Building2 x={-8} y={-21} size={16} color="#173941" />
                      ) : (
                        <House x={-8} y={-21} size={16} color="#173941" />
                      )}
                    </g>
                  );
                })}
              <g
                pointerEvents="none"
                transform={
                  'translate(' +
                  j.pos.join(' ') +
                  ') rotate(' +
                  (j.yaw * 180) / Math.PI +
                  ') scale(' +
                  unit +
                  ')'
                }
              >
                <circle r={24} fill="#359bff" opacity=".23" />
                <path d="M0 -15L11 11L0 6L-11 11Z" fill="#268ee1" stroke="#fff" strokeWidth="2" />
              </g>
              {spot && (
                <circle
                  cx={spot[0]}
                  cy={spot[1]}
                  r={unit * 8}
                  fill="#0cb4a0"
                  stroke="white"
                  strokeWidth={unit * 2}
                />
              )}
            </svg>
            <button className="layers7" onClick={() => toggle(!light)}>
              <Layers3 size={16} />
              {light ? 'Terrain' : 'Streets'}
            </button>
            <div className="north7">
              <Compass size={20} />N
            </div>
            <div className="mapButtons">
              <button aria-label="Show full map" onClick={() => set(extent)}>
                <Maximize2 />
              </button>
              <button aria-label="Zoom in" onClick={() => zoom(0.66)}>
                <Plus />
              </button>
              <button aria-label="Zoom out" onClick={() => zoom(1.5)}>
                <Minus />
              </button>
              <button aria-label="Locate me" onClick={() => set({ x: j.pos[0], z: j.pos[1], w: 325 })}>
                <LocateFixed />
              </button>
            </div>
            {water && !pick && <span className="water5">Pick a spot on land</span>}
            {spot && !pick && (
              <div className="mark7">
                <button onClick={() => visit(spot)}>
                  <Footprints size={17} />
                  Explore here
                </button>
                <button
                  aria-label={isSaved(spot) ? 'Remove favorite' : 'Save favorite'}
                  onClick={() => toggleSave(spot)}
                >
                  <Star fill={isSaved(spot) ? 'currentColor' : 'none'} size={18} />
                </button>
                <button aria-label="Clear pin" onClick={() => mark(undefined)}>
                  <X size={16} />
                </button>
              </div>
            )}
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
              <X size={18} />
            </button>
            <div className="overline">{pick ? 'Choose a building' : 'Massachusetts · USA'}</div>
            <h2>{pick ? 'Add a home' : 'Explore Boston'}</h2>
            <label className="find">
              <Search size={17} />
              <input
                aria-label="Search street addresses"
                placeholder={pick ? 'Search street addresses' : 'Places, homes or addresses'}
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {pick ? (
              <>
                <button
                  className="quiet"
                  onClick={() => {
                    setPick(false);
                    search('');
                  }}
                >
                  <ArrowLeft size={15} /> All homes
                </button>
                <p>
                  Zoom in to choose a building, or search by address. Add your floor plan and Insta360 photos
                  next.
                </p>
              </>
            ) : (
              <div className="tabs7">
                {tabs.map((t) => (
                  <button
                    key={t}
                    aria-pressed={t === tab}
                    onClick={() => {
                      setTab(t);
                      search('');
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
            <div className="homeList">
              {!pick && tab === 'Saved' && !match && (
                <>
                  <button className="stopRow5" onClick={() => toggleSave(marker)}>
                    <Star size={19} fill={isSaved(marker) ? 'currentColor' : 'none'} />
                    {isSaved(marker) ? 'Remove' : 'Save'} {spot ? 'selected pin' : 'my location'}
                  </button>
                  {j.parked && (
                    <button
                      className="stopRow5"
                      onClick={() => {
                        const p = j.parked!.p;
                        set({ x: p[0], z: p[1], w: 138 });
                        mark(j.landing(p));
                      }}
                    >
                      <CarFront size={19} />
                      Locate parked car
                    </button>
                  )}
                  {saved.map(({ p, name }, i) => (
                    <div className="saved7" key={i}>
                      <button onClick={() => visit(p)}>
                        <Bookmark size={16} />
                        {name}
                      </button>
                      <button aria-label={'Remove ' + name} onClick={() => toggleSave(p)}>
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                  {!saved.length && <p>Tap a spot on the map and use the star to save it on this device.</p>}
                </>
              )}
              {!pick &&
                (match || tab === 'Places') &&
                listStops.map((s) => (
                  <button key={s.name} className="stopRow5" onClick={() => visit(s.pos, s.yaw, s.pitch)}>
                    <MapPin size={20} />
                    <div>
                      <strong>{s.name}</strong>
                      <small>{s.description}</small>
                    </div>
                    <ArrowRight size={16} />
                  </button>
                ))}
              {!pick &&
                (match || tab === 'Homes') &&
                visible.map((home) => (
                  <button
                    key={home.id}
                    className="homeRow"
                    aria-pressed={focus.id === home.id}
                    onClick={() => select(home)}
                  >
                    <div className="rowPhoto" style={{ backgroundImage: 'url(' + home.plan.photo + ')' }} />
                    <div>
                      <strong>{home.title}</strong>
                      <span>{address(j.resolve(home))}</span>
                      <small>
                        {describe(home)}
                        {home.layout ? ' · ' + home.layout.rooms.length + ' rooms' : ''}
                        {home.demo ? ' · Demo' : ''}
                      </small>
                    </div>
                  </button>
                ))}
              {pick && !match && (
                <button className="stopRow5" onClick={() => setFront(j.front)}>
                  <Check size={17} />
                  {address(j.front)} · Selected
                </button>
              )}
              {choices.map((f) => (
                <button
                  className="stopRow5"
                  key={f.building.id}
                  onClick={() => {
                    if (pick) setFront(f);
                    else {
                      set({ x: f.door[0], z: f.door[1], w: 173 });
                      mark(f.step);
                      warn(false);
                    }
                  }}
                >
                  <Building2 size={18} />
                  <div>
                    <strong>{address(f)}</strong>
                    <small>{city.region(f.door)}</small>
                  </div>
                  <ChevronRight size={16} />
                </button>
              ))}
              {!choices.length && (pick || (!visible.length && !listStops.length)) && (
                <p>No matching addresses.</p>
              )}
            </div>
            {!pick && (
              <>
                {focus.layout && !focus.demo && tab === 'Homes' && (
                  <button
                    className="quiet"
                    onClick={() => {
                      edit(focus);
                      setFront(target);
                    }}
                  >
                    Edit rooms · {focus.title}
                  </button>
                )}
                <button
                  className="addRow"
                  onClick={() => {
                    setPick(true);
                    search('');
                    mark(undefined);
                  }}
                >
                  <Plus size={17} />
                  Add home
                </button>
                <div className="routeInfo">
                  <span>
                    {focus.title}
                    {route.length > 1 ? ' · ' + distance(tripLength(route)) : ''}
                  </span>
                  <button onClick={() => onSelect(focus)}>
                    Set destination <ArrowRight size={13} />
                  </button>
                </div>
                <div className="v4actions">
                  <button className="mint" onClick={() => onSelect(focus, 'door')}>
                    <DoorOpen />
                    Go to door
                  </button>
                  <button className="jump5" onClick={() => onSelect(focus, 'fast')}>
                    <Zap />
                    Fast travel
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
