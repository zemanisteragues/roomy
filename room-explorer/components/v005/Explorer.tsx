'use client';
import dynamic from 'next/dynamic';
import { useRef, useState, useEffect, useCallback, type PointerEvent } from 'react';
import {
  Zap,
  Camera,
  Map,
  House,
  Plus,
  Eye,
  EyeOff,
  ChevronRight,
  ChevronLeft,
  CarFront,
  Footprints,
  Building2,
  ChevronsRight,
  RotateCcw,
  LoaderCircle,
  FastForward,
  LogOut,
  Scan,
  Box,
  Square,
  Volume2,
  VolumeX,
  Layers3,
  CircleHelp,
  X,
} from 'lucide-react';
import { ConditionsButton, ConditionsPanel } from '../v006/Conditions';
import { skySettings } from '../../lib/v006/atmosphere';
import { isCity } from '../../lib/v006/isCity';
import type { Campus } from '../../lib/v005/columbia';
import type { Plan } from '../../lib/v001/types';
import Review, { useRoom } from '../v004/Review';
import { Journey } from '../../lib/v005/journey';
import { DriveAudio } from '../../lib/v004/sound';
import { address, demos, fronts, within, type Home } from '../../lib/v005/site';
import type { Controls } from './World';
import Atlas, { distance, describe, Mini } from './Map';
const World = dynamic(() => import('./World'), { ssr: false });
const movement = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowLeft',
  'ArrowRight',
  'ArrowDown',
  'ArrowUp',
  'ShiftLeft',
  'ShiftRight',
  'Space',
];
type Panel = 'map' | 'add' | 'help' | 'objects' | 'sky' | null;

function slope(j: Journey) {
  const [x, z] = j.pos,
    dx = Math.sin(j.yaw) * 3,
    dz = -Math.cos(j.yaw) * 3;
  const a = j.ground(x + dx, z + dz),
    b = j.ground(x - dx, z - dz);
  if (a <= 0 || b <= 0) return 'Shoreline';
  const percent = Math.round((100 * (a - b)) / 6);
  return (percent > 0 ? '+' : '') + percent + '% grade';
}

export default function Explorer({ plans, campus }: { plans: Plan[]; campus?: Campus }) {
  const boston = isCity(campus) ? campus : undefined;
  const [homes, setHomes] = useState(() => campus?.homes(plans) ?? demos(plans));
  const [j] = useState(() => new Journey(homes[0], campus));
  const [audio] = useState(() => new DriveAudio());
  const [sound, setSound] = useState(false);
  useEffect(() => () => audio.dispose(), [audio]);
  const review = useRoom(j.home, j.nav);
  const [panel, show] = useState<Panel>(null);
  const [hidden, hide] = useState(false);
  const [ready, init] = useState(false);
  const [notice, notify] = useState('');
  const [, refresh] = useState(0);
  const [stick, setStick] = useState([0, 0]);
  const paused = useRef(false);
  const pin = useRef<HTMLButtonElement>(null),
    controls = useRef<Controls | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; amount: number } | null>(null);
  const report = useCallback(() => {
    audio.update(j.roadSpeed, j.soundImpact, j.driving && !paused.current);
    init(true);
    refresh((n) => n + 1);
  }, [audio, j]);
  const close = () => show(null);
  const open = (p: Panel) => {
    if ((j.inside || j.visit) && p !== 'help') return;
    show(p);
  };
  const select = (home: Home, action?: 'walk' | 'drive' | 'fast' | 'door') => {
    if (action === 'fast') j.fastTravel(home);
    else {
      j.select(home);
      if (action === 'door') j.toEntrance();
      else if (action === 'walk') j.walk();
      else if (action === 'drive') j.drive();
    }
    close();
    report();
  };
  const index = homes.findIndex((h) => h.id === j.home.id);
  const cycle = (k: number) => select(homes[(index + homes.length + k) % homes.length]);
  useEffect(() => {
    let live = true;
    fetch(boston ? '/service/v006/homes' : '/service/v005/homes', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const items: Home[] = await res.json();
        if (live)
          setHomes((old) => [
            ...old,
            ...items.filter(
              (h) => (campus?.fronts ?? fronts).has(h.buildingId) && !old.some((e) => e.id === h.id),
            ),
          ]);
      })
      .catch(() => {
        if (live) notify('Local library unavailable. Showing demo homes.');
      });
    return () => {
      live = false;
    };
  }, [campus, boston]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(''), 4500);
      return () => clearTimeout(t);
    }
  }, [notice]);
  useEffect(() => {
    const clear = () => {
      drag.current = null;
      j.clear();
      setStick([0, 0]);
    };
    const visibility = () => {
      paused.current = !!panel || document.hidden;
      audio.update(j.roadSpeed, j.soundImpact, j.driving && !paused.current);
      clear();
    };
    visibility();
    const down = (e: KeyboardEvent) => {
      if (panel) {
        if ((e.code === 'Escape' && panel === 'help') || (e.code === 'KeyT' && panel === 'sky')) show(null);
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (movement.includes(e.code)) {
        e.preventDefault();
        j.input.keys.add(e.code);
      }
      if (e.repeat) return;
      if (e.code === 'KeyO' && j.inside) {
        if (j.mode === 'photo') j.photo();
        show('objects');
      }
      if (e.code === 'KeyV') j.vehicle();
      if (e.code === 'KeyC') j.camera();
      if (e.code === 'KeyF') j.fastTravel();
      if (e.code === 'KeyM' && !j.inside && !j.visit) show('map');
      if (e.code === 'KeyT' && boston && !j.inside && !j.visit) show('sky');
      if (e.code === 'KeyH') hide((v) => !v);
      if (e.code === 'KeyE' || e.code === 'KeyG') j.action();
      if (e.code === 'KeyR') j.reset();
      if (e.code === 'Slash') show('help');
      if (e.code === 'Escape') {
        if (j.mode === 'photo') j.photo();
        else j.cancel();
        hide(false);
      }
    };
    const up = (e: KeyboardEvent) => j.input.keys.delete(e.code);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }, [audio, j, panel, boston]);
  function look(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const u = e.clientX - d.x,
      v = e.clientY - d.y,
      k = 1.79 / Math.min(850, e.currentTarget.clientHeight);
    j.input.turn -= u * k;
    j.input.tilt += v * k;
    d.amount += Math.abs(u) + Math.abs(v);
    d.x = e.clientX;
    d.y = e.clientY;
  }
  function steer(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = e.currentTarget.getBoundingClientRect(),
      x = e.clientX - b.left - b.width / 2,
      z = e.clientY - b.top - b.height / 2,
      k = Math.max(28, Math.hypot(x, z));
    j.input.stick = [x / k, z / k];
    setStick(j.input.stick);
  }
  const h = j.home,
    inside = j.inside,
    visit = j.visit;
  const city = !inside && !visit;
  const title = visit ? visit.stage : inside ? h.title : j.driving ? j.hint : j.street;
  const fast = j.walkingFast;
  const action = campus
    ? 'Go to door'
    : j.auto
      ? 'Stop route'
      : j.driving && j.distance < 14
        ? 'Park here'
        : j.driving || j.distance > 110
          ? 'Drive there'
          : 'Walk to home';
  const photo = j.mode === 'photo';
  return (
    <main
      className={'roam4 roam5' + (hidden ? ' hide-ui' : '')}
      data-weather={boston ? skySettings.weather : undefined}
      data-hour={boston ? skySettings.hour.toFixed(3) : undefined}
      data-elevation={boston?.ground(...j.pos).toFixed(2)}
      data-area={boston ? 'boston' : campus ? 'umass' : 'back-bay'}
      data-ready={ready}
      data-mode={j.mode}
      data-view={j.mode === 'walk' ? (j.thirdPerson ? 'third' : 'first') : j.mode}
      data-offroad={city && j.offRoad}
      data-home={h.id}
      data-stopped={j.driving && j.waiting}
      data-impact={j.impact?.kind}
      data-impact-speed={j.impact?.speed.toFixed(1)}
      data-impact-age={j.impact?.time.toFixed(2)}
      data-objects={inside ? review.room.plan.objects.length : undefined}
      data-auto={j.auto}
      data-arrived={j.arrived}
      data-door={j.doorOpen.toFixed(2)}
      data-unit={visit?.ride.unit.toFixed(2)}
      data-returning={visit?.returning}
      data-stage={visit?.stage}
      data-floor={visit?.floor ?? (inside ? h.floor : 1)}
      data-x={j.pos[0].toFixed(2)}
      data-z={j.pos[1].toFixed(2)}
      data-speed={j.speed.toFixed(1)}
      data-distance={Math.round(j.distance)}
      data-room-x={j.nav?.pose.x.toFixed(2)}
      data-room-z={j.nav?.pose.z.toFixed(2)}
    >
      <div
        className="viewport"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, amount: 0 };
        }}
        onPointerMove={look}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          if (drag.current && drag.current.amount < 5 && !j.auto) {
            const b = e.currentTarget.getBoundingClientRect();
            controls.current?.pick(
              ((e.clientX - b.x) / b.width) * 2 - 1,
              1 - ((e.clientY - b.y) / b.height) * 2,
            );
          }
          drag.current = null;
        }}
      >
        <World
          j={j}
          homes={homes}
          room={review.room}
          controls={controls}
          pin={pin}
          paused={paused}
          report={report}
        />
      </div>
      {!ready && (
        <div className="loading">
          <LoaderCircle className="spin" />
          Preparing {boston ? 'Boston' : campus ? 'UMass Boston' : 'Back Bay'}…
        </div>
      )}
      {ready && (
        <>
          <div className="hud4">
            <div className="veil4" />
            <header>
              <div className="identity5">
                <div className="brand">
                  <Layers3 fill="#ffcd83" strokeWidth={2} />
                  Roam<span>{boston ? 'v006' : 'v005'}</span>
                </div>
                {j.mode === 'walk' && (
                  <button
                    className="frost camera5"
                    onClick={() => j.camera()}
                    title="Switch camera (C)"
                    aria-label={j.thirdPerson ? 'Switch to first person' : 'Switch to third person'}
                  >
                    <Camera />
                    <span>{j.thirdPerson ? 'Third person' : 'First person'}</span>
                    <kbd>C</kbd>
                  </button>
                )}
              </div>
              <nav>
                {city && (
                  <>
                    {boston && <ConditionsButton active={panel === 'sky'} open={() => open('sky')} />}
                    <button className="frost" onClick={() => open('map')} aria-label="Map and homes">
                      <Map />
                      <span>Map</span>
                    </button>
                    <button className="mint" onClick={() => open('add')} aria-label="Add home">
                      <Plus />
                      <span>Add home</span>
                    </button>
                  </>
                )}
                {inside && (
                  <button
                    className="frost"
                    aria-label="Detected objects"
                    onClick={() => {
                      if (photo) j.photo();
                      show('objects');
                    }}
                  >
                    <Scan />
                    <span>Objects · {review.room.plan.objects.length}</span>
                  </button>
                )}
                <button className="frost round" aria-label="Controls" onClick={() => open('help')}>
                  <CircleHelp />
                </button>
              </nav>
            </header>
            <div className="hudLocation">
              <div>
                {visit
                  ? 'Level ' + visit.floor
                  : inside
                    ? address(j.front)
                    : boston
                      ? title === boston.region(j.pos)
                        ? 'Boston · Massachusetts'
                        : boston.region(j.pos) + ' · Boston'
                      : campus
                        ? 'Columbia Point, Boston'
                        : within(j.pos)
                          ? 'Back Bay, Boston'
                          : 'Generated blocks'}
              </div>
              <b>{title}</b>
              {boston && city && (
                <span className="elevation6">
                  <svg viewBox="0 0 22 16" aria-hidden="true">
                    <path d="m1 14 6-10 4 6 4-8 6 12z" />
                  </svg>
                  {boston.ground(...j.pos).toFixed(1)} m <i /> {slope(j)}
                </span>
              )}
            </div>
            <button ref={pin} className="mapPin" onClick={() => open('map')} aria-label="View destination">
              <span>
                {h.kind === 'house' ? <House /> : <Building2 />}
                {address(j.front)}
                <b>{distance(j.distance)}</b>
              </span>
              <i />
            </button>
            {city && (
              <>
                <section className="listing frost">
                  <div className="listing-top" onClick={() => open('map')}>
                    <div className="cover" style={{ backgroundImage: 'url("' + h.plan.photo + '")' }} />
                    <div className="blurb">
                      <div className="overline">{describe(h)}</div>
                      <h1>{h.title}</h1>
                      <p>{address(j.front)}</p>
                    </div>
                    {homes.length > 1 && (
                      <div className="cycler" onClick={(e) => e.stopPropagation()}>
                        <button aria-label="Previous home" onClick={() => cycle(-1)}>
                          <ChevronLeft />
                        </button>
                        <span>
                          {index + 1} / {homes.length}
                        </span>
                        <button aria-label="Next home" onClick={() => cycle(1)}>
                          <ChevronRight />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="tripBtns">
                    {j.arrived && !j.auto ? (
                      <span className="atDoor5">
                        {j.approaching ? 'At the entrance' : 'Walk through the door'}
                      </span>
                    ) : (
                      <>
                        <button className="mint" aria-label={action} onClick={() => j.action()}>
                          {j.auto ? (
                            <Square fill="currentColor" />
                          ) : action.startsWith('Drive') ? (
                            <CarFront />
                          ) : (
                            <Footprints />
                          )}
                          {action}
                          {!j.arrived && !j.auto && <span>{distance(j.remaining)}</span>}
                        </button>
                        {j.auto && (
                          <button
                            className="rate"
                            onClick={() => (j.rate = j.rate === 1 ? 2 : j.rate === 2 ? 4 : 1)}
                            aria-label="Route speed"
                          >
                            <FastForward />
                            {j.rate}×
                          </button>
                        )}
                      </>
                    )}
                    <button
                      className="jump5"
                      onClick={() => select(h, 'fast')}
                      title="Go directly inside (F)"
                    >
                      <Zap /> Fast travel
                    </button>
                  </div>
                </section>
                <Mini j={j} open={() => open('map')} />
              </>
            )}
            {visit && (
              <div className="visit4 frost">
                <div>
                  <div className="overline">{visit.returning ? 'Leaving' : 'Visiting'}</div>
                  <strong>{h.title}</strong>
                </div>
                {h.floor > 1 && (
                  <button className="outline" onClick={() => j.skip()}>
                    Skip ride
                    <ChevronsRight size={18} />
                  </button>
                )}
              </div>
            )}
            {!visit && (
              <div className="console4">
                <div className="keys4">
                  {photo
                    ? 'Drag to look around'
                    : j.auto
                      ? j.hint + '  ·  WASD to take over'
                      : j.driving
                        ? 'W S   Accelerate / reverse     A D   Steer     Space   Brake'
                        : 'W A S D   Move      Drag   Look      Shift   Sprint'}
                </div>
                <div className="dock4 frost">
                  {city ? (
                    <>
                      <button
                        className={!j.driving && !fast ? 'chosen' : ''}
                        onClick={() => {
                          if (j.driving) j.vehicle();
                          j.sprint = false;
                        }}
                      >
                        <Footprints />
                        Walk
                      </button>
                      {!j.driving && (
                        <button className={fast ? 'chosen' : ''} onClick={() => (j.sprint = !j.sprint)}>
                          <ChevronsRight />
                          Sprint
                        </button>
                      )}
                      <button className={j.driving ? 'chosen' : ''} onClick={() => j.vehicle()}>
                        <CarFront />
                        {j.driving ? 'Park' : 'Drive'}
                      </button>
                      {j.driving && (
                        <>
                          <span className="speed">{Math.round(j.roadSpeed * 3.6)} km/h</span>
                          <button
                            className="reset"
                            aria-pressed={sound}
                            aria-label={sound ? 'Mute driving sounds' : 'Enable driving sounds'}
                            onClick={() => {
                              if (sound) audio.dispose();
                              else if (!audio.enable()) {
                                notify('Driving sounds unavailable in this browser');
                                return;
                              }
                              setSound(!sound);
                            }}
                          >
                            {sound ? <Volume2 /> : <VolumeX />}
                          </button>
                        </>
                      )}
                      <button className="reset" aria-label="Reset street view" onClick={() => j.reset()}>
                        <RotateCcw />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className={!photo ? 'chosen' : ''}
                        onClick={() => {
                          if (photo) j.photo();
                        }}
                      >
                        <Box />
                        3D room
                      </button>
                      {h.plan.panorama && (
                        <button
                          className={photo ? 'chosen' : ''}
                          onClick={() => {
                            if (!photo) j.photo();
                          }}
                        >
                          <Scan />
                          360° photo
                        </button>
                      )}
                      <button aria-label="Exit home" onClick={() => j.leave()}>
                        <LogOut />
                        Exit
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
            {!visit && !photo && (
              <div
                className="pad4"
                aria-label="Movement joystick"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  steer(e);
                }}
                onPointerMove={steer}
                onLostPointerCapture={() => {
                  j.input.stick = [0, 0];
                  setStick([0, 0]);
                }}
              >
                <i style={{ transform: 'translate(' + stick[0] * 27 + 'px,' + stick[1] * 27 + 'px)' }} />
              </div>
            )}
          </div>
          <button
            className="eye4 frost round"
            aria-label={hidden ? 'Show controls' : 'Hide controls'}
            onClick={() => hide((v) => !v)}
          >
            {hidden ? <Eye /> : <EyeOff />}
          </button>
        </>
      )}
      {notice && (
        <div className="toast4 frost" role="status">
          {notice}
        </div>
      )}
      {panel === 'sky' && <ConditionsPanel refresh={report} close={close} />}
      {panel === 'objects' && j.nav && (
        <Review nav={j.nav} home={h} hidden={review.hidden} toggle={review.toggle} close={close} />
      )}
      {(panel === 'map' || panel === 'add') && (
        <Atlas
          j={j}
          homes={homes}
          adding={panel === 'add'}
          onClose={close}
          onSelect={select}
          onAdded={(home) => {
            setHomes((all) => (all.some((h) => h.id === home.id) ? all : [...all, home]));
            select(home);
            notify('Saved locally · ' + home.title + ' is on your map');
          }}
        />
      )}
      {panel === 'help' && (
        <div className="helpCover" onClick={close}>
          <div role="dialog" aria-label="Controls" className="help4 frost">
            <button aria-label="Close controls" className="x" onClick={close}>
              <X />
            </button>
            <div className="overline">Roam {boston ? 'v006' : 'v005'}</div>
            <h2>Exploring {boston ? 'Boston' : campus ? 'UMass Boston' : 'Back Bay'}</h2>
            <p>
              Walk or drive on open ground, including sidewalks and courtyards. Drag to look around. Tap the
              map and choose Explore here.{' '}
              {boston
                ? 'Elevation is in metres. Grade estimates the slope in the direction you face. An amber line on the map suggests a road to your selected home. Drive it manually or use Go to door.'
                : campus
                  ? 'Use a landmark to visit the campus or Go to door to reach an apartment entrance.'
                  : 'Select a home for a guided trip through the front door and elevator.'}{' '}
              Fast travel takes you straight inside. Rooms use first person.
            </p>
            {[
              ['WASD', 'Move or drive'],
              ['Drag', 'Look around on foot'],
              ['Shift', 'Sprint'],
              ['C', 'Switch walking camera'],
              ['F', 'Fast travel to this home'],
              ['V', 'Drive or park'],
              ['Space', 'Brake'],
              ['O', 'Review objects in a room'],
              ['E', campus ? 'Go to door, enter or exit' : 'Route, enter or exit'],
              ['M', 'Map and homes'],
              ...(boston ? [['T', 'Time, weather and day cycle']] : []),
              ['H', 'Hide the interface'],
              [
                'R',
                boston
                  ? 'Reset to Beacon Hill'
                  : campus
                    ? 'Reset to Campus Center'
                    : 'Reset to Newbury Street',
              ],
            ].map(([a, b]) => (
              <div key={a}>
                <kbd>{a}</kbd>
                {b}
              </div>
            ))}
            <p>
              Map geometry from the City of Boston. Facades, traffic and sample interiors are simulated. Only
              buildings with a home pin have interiors.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
