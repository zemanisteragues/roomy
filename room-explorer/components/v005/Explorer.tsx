'use client';
import dynamic from 'next/dynamic';
import { useRef, useState, useEffect, useCallback, type PointerEvent } from 'react';
import {
  Waves,
  Zap,
  MousePointer2,
  Crosshair,
  Camera,
  Map,
  House,
  Plus,
  Eye,
  EyeOff,
  ChevronRight,
  ChevronLeft,
  CarFront,
  CircleParking,
  Footprints,
  Building2,
  ChevronsRight,
  DoorOpen,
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
import { PauseMenu } from '../v007/PauseMenu';
import { useMouseLook } from '../v007/useMouseLook';
import Bench from '../v007/Bench';
import { Graphics, GraphicsButton } from '../v007/Graphics';
import { Garage, GarageButton, DriveCamera, driveCameraKey } from '../v007/Garage';
import { FloorView } from '../v007/Plan';
import { suites } from '../../lib/v007/suite';
import { CityAudio } from '../../lib/v007/audio';
import { preferences, levels, setup, setQuality, type Quality } from '../../lib/v007/preferences';
import { ConditionsButton, ConditionsPanel } from '../v006/Conditions';
import { skySettings } from '../../lib/v006/atmosphere';
import { isCity } from '../../lib/v006/isCity';
import type { Campus } from '../../lib/v005/columbia';
import type { Plan } from '../../lib/v001/types';
import Review, { useRoom } from '../v004/Review';
import { towDelay } from '../../lib/v008/water';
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
const doorHint = 'Walk through a doorway or tap it to approach';
type Panel = 'pause' | 'map' | 'add' | 'help' | 'objects' | 'sky' | 'garage' | 'plan' | 'graphics' | null;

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
  const next = !!boston?.v007;
  const engine = boston?.runtime;
  const versionLabel = engine ? 'v008' : next ? 'v007' : boston ? 'v006' : 'v005';
  const [homes, setHomes] = useState(() =>
    boston?.v007 ? suites(boston, plans, boston.homes(plans)) : (campus?.homes(plans) ?? demos(plans)),
  );
  const demoHomes = useRef(homes);
  const [ambient] = useState(() => new CityAudio());
  useEffect(() => {
    if (next) setup();
    return () => ambient.dispose();
  }, [ambient, next]);
  const [j] = useState(() => new Journey(homes[0], campus));
  const [audio] = useState(() => new DriveAudio(next));
  const [sound, setSound] = useState(false);
  useEffect(() => () => audio.dispose(), [audio]);
  const review = useRoom(j.home, j.nav);
  // The object inspector updates the active collision plan in a layout
  // effect. Recheck routes if a hidden obstacle is restored or removed.
  useEffect(() => {
    if (next && j.inside && j.nav?.plan === review.room.plan) j.refreshDoors();
  }, [next, j, review.room.plan]);
  const [panel, show] = useState<Panel>(null);
  const [hidden, hide] = useState(false);
  const [ready, init] = useState(false);
  const [notice, notify] = useState('');
  const [, refresh] = useState(0);
  const [stick, setStick] = useState([0, 0]);
  const paused = useRef(false);
  const pause = useCallback(() => {
    j.clear();
    paused.current = true;
    show((current) => current ?? 'pause');
  }, [j]);
  const { viewport, locked, toggleLock, canLock, settings, changeLook, release } = useMouseLook(
    j,
    next && ready,
    !!panel,
    paused,
    notify,
    pause,
  );
  const pin = useRef<HTMLButtonElement>(null),
    controls = useRef<Controls | null>(null);
  const drag = useRef<{ id: number; x: number; y: number; amount: number } | null>(null);
  const report = useCallback(() => {
    ambient.update(j, paused.current);
    audio.update(j.roadSpeed, j.soundImpact, j.driving && !paused.current, j.immersion, j.airborne);
    init(true);
    refresh((n) => n + 1);
  }, [audio, j, ambient]);
  const close = () => show(null);
  const chooseQuality = (quality: Quality) => {
    if (!setQuality(quality)) notify('Graphics changed for this session. Browser storage is unavailable.');
    refresh((n) => n + 1);
  };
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
    for (const version of boston?.v007 ? ['v006', 'v007'] : [boston ? 'v006' : 'v005'])
      fetch('/service/' + version + '/homes', { cache: 'no-store' })
        .then(async (res) => {
          if (!res.ok) throw Error();
          const items: Home[] = await res.json();
          if (!live) return;
          // An opt-in local link opens a saved tour without a second map lookup.
          if (version === 'v007') {
            const id = new URLSearchParams(window.location.search).get('tour');
            const home =
              id &&
              [...demoHomes.current, ...items].find((h) => h.id === id && campus?.fronts.has(h.buildingId));
            if (home) j.fastTravel(home);
            else if (id) notify('This tour is unavailable in your local library.');
          }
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
  }, [campus, boston, j]);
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
      ambient.update(j, paused.current);
      audio.update(j.roadSpeed, j.soundImpact, j.driving && !paused.current, j.immersion, j.airborne);
      clear();
    };
    visibility();
    const down = (e: KeyboardEvent) => {
      if (panel) {
        if (e.code === 'Escape' && panel === 'pause' && !e.repeat) {
          e.preventDefault();
          show(null);
        }
        if (
          (e.code === 'Escape' && panel === 'help') ||
          (e.code === 'KeyT' && panel === 'sky') ||
          (e.code === 'KeyQ' && panel === 'graphics' && !e.repeat)
        )
          show(null);
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (movement.includes(e.code)) {
        e.preventDefault();
        // A held accelerator must not restart the car after a tow.
        if (j.immersion || (engine && e.repeat)) return;
        j.input.keys.add(e.code);
      }
      if (e.repeat) return;
      if (next && j.driving && !j.immersion && driveCameraKey(e.code)) return;
      if (next && e.code === 'KeyQ') show('graphics');
      if (next && e.code === 'KeyB' && !j.visit && (!j.inside || j.home.venue === 'garage')) show('garage');
      if (next && e.code === 'KeyP' && j.inside) show('plan');
      if (e.code === 'KeyO' && j.inside) {
        if (j.mode === 'photo') j.photo();
        show('objects');
      }
      if (e.code === 'KeyV') j.vehicle();
      if (e.code === 'KeyC') j.camera();
      if (next && e.code === 'KeyX' && j.mode === 'walk' && j.thirdPerson) j.walkShoulder *= -1;
      if (e.code === 'KeyF') j.fastTravel();
      if (e.code === 'KeyM' && !j.inside && !j.visit) show('map');
      if (e.code === 'KeyT' && boston && !j.inside && !j.visit) show('sky');
      if (e.code === 'KeyH') hide((v) => !v);
      if (e.code === 'KeyE' || e.code === 'KeyG') {
        if (next && j.mode === 'room' && !j.home.venue && !j.nearPortal(5))
          notify(j.portals.length ? doorHint : 'Choose a room on the floor plan');
        else j.action();
      }
      if (e.code === 'KeyR') j.immersion ? j.recover() : j.reset();
      if (e.code === 'Slash') show('help');
      if (e.code === 'Escape') {
        if (next && j.mode !== 'photo' && (!j.auto || document.pointerLockElement)) {
          e.preventDefault();
          release();
          pause();
          return;
        }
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
  }, [audio, j, panel, boston, next, ambient, release, pause, engine]);
  function look(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const u = e.clientX - d.x,
      v = e.clientY - d.y,
      k = 1.79 / Math.min(850, e.currentTarget.clientHeight);
    // A desktop drag and a free mouse stroke both turn in the same direction.
    // Touch keeps its original grab-and-pan gesture.
    const sign =
      next && e.pointerType === 'mouse' && (j.mode === 'walk' || j.mode === 'room' || j.mode === 'visit')
        ? 1
        : -1;
    const gain = sign === 1 ? settings.sensitivity : 1;
    j.input.turn += sign * u * k * gain;
    j.input.tilt -= sign * v * k * gain * (sign === 1 && settings.invert ? -1 : 1);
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
    visit = j.visit,
    manual = j.manualVisit;
  const city = !inside && !visit;
  const goRoom = (i: number) => {
    j.switchRoom(i);
    close();
    report();
  };
  const toggleSound = () => {
    if (sound) {
      audio.dispose();
      ambient.dispose();
    } else if (!audio.enable()) {
      notify('Driving sounds unavailable in this browser');
      return;
    } else if (next) ambient.enable();
    setSound(!sound);
  };
  const title = visit
    ? visit.stage
    : inside
      ? (h.layout?.rooms[j.roomIndex].name ?? h.title)
      : j.driving
        ? j.hint
        : j.street;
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
  const doorway = j.doorTarget ?? j.nearPortal();
  useEffect(() => {
    if (notice === doorHint && (doorway || !inside)) notify('');
  }, [doorway, notice, inside]);
  return (
    <main
      data-version={next ? versionLabel : undefined}
      data-terrain={engine?.terrain}
      data-immersion={j.immersion?.time.toFixed(3)}
      data-clearance={j.driving ? j.suspensionRoad?.clearance.toFixed(3) : undefined}
      data-landing={engine && j.driving ? j.landingSpeed.toFixed(2) : undefined}
      data-lighting={engine?.lighting}
      data-fps={engine?.fps}
      data-target={engine?.target}
      data-pixels={engine ? engine.width + 'x' + engine.height : undefined}
      data-quality={next ? preferences.quality : undefined}
      data-room={inside ? j.roomIndex : undefined}
      data-doors={next && inside ? j.portals.length : undefined}
      className={'roam4 roam5' + (next ? ' roam7' : '') + (hidden ? ' hide-ui' : '')}
      data-weather={boston ? skySettings.weather : undefined}
      data-hour={boston ? skySettings.hour.toFixed(3) : undefined}
      data-elevation={boston ? j.ground(...j.pos).toFixed(2) : undefined}
      data-area={boston ? 'boston' : campus ? 'umass' : 'back-bay'}
      data-ready={ready}
      data-mode={j.mode}
      data-slip={next && j.driving ? j.tireSlip.toFixed(3) : undefined}
      data-drift={next && j.driving ? j.driftAngle.toFixed(3) : undefined}
      data-handbrake={next && j.driving ? j.handbrake : undefined}
      data-pedestrian-hits={next ? j.traffic.pedestrians?.hits : undefined}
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
      data-lift={manual?.ride.lift.toFixed(2)}
      data-visit-x={manual?.camera.x.toFixed(2)}
      data-visit-z={manual?.camera.z.toFixed(2)}
      data-visit-yaw={manual?.camera.yaw.toFixed(4)}
      data-yaw={j.yaw.toFixed(4)}
      data-locked={locked}
      data-floor={visit?.floor ?? (inside ? h.floor : 1)}
      data-x={j.pos[0].toFixed(2)}
      data-z={j.pos[1].toFixed(2)}
      data-speed={j.speed.toFixed(1)}
      data-distance={Math.round(j.distance)}
      data-room-x={j.nav?.pose.x.toFixed(2)}
      data-room-z={j.nav?.pose.z.toFixed(2)}
      data-room-route={j.nav?.route.length}
      data-room-yaw={j.nav?.pose.yaw.toFixed(4)}
      data-door-target={j.doorTarget?.to}
      data-open-door={j.openDoor?.to}
    >
      <div
        className="viewport"
        ref={viewport}
        onPointerDown={(e) => {
          if (document.pointerLockElement === e.currentTarget) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, amount: 0 };
        }}
        onWheel={(e) => {
          if (!next || paused.current || j.mode !== 'walk' || !j.thirdPerson || e.ctrlKey || e.metaKey)
            return;
          const pixels =
            e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? e.currentTarget.clientHeight : 1);
          j.walkZoom = Math.min(1.5, Math.max(0.64, j.walkZoom * Math.exp(pixels * 0.0013)));
        }}
        onPointerMove={look}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          if (document.pointerLockElement === e.currentTarget) {
            drag.current = null;
            if (e.button === 0 && !j.auto) controls.current?.pick(0, 0);
            return;
          }
          const press = drag.current;
          drag.current = null;
          if (!press || press.id !== e.pointerId || press.amount >= 5 || e.button !== 0 || paused.current)
            return;
          // Consume the capture gesture. A second click uses the reticle.
          if (canLock && e.pointerType === 'mouse' && !e.altKey && !e.ctrlKey && !e.metaKey) {
            void toggleLock();
            return;
          }
          if (!j.auto) {
            const b = e.currentTarget.getBoundingClientRect();
            controls.current?.pick(
              ((e.clientX - b.x) / b.width) * 2 - 1,
              1 - ((e.clientY - b.y) / b.height) * 2,
            );
          }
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
          {engine?.hud && !panel && (
            <output className="timing8">
              {engine.fps || '…'} FPS{' '}
              <span>
                {engine.width} × {engine.height}
              </span>
            </output>
          )}
          {locked && <i className="aim7" aria-hidden />}
          <div className="hud4">
            {locked && (
              <div className="playHint7 frost">
                <kbd>Esc</kbd> Menu
              </div>
            )}
            <div className="veil4" />
            <header>
              <div className="identity5">
                <div className="brand">
                  <Layers3 fill="#ffcd83" strokeWidth={2} />
                  Roam<span>{versionLabel}</span>
                </div>
                {next && j.driving && !j.immersion && <DriveCamera />}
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
                {next && <GraphicsButton active={panel === 'graphics'} open={() => show('graphics')} />}
              </div>
              <nav>
                {city && (
                  <>
                    {next && <GarageButton open={() => open('garage')} />}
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
                {next && inside && h.venue === 'garage' && <GarageButton open={() => show('garage')} />}
                {next && inside && !h.venue && (
                  <button className="frost" aria-label="Floor plan" onClick={() => show('plan')}>
                    <Layers3 />
                    <span>Floor plan</span>
                  </button>
                )}
                {inside && !h.venue && (
                  <button
                    className="frost"
                    aria-label={h.plan.modeled ? 'Room objects' : 'Detected objects'}
                    onClick={() => {
                      if (photo) j.photo();
                      show('objects');
                    }}
                  >
                    <Scan />
                    <span>Objects · {review.room.plan.objects.length}</span>
                  </button>
                )}
                {canLock && (
                  <button
                    className="frost capture7"
                    aria-pressed={locked}
                    onClick={toggleLock}
                    aria-label="Continuous mouse look"
                    title={
                      locked
                        ? 'Pause and show settings (Esc)'
                        : 'Click the scene or press L to capture the mouse'
                    }
                  >
                    {locked ? <Crosshair /> : <MousePointer2 />} <span>Mouse look</span>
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
              {boston && city && !j.immersion && (
                <span className="elevation6">
                  <svg viewBox="0 0 22 16" aria-hidden="true">
                    <path d="m1 14 6-10 4 6 4-8 6 12z" />
                  </svg>
                  {j.ground(...j.pos).toFixed(1)} m <i /> {slope(j)}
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
            {city && !j.immersion && (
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
                {next && <Bench j={j} />}
                <Mini j={j} open={() => open('map')} />
              </>
            )}
            {visit && (
              <div className={'visit4 frost' + (manual ? ' lift7' : '')}>
                <div aria-live="polite">
                  <div className="overline">
                    {manual ? h.title : visit.returning ? 'Leaving' : 'Visiting'}
                  </div>
                  <strong>{manual ? manual.hint : h.title}</strong>
                </div>
                {manual?.action && (
                  <button className="mint" aria-label={manual.action} onClick={() => manual.activate()}>
                    {manual.action} <kbd>E</kbd>
                  </button>
                )}
                {h.floor > 1 && (
                  <button className="outline" onClick={() => j.skip()}>
                    Skip ride
                    <ChevronsRight size={18} />
                  </button>
                )}
              </div>
            )}
            {j.immersion && (
              <section className="recovery8 frost" aria-label="Water recovery">
                <Waves aria-hidden />
                <div>
                  <strong role="status">Engine flooded</strong>
                  <span>Returning to shore in {Math.ceil(towDelay - j.immersion.time)} s</span>
                </div>
                <button className="mint" aria-label="Recover now" onClick={() => j.recover()}>
                  Recover now <kbd>R</kbd>
                </button>
              </section>
            )}
            {!visit && !j.immersion && (
              <div className="console4">
                {inside && h.layout && h.layout.rooms.length > 1 && (
                  <div className="switch7 frost">
                    {h.layout.rooms.map((r, k) => {
                      const door = !photo && j.portals.find((p) => p.to === k);
                      return (
                        <button
                          key={k}
                          aria-pressed={k === j.roomIndex}
                          title={door ? 'Walk through the door to ' + r.name : r.name}
                          onClick={() => {
                            if (!door || !j.useDoor(door)) goRoom(k);
                          }}
                        >
                          {door && <DoorOpen size={14} aria-hidden />}
                          {r.name}
                        </button>
                      );
                    })}
                  </div>
                )}
                {inside && doorway && (
                  <button
                    className="mint through7"
                    onClick={() => {
                      if (j.doorTarget) j.cancel();
                      else j.useDoor(doorway);
                      report();
                    }}
                  >
                    {j.doorTarget ? 'Stop walking' : 'Walk to ' + doorway.name + ' · E'}
                  </button>
                )}
                <div className="keys4">
                  {photo
                    ? 'Drag to look around'
                    : j.auto
                      ? j.hint + '  ·  WASD to take over'
                      : j.driving
                        ? 'W S   Accelerate / reverse     A D   Steer     Space   Brake' +
                          (next ? '     Shift   Handbrake' : '')
                        : next && canLock
                          ? 'W A S D   Move     Mouse   Look     Shift   Sprint     ' +
                            (locked ? 'Esc   Menu' : 'Click   Mouse look     Esc   Menu')
                          : 'W A S D   Move      Drag   Look      Shift   Sprint'}
                </div>
                <div className="dock4 frost">
                  {city ? (
                    <>
                      {next && j.driving ? (
                        <button
                          className="handbrake7"
                          title="Hold the handbrake (Shift)"
                          aria-label="Handbrake"
                          aria-pressed={j.handbrake}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.currentTarget.setPointerCapture(e.pointerId);
                            j.input.keys.add('Handbrake');
                          }}
                          onLostPointerCapture={() => j.input.keys.delete('Handbrake')}
                          onContextMenu={(e) => e.preventDefault()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') j.input.keys.add('Handbrake');
                          }}
                          onKeyUp={(e) => {
                            if (e.key === 'Enter') j.input.keys.delete('Handbrake');
                          }}
                          onBlur={() => j.input.keys.delete('Handbrake')}
                        >
                          <CircleParking />
                          <span>Handbrake</span>
                        </button>
                      ) : (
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
                      )}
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
                        </>
                      )}
                      {(j.driving || next) && (
                        <button
                          className="reset"
                          aria-pressed={sound}
                          aria-label={
                            sound
                              ? 'Mute driving sounds'
                              : next
                                ? 'Enable city and driving sounds'
                                : 'Enable driving sounds'
                          }
                          onClick={toggleSound}
                        >
                          {sound ? <Volume2 /> : <VolumeX />}
                        </button>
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
            {(!visit || manual) && !photo && !j.immersion && (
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
      {panel === 'pause' && (
        <PauseMenu
          location={inside || visit ? title : (boston?.region(j.pos) ?? 'Boston')}
          canLock={canLock}
          settings={settings}
          changeLook={changeLook}
          quality={preferences.quality}
          chooseQuality={chooseQuality}
          sound={sound}
          toggleSound={toggleSound}
          resume={() => {
            close();
            paused.current = false;
            if (canLock) void toggleLock();
          }}
          cursor={() => {
            hide(false);
            close();
          }}
          controls={() => show('help')}
          plan={inside && !h.venue ? () => show('plan') : undefined}
          map={city ? () => show('map') : undefined}
        />
      )}
      {panel === 'graphics' && (
        <Graphics engine={engine} quality={preferences.quality} choose={chooseQuality} close={close} />
      )}
      {panel === 'garage' && <Garage close={close} />}
      {panel === 'plan' && inside && <FloorView j={j} go={goRoom} close={close} />}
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
            setHomes((all) =>
              all.some((h) => h.id === home.id)
                ? all.map((h) => (h.id === home.id ? home : h))
                : [...all, home],
            );
            select(home);
            notify('Saved locally · ' + home.title + ' is on your map');
          }}
        />
      )}
      {panel === 'help' && (
        <div className="helpCover" onClick={close}>
          <div
            role="dialog"
            aria-label="Controls"
            className="help4 frost"
            onClick={(e) => e.stopPropagation()}
          >
            <button aria-label="Close controls" className="x" onClick={close}>
              <X />
            </button>
            <div className="overline">Roam {versionLabel}</div>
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
            {next && (
              <label className="quality7">
                Graphics quality
                <select
                  value={preferences.quality}
                  onChange={(e) => chooseQuality(e.target.value as Quality)}
                >
                  {levels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
            )}
            {[
              ...(next
                ? [
                    ['Q', 'Graphics quality'],
                    ['B', 'Garage and paint'],
                    ['1–5', 'Driving cameras · C to cycle'],
                    ['P', 'Floor plan inside a home'],
                    ['Click', 'Capture mouse · Click again to interact at the dot'],
                    ['Esc', 'Pause and change settings'],
                    ['L', 'Toggle mouse capture · Alt-click for direct interaction'],
                    ['Wheel', 'Adjust third-person distance'],
                    ['X', 'Swap camera shoulder'],
                  ]
                : []),
              ['WASD', 'Move or drive'],
              ['Drag', 'Look around on foot'],
              ['Shift', next ? 'Sprint on foot · Handbrake while driving' : 'Sprint'],
              ['C', 'Switch walking camera'],
              ['F', 'Fast travel to this home'],
              ['V', 'Drive or park'],
              ['Space', 'Brake'],
              ['O', 'Review objects in a room'],
              [
                'E',
                next
                  ? 'Open a door, call the lift or select a floor'
                  : campus
                    ? 'Go to door, enter or exit'
                    : 'Route, enter or exit',
              ],
              ['M', 'Map and homes'],
              ...(boston ? [['T', 'Time, weather and day cycle']] : []),
              ['H', 'Hide the interface'],
              [
                'R',
                boston
                  ? engine
                    ? 'Recover in water or reset to Beacon Hill'
                    : 'Reset to Beacon Hill'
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
              buildings with a map pin have interiors.
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
