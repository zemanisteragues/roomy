'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  Box,
  CarFront,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  Footprints,
  LoaderCircle,
  Map,
  Maximize,
  Minimize,
  Mouse,
  Plus,
  RotateCcw,
  ScanLine,
  Upload,
  X,
} from 'lucide-react';
import { Compass } from '../Instruments';
import { clamp, newInput, type Mode, type Pose, type Point } from '../../lib/navigation';
import { reachableArea } from '../../lib/v001/motion';
import { toggleObject } from '../../lib/v001/objects';
import type { Plan, RoomObject } from '../../lib/v001/types';
import type { Controller } from './World';
import Inspector, { label } from './Inspector';
import Floorplan from './Floorplan';

const World = dynamic(() => import('./World'), { ssr: false });
const titles = {
  gallery: 'Spaces',
  map: 'Floor plan',
  help: 'Explore the room',
  import: 'Reconstruct a room',
  objects: 'Detected objects',
};
type Panel = keyof typeof titles;
const keys = [
  'KeyW',
  'KeyS',
  'KeyA',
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
];
const pad = (n: number) => String(n).padStart(2, '0');

export default function Lab({ samples }: { samples: Plan[] }) {
  const [spaces, setSpaces] = useState(samples);
  const [room, setRoom] = useState(samples[0]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [focus, setFocus] = useState<RoomObject>();
  const [mode, setMode] = useState<Mode>('walk');
  const [panel, show] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, notify] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [input] = useState(newInput);
  const [stick, setStick] = useState<Point>([0, 0]);
  const [view, setView] = useState<{ pose: Pose; route: Point[] }>();
  const controller = useRef<Controller | null>(null);
  const pointer = useRef<{ id: number; x: number; y: number; delta: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const drive = mode === 'drive';
  const index = spaces.findIndex((s) => s.id === room.id);
  const start = clamp(index - 1, 0, spaces.length - 3);
  const plan = useMemo(
    () => ({ ...room, objects: room.objects.filter((o) => !hidden.includes(o.id)) }),
    [room, hidden],
  );
  const area = useMemo(() => reachableArea(plan.boundary, plan.objects, 0.22, plan.spawn), [plan]);
  const previous = useMemo(() => reachableArea(room.previous, [], 0.285), [room]);
  const pose = view?.pose ?? { x: plan.spawn[0], z: plan.spawn[1], yaw: plan.heading, speed: 0, pitch: 0 };
  const route = view?.route ?? [];
  const report = useCallback((pose: Pose, route: Point[]) => {
    setView((old) =>
      old &&
      old.pose.x === pose.x &&
      old.pose.z === pose.z &&
      old.pose.yaw === pose.yaw &&
      old.pose.pitch === pose.pitch &&
      old.route.length === route.length &&
      old.route.at(-1) === route.at(-1)
        ? old
        : { pose, route },
    );
  }, []);
  useEffect(() => {
    fetch('/service/v001')
      .then((r) => (r.ok ? r.json() : []))
      .then((rooms: Plan[]) => {
        if (rooms.length)
          setSpaces((old) => [...old, ...rooms.filter((t) => !old.some((s) => s.id === t.id))]);
      })
      .catch(() => {});
    const full = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', full);
    return () => document.removeEventListener('fullscreenchange', full);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => notify(''), 2500);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
    function clear() {
      input.keys.clear();
      input.stick = [0, 0];
      setStick([0, 0]);
      pointer.current = null;
    }
    clear();
    function keydown(e: KeyboardEvent) {
      if (panel || e.metaKey || e.ctrlKey || e.altKey) return;
      if (keys.includes(e.code)) {
        if (e.code === 'Space' && !drive && (e.target as HTMLElement).matches('button:focus-visible')) return;
        e.preventDefault();
        input.keys.add(e.code);
      }
      if (e.repeat) return;
      switch (e.code) {
        case 'KeyV':
          setMode(drive ? 'walk' : 'drive');
          break;
        case 'KeyR':
          input.reset = true;
          setFocus(undefined);
          break;
        case 'KeyM':
          show('map');
          break;
        case 'KeyO':
          show('objects');
          break;
        case 'Slash':
          show('help');
          break;
        case 'Escape':
          setFocus(undefined);
          break;
      }
    }
    const up = (e: KeyboardEvent) => {
      input.keys.delete(e.code);
    };
    window.addEventListener('blur', clear);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('blur', clear);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', up);
    };
  }, [input, panel, drive]);

  function select(p: Plan) {
    show(null);
    if (p.id === room.id) return;
    Object.assign(input, newInput());
    setView(undefined);
    setMode('walk');
    setRoom(p);
    setHidden([]);
    setFocus(undefined);
    notify('');
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const prev = pointer.current;
    if (!prev || prev.id !== e.pointerId) return;
    const dx = e.clientX - prev.x,
      dy = e.clientY - prev.y;
    const factor = 1.65 / Math.min(850, e.currentTarget.clientHeight) / input.zoom;
    input.turn -= dx * factor;
    input.tilt += dy * factor;
    prev.delta += Math.abs(dx) + Math.abs(dy);
    prev.x = e.clientX;
    prev.y = e.clientY;
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    const prev = pointer.current;
    if (!prev || prev.id !== e.pointerId) return;
    pointer.current = null;
    if (prev.delta > 5 || drive) return;
    const { width, height, left, top } = e.currentTarget.getBoundingClientRect();
    if (!controller.current?.pick((2 * (e.clientX - left)) / width - 1, 1 - (2 * (e.clientY - top)) / height))
      notify('Choose a spot on the floor');
  }
  function steer(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = e.currentTarget.getBoundingClientRect(),
      x = e.clientX - b.x - b.width / 2,
      y = e.clientY - b.y - b.height / 2;
    const scale = Math.max(28, Math.hypot(x, y));
    input.stick = [x / scale, y / scale];
    setStick(input.stick);
  }
  async function upload(image: File) {
    if (busy) return;
    if (image.size > 25 * 1024 ** 2) {
      setError('Choose a file under 25 MB.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = new FormData();
      data.set('file', image);
      const response = await fetch('/service/v001', { method: 'POST', body: data });
      const result = await response.json();
      if (!response.ok) {
        setError(result.detail || 'Unable to process this photo.');
        return;
      }
      setSpaces((old) => (old.some((s) => s.id === result.id) ? old : [...old, result]));
      select(result);
    } catch {
      setError('Check the Python service and the local model downloads.');
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }
  async function download() {
    if (!controller.current || busy) return;
    setBusy(true);
    try {
      await controller.current.save();
      notify('Room exported as GLB');
    } catch {
      notify('Room export failed');
    } finally {
      setBusy(false);
    }
  }
  function locate(o: RoomObject) {
    setMode('walk');
    setFocus(o);
    show(null);
    controller.current?.look(o);
  }
  function toggle(id: string) {
    setHidden((old) => toggleObject(room, old, id));
    setFocus(undefined);
  }
  return (
    <main
      className="lab"
      data-ready={!!view}
      data-room={plan.id}
      data-mode={mode}
      data-x={pose.x.toFixed(3)}
      data-z={pose.z.toFixed(3)}
      data-objects={plan.objects.length}
      data-route={route.length}
    >
      <div
        className="viewport"
        onPointerDown={(e) => {
          if (!view || pointer.current || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, delta: 0 };
        }}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={() => (pointer.current = null)}
        onWheel={(e) => {
          input.zoom = clamp(input.zoom - e.deltaY * 0.001, 0.78, 1.65);
        }}
      >
        <World
          plan={plan}
          input={input}
          mode={mode}
          selected={focus?.id}
          api={controller}
          paused={!!panel}
          onPose={report}
        />
      </div>
      {!view && (
        <div className="loading">
          <LoaderCircle className="spin" />
          Building the room…
        </div>
      )}
      <div className="shade" />
      <header>
        <a href="/" title="Open the original viewer" className="brand">
          <Box fill="currentColor" stroke="#26311c" strokeWidth="1.3" />
          Roam <small>v001</small>
        </a>
        <Compass yaw={pose.yaw} />
        <nav>
          <button
            className="glass import detector"
            onClick={() => show('objects')}
            aria-label="Detected objects"
          >
            <ScanLine />
            <span>Objects</span>
            <b>{plan.objects.length}</b>
          </button>
          <button
            className="glass import"
            onClick={() => {
              setError('');
              show('import');
            }}
            aria-label="Import"
          >
            <Plus />
            <span>Import</span>
          </button>
          <button className="glass round" aria-label="Help" onClick={() => show('help')}>
            <CircleHelp />
          </button>
          <button
            className="glass round full"
            aria-label="Fullscreen"
            onClick={() =>
              fullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
            }
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>
        </nav>
      </header>
      <div
        className="joystick"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          steer(e);
        }}
        onPointerMove={steer}
        onLostPointerCapture={() => {
          input.stick = [0, 0];
          setStick([0, 0]);
        }}
      >
        <span style={{ transform: 'translate(' + stick[0] * 27 + 'px,' + stick[1] * 27 + 'px)' }} />
      </div>
      <section className="spaces">
        <div className="eyebrow">
          <span className="dot" /> SPACE {pad(index + 1)}{' '}
          <span className="count">/ {pad(spaces.length)}</span>
        </div>
        <button className="space-title" aria-label="Choose a space" onClick={() => show('gallery')}>
          <h1>{room.title}</h1>
          <ChevronDown />
        </button>
        <div className="strip">
          {spaces.slice(start, start + 3).map((s) => (
            <button
              key={s.id}
              className="thumb"
              onClick={() => select(s)}
              aria-pressed={room.id === s.id}
              aria-label={s.title}
              title={s.title}
              style={{
                backgroundImage:
                  'url(' +
                  (samples.includes(s) && s.size[0] !== s.size[1] ? '/scenes/' + s.id + '.jpg' : s.photo) +
                  ')',
              }}
            />
          ))}
          <button
            aria-label="Next space"
            className="glass next-space"
            onClick={() => select(spaces[(index + 1) % spaces.length])}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </section>
      <div className="bottom">
        <div className="hints">
          <span className="keys">
            {['W', 'A', 'S', 'D'].map((k) => (
              <kbd key={k}>{k}</kbd>
            ))}
          </span>
          {drive ? 'Drive' : 'Move'}
          <i />
          <Mouse size={15} /> Drag to look <i />
          {drive ? 'Space to brake' : 'Click to walk'}
        </div>
        <div className="glass tools">
          <div className="switch">
            <button aria-pressed={!drive} onClick={() => setMode('walk')}>
              <Footprints /> Walk
            </button>
            <button aria-pressed={drive} onClick={() => setMode('drive')}>
              <CarFront /> Drive
            </button>
          </div>
          <div className="icons">
            <button
              title="Reset view"
              aria-label="Reset view"
              onClick={() => {
                input.reset = true;
                setFocus(undefined);
              }}
            >
              <RotateCcw />
            </button>
            <button title="Floor plan" aria-label="Floor plan" onClick={() => show('map')}>
              <Map />
            </button>
            <button
              title="Download room as GLB"
              aria-label="Download room"
              disabled={busy || !view}
              onClick={download}
            >
              {busy ? <LoaderCircle className="spin" /> : <Download />}
            </button>
          </div>
        </div>
      </div>
      <button className="glass locator mini" aria-label="Open floor plan" onClick={() => show('map')}>
        <Floorplan plan={plan} pose={pose} route={route} selected={focus?.id} />
        <span>
          <span className="dot" /> ~{Math.round(area)} m² walkable
        </span>
      </button>
      {focus && (
        <button className="glass focused" onClick={() => setFocus(undefined)}>
          {label(focus)}
          {focus.source !== 'modeled' && ' · ' + Math.round(focus.score * 100) + '%'} <X size={14} />
        </button>
      )}
      {notice && (
        <div className="glass toast" role="status">
          {notice}
        </div>
      )}
      <dialog
        ref={dialog}
        className={panel === 'gallery' ? panel : 'panel-' + panel}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) show(null);
        }}
        onClick={(e) => {
          if (e.target === dialog.current && !busy) show(null);
        }}
      >
        {panel && (
          <article>
            <div className="panel-heading">
              <h2>{titles[panel]}</h2>
              <button className="round" aria-label="Close" disabled={busy} onClick={() => show(null)}>
                <X />
              </button>
            </div>
            {panel === 'gallery' &&
              spaces.map((s) => (
                <button key={s.id} onClick={() => select(s)}>
                  <span style={{ backgroundImage: 'url(' + s.photo + ')' }} />
                  {s.title}
                  {room.id === s.id && <Check />}
                </button>
              ))}
            {panel === 'objects' && (
              <Inspector plan={room} pose={pose} hidden={hidden} toggle={toggle} focus={locate} />
            )}
            {panel === 'map' && (
              <>
                <div className="map-frame">
                  <Floorplan
                    plan={plan}
                    pose={pose}
                    route={route}
                    selected={focus?.id}
                    onGo={
                      drive
                        ? undefined
                        : (x, z) => {
                            show(null);
                            input.target = [x, z];
                          }
                    }
                  />
                </div>
                <p>
                  {drive
                    ? 'Switch to Walk to choose a destination.'
                    : 'Pick a spot to walk there. Your route goes around furniture.'}
                </p>
                <dl>
                  <dt>Walkable floor · v001</dt>
                  <dd>~{area.toFixed(1)} m²</dd>
                  <dt>Original capture · MVP</dt>
                  <dd>~{previous.toFixed(1)} m²</dd>
                </dl>
                <p className="subtle">
                  Estimated from each model’s reachable floor and walking clearance. Room dimensions and
                  unseen areas are inferred from one photo.
                </p>
                {drive && (
                  <button className="action" onClick={() => setMode('walk')}>
                    Switch to Walk
                  </button>
                )}
              </>
            )}
            {panel === 'help' && (
              <section className="help">
                {[
                  ['Walk or steer', 'W A S D'],
                  ['Turn', '← →'],
                  ['Look around', 'Drag'],
                  ['Zoom', 'Scroll'],
                  ['Walk / Drive', 'V'],
                  ['Stop', 'Space'],
                  ['Reset view', 'R'],
                  ['Floor plan', 'M'],
                  ['Detected objects', 'O'],
                ].map(([k, v]) => (
                  <div key={k}>
                    {k}
                    <kbd>{v}</kbd>
                  </div>
                ))}
                <p>
                  Use the floor plan to walk behind furniture. Check the original photo under Objects to
                  locate items or hide false detections for this visit.
                </p>
                <p className="subtle">
                  v001 fits 3D furniture to the detected shapes and colors. Room size, furniture details and
                  hidden surfaces are estimates.
                </p>
                <a className="row" href="/">
                  Open the original viewer <ChevronRight />
                </a>
              </section>
            )}
            {panel === 'import' && (
              <>
                <p>
                  Choose a stitched 360° panorama, a wide crop or a square photo. For best results, shoot at
                  eye level and keep the floor visible.
                </p>
                <input
                  hidden
                  ref={file}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload(f);
                  }}
                />
                <button
                  className="drop"
                  disabled={busy}
                  onClick={() => file.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files[0];
                    if (f) upload(f);
                  }}
                >
                  {busy ? (
                    <>
                      <LoaderCircle className="spin" />
                      Detecting and placing furniture…
                    </>
                  ) : (
                    <>
                      <Upload />
                      Choose or drop a photo<small>JPEG, PNG or WebP · Up to 25 MB</small>
                    </>
                  )}
                </button>
                {error && <p role="alert">{error}</p>}
                <p className="subtle">
                  Processing and storage are local. The first import may download model weights. The room and
                  objects are approximations.
                </p>
              </>
            )}
          </article>
        )}
      </dialog>
    </main>
  );
}
