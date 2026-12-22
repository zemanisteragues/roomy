'use client';
import dynamic from 'next/dynamic';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ComponentProps,
  type ComponentType,
} from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Building2,
  CarFront,
  ChevronUp,
  CircleHelp,
  Footprints,
  ChevronsRight,
  EyeOff,
  Eye,
  Map,
  MapPin,
  Maximize,
  Minimize,
  Mouse,
  Navigation,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Plan } from '../../lib/v001/types';
import { Journey, type Place } from '../../lib/v002/journey';
import { clamp, type Point } from '../../lib/navigation';
import roads from '../../lib/v002/back-bay.json';
import type { Controls } from './World';
import MapView from './Map';
import { Compass } from '../Instruments';
import { Ambience } from '../../lib/v002/sound';

const World = dynamic(() => import('./World'), { ssr: false });
const titles = { help: 'Explore Back Bay', map: 'Back Bay, Boston', rental: '28 Exeter at Newbury' };
type Panel = keyof typeof titles;
const places: Record<Place, string> = {
  street: 'Back Bay',
  lobby: 'Main lobby',
  lift: 'Elevator',
  hall: 'Seventh floor',
  apartment: 'Apartment 701',
};
const keys = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyI',
  'KeyJ',
  'KeyK',
  'KeyL',
  'Space',
  'ShiftLeft',
  'ShiftRight',
];

export default function Boston({ room }: { room: Plan }) {
  const [j] = useState(() => new Journey(room));
  return <CityViewer room={room} journey={j} World={World} MapView={MapView} />;
}

type WithJourney<P, J> = ComponentType<Omit<P, 'journey'> & { journey: J }>;
type CityProps<J extends Journey> = {
  room: Plan;
  journey: J;
  World: WithJourney<ComponentProps<typeof World>, J>;
  MapView: WithJourney<ComponentProps<typeof MapView>, J>;
  free?: {
    sprinting: boolean;
    sprintToggle: boolean;
    streetName: string;
    ix: number;
    iz: number;
    generated: boolean;
  };
};
export function CityViewer<J extends Journey>({ room, journey: j, World, MapView, free }: CityProps<J>) {
  const [hidden, hide] = useState(false);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [full, setFull] = useState(false);
  const [wide, setWide] = useState(true);
  const [sound, setSound] = useState(false);
  const [stick, setStick] = useState<Point>([0, 0]);
  const [toast, notify] = useState('');
  const [, refresh] = useState(0);
  const audio = useRef<Ambience | null>(null);
  const pointer = useRef<{ x: number; y: number; dist: number; id: number } | null>(null);
  const modal = useRef<HTMLDialogElement>(null),
    controller = useRef<Controls | null>(null);
  const paused = useRef(false),
    pin = useRef<HTMLButtonElement>(null);
  const onFrame = useCallback(() => {
    setReady(true);
    if (!paused.current) {
      refresh((n) => n + 1);
      audio.current?.sync(j);
    }
  }, [j]);
  const { pose: p, place, driving, guided, trip, ride } = j;
  const distance = Math.round(Math.hypot(p.x - 11, p.z - 24));
  const locked = trip !== 'idle';
  const indoors = place !== 'street';
  const toggleDrive = useCallback(() => {
    if (!j.drive()) notify('Walk outside to a clear curb to drive');
  }, [j]);
  const openMap = useCallback(() => {
    setWide(j.place === 'street');
    setPanel('map');
  }, [j]);
  const stepAction = useCallback(() => {
    if (j.guided || j.route.length) j.cancel();
    else j.next();
  }, [j]);
  useEffect(() => {
    const handleFull = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFull);
    return () => {
      document.removeEventListener('fullscreenchange', handleFull);
      audio.current?.close();
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => notify(''), 2200);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const clear = () => {
      j.input.keys.clear();
      j.input.stick = [0, 0];
      setStick([0, 0]);
      pointer.current = null;
    };
    const visibility = () => {
      paused.current = !!panel || document.hidden;
      audio.current?.mute(paused.current);
    };
    clear();
    if (panel) modal.current?.showModal();
    else modal.current?.close();
    visibility();
    function down(e: KeyboardEvent) {
      if (panel || e.altKey || e.ctrlKey || e.metaKey) return;
      if (keys.includes(e.code)) {
        e.preventDefault();
        j.input.keys.add(e.code);
      }
      if (e.repeat) return;
      switch (e.code) {
        case 'KeyH':
          if (free) hide((h) => !h);
          break;
        case 'KeyV':
          toggleDrive();
          break;
        case 'KeyM':
          openMap();
          break;
        case 'KeyE':
          stepAction();
          break;
        case 'KeyG':
          j.tour();
          break;
        case 'KeyR':
          j.reset();
          break;
        case 'Escape':
          j.cancel();
          break;
        case 'Slash':
          setPanel('help');
          break;
      }
    }
    const up = (e: KeyboardEvent) => {
      j.input.keys.delete(e.code);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [panel, j, toggleDrive, openMap, stepAction, free]);
  function look(e: PointerEvent<HTMLDivElement>) {
    const prev = pointer.current;
    if (!prev || prev.id !== e.pointerId) return;
    const dx = e.clientX - prev.x,
      dy = e.clientY - prev.y,
      s = 1.79 / Math.min(e.currentTarget.clientHeight, 850) / j.input.zoom;
    j.input.turn -= dx * s;
    j.input.tilt += dy * s;
    prev.dist += Math.abs(dx) + Math.abs(dy);
    prev.x = e.clientX;
    prev.y = e.clientY;
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.id !== e.pointerId) return;
    const prev = pointer.current;
    pointer.current = null;
    if (prev.dist > 5) return;
    const { width, height, left, top } = e.currentTarget.getBoundingClientRect();
    controller.current?.pick(((e.clientX - left) * 2) / width - 1, 1 - ((e.clientY - top) * 2) / height);
  }
  function steer(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = e.currentTarget.getBoundingClientRect(),
      x = e.clientX - b.x - b.width / 2,
      y = e.clientY - b.y - b.height / 2;
    const k = Math.max(28, Math.hypot(x, y));
    j.input.stick = [x / k, y / k];
    setStick(j.input.stick);
  }
  function startTour() {
    setPanel(null);
    j.tour();
  }
  function toggleSound() {
    if (audio.current) {
      audio.current.close();
      audio.current = null;
      setSound(false);
    } else {
      audio.current = new Ambience();
      setSound(true);
    }
  }
  const active = j.route.length > 0;
  const targetLabel = indoorStep(j);
  return (
    <main
      className={free ? 'boston city-v3' + (hidden ? ' immersive' : '') : 'boston'}
      data-sprint={free?.sprinting}
      data-speed={free ? p.speed.toFixed(2) : undefined}
      data-ix={free?.ix}
      data-iz={free?.iz}
      data-yaw={free ? p.yaw.toFixed(3) : undefined}
      data-ready={ready}
      data-mode={driving ? 'drive' : 'walk'}
      data-place={place}
      data-floor={ride.floor}
      data-phase={j.traffic.phase}
      data-height={ride.height.toFixed(2)}
      data-ride={trip}
      data-guided={guided}
      data-x={p.x.toFixed(2)}
      data-z={p.z.toFixed(2)}
      data-time={j.traffic.time.toFixed(2)}
    >
      <div
        className="viewport"
        onPointerDown={(e) => {
          if (pointer.current || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointer.current = { x: e.clientX, y: e.clientY, id: e.pointerId, dist: 0 };
        }}
        onPointerMove={look}
        onPointerUp={release}
        onPointerCancel={() => (pointer.current = null)}
        onWheel={(e) => {
          j.input.zoom = clamp(j.input.zoom - e.deltaY * 0.0009, 0.85, 1.48);
        }}
      >
        <World journey={j} room={room} controller={controller} pin={pin} onFrame={onFrame} paused={paused} />
      </div>
      <div className="shade" />
      {free && (
        <button
          className="glass round clean-view"
          title={hidden ? 'Show controls (H)' : 'Hide controls (H)'}
          aria-label={hidden ? 'Show controls' : 'Hide controls'}
          onClick={() => hide(!hidden)}
        >
          {hidden ? <Eye /> : <EyeOff />}
        </button>
      )}
      <header>
        <a className="brand" href={free ? '/v002' : '/v001'} title={free ? 'Open v002' : 'Open v001'}>
          <Box fill="currentColor" stroke="#1c2917" strokeWidth={1.35} />
          Roam <small>{free ? 'v003' : 'v002'}</small>
        </a>
        <Compass yaw={p.yaw - (roads.tilt * Math.PI) / 180} />
        <nav>
          <button className="glass import" onClick={openMap} aria-label="Map">
            <Map />
            <span>Map</span>
          </button>
          <button
            className="glass round"
            aria-pressed={sound}
            onClick={toggleSound}
            aria-label={sound ? 'Mute sound' : 'Enable sound'}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </button>
          <button className="glass round" aria-label="Help" onClick={() => setPanel('help')}>
            <CircleHelp />
          </button>
          <button
            className="glass round full"
            aria-label="Fullscreen"
            onClick={() =>
              full ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
            }
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </nav>
      </header>
      <button
        ref={pin}
        className="building-pin"
        onClick={() => setPanel('rental')}
        aria-label="View 28 Exeter rental"
      >
        <span>
          <Building2 size={18} />
          Tour 28 Exeter<b>{distance} m</b>
        </span>
        <i />
      </button>
      <div
        className="joystick"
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
        <span style={{ transform: 'translate(' + stick[0] * 27 + 'px,' + stick[1] * 27 + 'px)' }} />
      </div>
      <section className="spaces">
        <div className="eyebrow">
          <MapPin size={14} />
          {indoors
            ? '28 EXETER  /  L' + String(ride.floor).padStart(2, '0')
            : free?.generated
              ? 'GENERATED BLOCKS'
              : 'BOSTON, MA'}
        </div>
        <button className="space-title" onClick={() => setPanel('rental')} aria-label="Rental details">
          <h1>{free?.generated && !indoors ? free.streetName : places[place]}</h1>
          <ChevronUp size={19} />
        </button>
        <button
          className={'tour-btn ' + (guided ? 'running' : '')}
          onClick={startTour}
          aria-label={guided ? 'Stop guided tour' : 'Start guided tour'}
          disabled={!guided && locked}
        >
          {guided ? <Square size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
          {guided ? 'Stop tour' : place === 'apartment' ? 'Tour back outside' : 'Guided tour'}
        </button>
      </section>
      <div className="bottom">
        <div className="hints">
          <span className="keys">
            {['W', 'A', 'S', 'D'].map((k) => (
              <kbd key={k}>{k}</kbd>
            ))}
          </span>
          {driving ? 'Drive' : 'Move'}
          <i />
          <Mouse size={15} />
          Drag to look
          <i />
          {driving ? (
            'Space to brake'
          ) : free ? (
            <>
              <kbd>Shift</kbd> Sprint
            </>
          ) : (
            'Click to walk'
          )}
        </div>
        <div className="glass tools">
          <div className="switch">
            <button
              aria-pressed={!driving && !free?.sprinting}
              onClick={() => {
                if (driving) toggleDrive();
                if (free) free.sprintToggle = false;
              }}
            >
              <Footprints /> Walk
            </button>
            {free && !driving && (
              <button
                aria-label="Sprint"
                aria-pressed={free.sprinting}
                onClick={() => {
                  free.sprintToggle = !free.sprintToggle;
                }}
              >
                <ChevronsRight /> Sprint
              </button>
            )}
            {!indoors && (
              <button
                aria-pressed={driving}
                onClick={() => {
                  if (!driving) toggleDrive();
                }}
              >
                <CarFront /> Drive
              </button>
            )}
          </div>
          <div className="icons">
            <button aria-label="Reset view" title="Reset view" onClick={() => j.reset()}>
              <RotateCcw />
            </button>
          </div>
        </div>
      </div>
      <button className="glass locator city-map" aria-label="Open map" onClick={openMap}>
        <MapView journey={j} />
        <span>
          {driving
            ? Math.round(p.speed * 2.237) + ' mph'
            : indoors
              ? 'Floor ' + ride.floor
              : free
                ? free.streetName
                : Math.abs(p.z) > Math.abs(p.x)
                  ? 'Exeter St'
                  : 'Newbury St'}
          <ArrowUpRight size={14} />
        </span>
      </button>
      <button className="glass objective" disabled={locked} onClick={stepAction} aria-label="Next action">
        {locked ? <b>{ride.floor}</b> : active || guided ? <Square size={14} /> : <kbd>E</kbd>}
        {targetLabel}
        {!active && !guided && !locked && <ArrowRight size={15} />}
      </button>
      {toast && <div className="toast glass">{toast}</div>}
      {!ready && (
        <div className="loading">
          <Box className="spin" />
          Opening Back Bay…
        </div>
      )}
      <dialog
        ref={modal}
        className={'b-' + panel}
        onCancel={(e) => {
          e.preventDefault();
          setPanel(null);
        }}
        onClick={(e) => {
          if (e.target === modal.current) setPanel(null);
        }}
      >
        {panel && (
          <article>
            <div className="panel-heading">
              <h2>{titles[panel]}</h2>
              <button className="round" onClick={() => setPanel(null)} aria-label="Close">
                <X />
              </button>
            </div>
            {panel === 'map' && (
              <>
                <div className="map-choice">
                  <button onClick={() => setWide(true)} aria-pressed={wide}>
                    Neighborhood
                  </button>
                  <button onClick={() => setWide(false)} aria-pressed={!wide}>
                    {indoors ? 'Floor plan' : 'Street view'}
                  </button>
                </div>
                <div className="big-boston">
                  <MapView
                    journey={j}
                    wide={wide}
                    onRental={() => setPanel('rental')}
                    onGo={
                      wide || locked || driving
                        ? undefined
                        : (x, z) => {
                            if (j.go(x, z)) setPanel(null);
                          }
                    }
                  />
                </div>
                <p className="subtle">
                  {wide
                    ? free
                      ? 'Select 28 Exeter to tour the rental. Beyond the six named streets, the city grows with simulated blocks. Central street layout from the City of Boston.'
                      : 'Select 28 Exeter to see the rental. The dashed outline shows where you can explore. Street data from the City of Boston.'
                    : driving
                      ? 'Park to choose a walking destination.'
                      : locked
                        ? 'The lift is in motion.'
                        : 'Select a spot on the map to walk there.'}
                </p>
                <button className="row" onClick={() => setPanel('rental')}>
                  <Building2 />
                  28 Exeter at Newbury <ArrowUpRight />
                </button>
              </>
            )}
            {panel === 'rental' && (
              <>
                <div className="flat-photo">
                  <img src="/scenes/daylight.jpg" alt="Daylight Suite sample" />
                  <span>Demo interior</span>
                </div>
                <p>
                  Visit the lobby, ride to floor 7 and step inside the furnished apartment overlooking Exeter
                  Street.
                </p>
                <p className="subtle">
                  28 Exeter is a real rental building. The exterior, lobby, elevator and apartment 701 are
                  illustrative. The room uses your Daylight Suite photo. Check the property website for
                  availability.
                </p>
                <a
                  className="row"
                  href="https://www.28exeterboston.com/apartments/ma/boston/floor-plans"
                  target="_blank"
                  rel="noreferrer"
                >
                  Check rental availability
                  <ArrowUpRight />
                </a>
                <a className="row" href="/v001">
                  Explore the source rooms
                  <ArrowUpRight />
                </a>
              </>
            )}
            {panel === 'help' && (
              <section className="help">
                {[
                  ['Move or drive', 'W A S D'],
                  ...(free
                    ? [
                        ['Sprint', 'Shift'],
                        ['Hide controls', 'H'],
                      ]
                    : []),
                  ['Turn', '← →'],
                  ['Look around', 'Drag'],
                  ['Next action', 'E'],
                  ['Start or stop tour', 'G'],
                  ['Park / drive outside', 'V'],
                  ['Map', 'M'],
                  ['Reset to street', 'R'],
                ].map(([a, b]) => (
                  <div key={a}>
                    {a}
                    <kbd>{b}</kbd>
                  </div>
                ))}
                <p>
                  Follow the crosswalks to 28 Exeter. Doors open as you approach. Inside the elevator, press E
                  or tap the panel to ride. Use the guided tour for the complete trip.
                </p>
                <p className="subtle">
                  {free
                    ? 'Hold Shift while moving, or select Sprint. You can cross streets anywhere. Cars, buildings and furniture stay solid. The streets beyond Back Bay are generated as you explore.'
                    : 'Traffic is simulated. Walking is limited to sidewalks and crossings.'}{' '}
                  Driving starts in an open lane near you. Switch to Walk to park at the curb.
                </p>
              </section>
            )}
            {panel !== 'help' && (
              <button className="action" onClick={startTour} disabled={locked && !guided}>
                <Navigation />
                {guided
                  ? 'Stop guided tour'
                  : place === 'apartment'
                    ? 'Return to the street'
                    : 'Start guided tour'}
              </button>
            )}
          </article>
        )}
      </dialog>
    </main>
  );
}
function indoorStep(j: Journey) {
  if (j.waiting) return j.driving ? 'Road blocked' : 'Waiting to cross';
  if (j.trip !== 'idle') return j.action;
  if (j.guided)
    return j.place === 'lift'
      ? 'Boarding elevator'
      : j.place === 'street'
        ? j.returning
          ? 'Leaving 28 Exeter'
          : 'Walking to 28 Exeter'
        : j.place === 'hall' && !j.returning
          ? 'Walking to 701'
          : j.place === 'lobby' && j.returning
            ? 'Walking outside'
            : 'Walking to elevator';
  if (j.route.length) return 'Stop walking';
  return j.action;
}
