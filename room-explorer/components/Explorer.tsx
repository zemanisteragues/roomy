'use client';

import dynamic from 'next/dynamic';
import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent,
} from 'react';
import {
  ArrowUpRight,
  Camera,
  CarFront,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  Footprints,
  ImagePlus,
  Info,
  Layers3,
  LoaderCircle,
  Maximize,
  Minimize,
  Mouse,
  Plus,
  RotateCcw,
  Scan,
  Upload,
  X,
} from 'lucide-react';
import {
  clamp,
  clearance,
  deg,
  walkFov,
  newInput,
  type Mode,
  type Pose,
  type Space,
} from '../lib/navigation';
import { Compass, Radar } from './Instruments';

const World = dynamic(() => import('./World'), { ssr: false });
type Panel = 'info' | 'import' | 'help' | 'gallery' | 'map';
const emptyPose = { x: 0, z: 0, yaw: 0, pitch: 0, speed: 0 };
const pad = (n: number) => String(n).padStart(2, '0');
const hotkeys = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowLeft',
  'ArrowRight',
  'ArrowDown',
  'KeyI',
  'KeyJ',
  'KeyK',
  'KeyL',
  'Space',
];
class WorldBoundary extends Component<
  { url: string; children: ReactNode; onError: (e: Error) => void },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidUpdate(prev: { url: string }) {
    if (prev.url !== this.props.url && this.state.error) this.setState({ error: false });
  }
  componentDidCatch(error: Error) {
    this.props.onError(error);
  }
  render() {
    return this.state.error ? null : this.props.children;
  }
}

function Wordmark() {
  return (
    <div className="brand">
      <svg viewBox="0 0 36 38" width="36" height="38" fill="currentColor" aria-hidden="true">
        <path d="M18 1 34 9.7 18 18.5 2 9.7ZM2 13 16.5 21 16.5 37 2 29ZM34 13 34 29 19.5 37 19.5 21Z" />
        <path d="m18 7.8 5.6 3-5.6 3.1-5.6-3.1z" fill="#1a2016" />
      </svg>
      Roam
    </div>
  );
}

export default function Explorer({ samples }: { samples: Space[] }) {
  const [rooms, setRooms] = useState(samples);
  const [room, setRoom] = useState(samples[0]);
  const [capture, setCapture] = useState(false);
  const [mode, setMode] = useState<Mode>('walk');
  const [wire, setWire] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [pose, setPose] = useState<Pose>(emptyPose);
  const [ready, setReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [importError, setImportError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [stick, setStick] = useState([0, 0]);
  const [zoom, setZoom] = useState(1);
  const [input] = useState(newInput);
  const container = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);
  const model = capture && room.capture ? room.capture : room.room;
  const url = room.base + model.file;
  const drive = mode === 'drive';
  const label = !model.panorama ? 'Original view' : room.capture ? 'AI extended' : '360° panorama';
  const index = rooms.findIndex((r) => r.id === room.id);
  const first = clamp(index - 1, 0, rooms.length - 3);
  const wide = !model.panorama && model.size[0] > model.size[1] * 2.05;

  useEffect(() => {
    fetch('/service/scenes')
      .then((r) => (r.ok ? r.json() : []))
      .then((data: Space[]) => {
        if (data.length) setRooms((old) => old.concat(data.filter((s) => !old.some((t) => t.id === s.id))));
      })
      .catch(() => {}); // The pre-built spaces also run with the API offline.
  }, []);
  useEffect(() => setZoom(1), [mode]);
  const report = useCallback((p: Pose) => {
    setReady(true);
    setPose((old) =>
      Math.abs(p.x - old.x) +
        Math.abs(p.z - old.z) +
        Math.abs(p.yaw - old.yaw) +
        Math.abs(p.pitch - old.pitch) +
        Math.abs(p.speed - old.speed) >
      0.0001
        ? p
        : old,
    );
  }, []);
  const onError = useCallback((e: Error) => setError(e.message || 'Unable to open this model.'), []);

  const select = (space: Space, source = false) => {
    setPanel(null);
    const next = space.base + (source && space.capture ? space.capture : space.room).file;
    if (url === next) return;
    setReady(false);
    setError('');
    setWire(false);
    setZoom(1);
    Object.assign(input, newInput());
    setRoom(space);
    setCapture(source);
    if (!space.room.panorama || source) setMode('walk');
  };
  const reset = useCallback(() => {
    input.reset = true;
    setZoom(1);
  }, [input]);
  const snap = useCallback(() => {
    const canvas = container.current?.querySelector('canvas');
    if (!canvas || !ready) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'roam-' + room.id + '-' + Date.now() + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      setMessage('Snapshot saved');
    });
  }, [room, ready]);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(''), 1700);
    return () => clearTimeout(id);
  }, [message]);
  useEffect(() => {
    const change = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  useEffect(() => {
    if (panel) dialog.current?.showModal();
    else dialog.current?.close();
    const cancel = () => {
      input.keys.clear();
      input.stick = [0, 0];
      input.target = null;
      pointer.current = null;
      setStick([0, 0]);
    };
    cancel();
    function keydown(event: KeyboardEvent) {
      if (panel || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'Space' && (event.target as HTMLElement).matches('button:focus-visible') && !drive)
        return;
      if (hotkeys.includes(event.code) && event.target instanceof HTMLButtonElement) {
        event.target.blur();
      }
      if (hotkeys.includes(event.code)) {
        event.preventDefault();
        input.keys.add(event.code);
      }
      if (event.repeat) return;
      switch (event.code) {
        case 'KeyV':
          if (model.panorama) setMode((m) => (m === 'walk' ? 'drive' : 'walk'));
          break;
        case 'KeyR':
          reset();
          break;
        case 'KeyM':
          setPanel('map');
          break;
        case 'KeyC':
          snap();
          break;
        case 'Slash':
          setPanel('help');
          break;
      }
    }
    function keyup(e: KeyboardEvent) {
      input.keys.delete(e.code);
    }
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', cancel);
    };
  }, [panel, input, model, reset, snap, drive]);

  async function upload(file: File) {
    if (busy) return;
    if (file.size > 25 * 1024 * 1024) {
      setImportError('Choose an image smaller than 25 MB.');
      return;
    }
    setImportError('');
    setBusy(true);
    try {
      const data = new FormData();
      data.set('file', file);
      const response = await fetch('/service/scenes', { method: 'POST', body: data });
      const result = await response.json();
      if (!response.ok) {
        setImportError(result.detail || 'This image could not be processed.');
        return;
      }
      setRooms((old) => (old.some((item) => item.id === result.id) ? old : [...old, result]));
      select(result);
    } catch {
      setImportError('Could not reach the local processor. Check that the Python service is running.');
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  function pointDown(e: PointerEvent<HTMLDivElement>) {
    if (!ready || pointer.current || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    input.target = null;
  }
  function pointMove(e: PointerEvent<HTMLDivElement>) {
    const prev = pointer.current;
    if (!prev || prev.id !== e.pointerId) return;
    const dx = e.clientX - prev.x,
      dy = e.clientY - prev.y;
    const factor = 1.55 / Math.min(860, e.currentTarget.clientHeight) / input.zoom;
    input.turn -= dx * factor;
    input.tilt += dy * factor;
    prev.x = e.clientX;
    prev.y = e.clientY;
    prev.moved += Math.abs(dx) + Math.abs(dy);
  }
  function walk(angle: number, length: number) {
    const room = clearance(model.boundary, pose.x, pose.z, angle) - 0.33;
    const d = Math.min(length, room);
    if (d <= 0.025) {
      setMessage('Edge of walkable area');
      return;
    }
    input.target = [pose.x + Math.sin(angle) * d, pose.z - Math.cos(angle) * d];
  }
  function pointUp(e: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.id !== e.pointerId) return;
    const moved = pointer.current.moved;
    pointer.current = null;
    if (drive || moved > 5) return;
    const { width, height } = e.currentTarget.getBoundingClientRect();
    const fov = (walkFov(model, width / height) * deg) / 2;
    const focal = (0.5 * height) / Math.tan(fov / input.zoom);
    const dx = (e.clientX - width / 2) / focal,
      dy = (height / 2 - e.clientY) / focal;
    const c = Math.cos(pose.pitch),
      s = Math.sin(pose.pitch);
    const angle = pose.yaw + Math.atan2(dx, c - s * dy);
    const drop = -s - c * dy;
    walk(angle, drop > 0.01 ? (Math.hypot(dx, c - s * dy) * 1.5) / drop : 1);
  }
  function joystick(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left - box.width / 2,
      y = e.clientY - box.top - box.height / 2;
    const f = Math.max(box.width * 0.32, Math.hypot(x, y));
    input.stick = [x / f, y / f];
    setStick(input.stick);
  }
  const distance = clearance(model.boundary, pose.x, pose.z, pose.yaw);
  // The marker points to the floor along the view direction. Do not float it
  // over a close wall or leave it in front of the controls when looking up.
  const markerHeight =
    0.5 +
    Math.tan(Math.atan2(1.5, Math.min(5.4, distance / 0.72)) + pose.pitch) /
      (2 * Math.tan((walkFov(model, 1) * deg * 0.5) / zoom));
  const showMarker =
    ready &&
    !drive &&
    model.panorama &&
    distance > 1.15 &&
    pose.speed < 0.05 &&
    Math.abs(pose.pitch) < 0.5 &&
    markerHeight < 0.77;
  return (
    <main
      data-ready={ready}
      data-mode={mode}
      data-model={model.file}
      data-x={pose.x.toFixed(3)}
      data-z={pose.z.toFixed(3)}
      data-heading={pose.yaw.toFixed(3)}
    >
      <div
        ref={container}
        className="viewport"
        aria-label="Interactive 3D room"
        onPointerDown={pointDown}
        onPointerMove={pointMove}
        onPointerUp={pointUp}
        onPointerCancel={() => {
          pointer.current = null;
        }}
        onWheel={(e) => {
          input.zoom = clamp(input.zoom * Math.exp(-e.deltaY * 0.001), 0.83, 1.8);
          setZoom(input.zoom);
        }}
      >
        <WorldBoundary url={url} onError={onError}>
          <World
            {...{ input, mode, wire, url, model, onError }}
            start={capture ? 0 : room.heading}
            onPose={report}
            paused={!!panel}
          />
        </WorldBoundary>
      </div>
      {(!ready || error) && (
        <div className="loading">
          {error ? (
            <>
              <strong>Couldn’t open the 3D view</strong>
              <p>{error}</p>
              <button className="action" onClick={() => location.reload()}>
                Try again
              </button>
            </>
          ) : (
            <>
              <LoaderCircle className="spin" />
              Opening {room.title}
            </>
          )}
        </div>
      )}
      <div className="shade" />
      <header>
        <Wordmark />
        <Compass yaw={pose.yaw} />
        <nav>
          <button
            className="glass import"
            aria-label="Import image"
            onClick={() => {
              setImportError('');
              setPanel('import');
            }}
          >
            <Plus />
            <span>Import</span>
          </button>
          <button
            className="glass round"
            title="Controls (?)"
            aria-label="Controls"
            onClick={() => setPanel('help')}
          >
            <CircleHelp />
          </button>
          <button
            className="glass round full"
            title="Toggle fullscreen"
            aria-label="Toggle fullscreen"
            onClick={() => {
              (document.fullscreenElement
                ? document.exitFullscreen()
                : (document.documentElement.requestFullscreen?.() ?? Promise.reject())
              ).catch(() => setMessage('Fullscreen unavailable'));
            }}
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </button>
        </nav>
      </header>

      {showMarker && (
        <button
          className="step"
          title="Walk forward"
          aria-label="Walk forward"
          onClick={() => walk(pose.yaw, 1.25)}
          style={{ top: markerHeight * 100 + '%' }}
        >
          <svg viewBox="0 0 80 42">
            <ellipse
              cx="40"
              cy="21"
              rx="36"
              ry="16"
              fill="#151c13"
              fillOpacity=".24"
              stroke="white"
              strokeWidth="2.5"
            />
            <path
              d="M24 24 40 16 56 24"
              stroke="white"
              fill="none"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
      <div className="spaces">
        <div className="eyebrow">
          <span className="dot" />
          SPACE {pad(index + 1)} <span className="count">/ {pad(rooms.length)}</span>
        </div>
        <button className="space-title" onClick={() => setPanel('gallery')} aria-label="Choose space">
          <h1>{room.title}</h1>
          <ChevronDown size={21} />
        </button>
        <div className="strip">
          {rooms.slice(first, first + 3).map((item) => (
            <button
              className="thumb"
              key={item.id}
              aria-label={item.title}
              title={item.title}
              aria-pressed={item.id === room.id}
              onClick={() => select(item)}
              style={{ backgroundImage: 'url(' + item.base + item.id + '.jpg)' }}
            />
          ))}
          <button
            className="next-space glass"
            aria-label="Next space"
            title="Next space"
            onClick={() => select(rooms[(index + 1) % rooms.length])}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="bottom">
        <div className="tools glass">
          <div className="switch">
            <button aria-pressed={!drive} onClick={() => setMode('walk')}>
              <Footprints />
              Walk
            </button>
            <button
              aria-pressed={drive}
              onClick={() =>
                model.panorama ? setMode('drive') : setMessage('Drive requires a full panorama')
              }
            >
              <CarFront />
              Drive
            </button>
          </div>
          <div className="icons">
            <button aria-label="Reset view" title="Reset view (R)" onClick={reset}>
              <RotateCcw />
            </button>
            <button aria-label="Save snapshot" title="Save snapshot (C)" onClick={snap}>
              <Camera />
            </button>
            <button
              aria-label="Scene details"
              title="Scene details and model export"
              onClick={() => setPanel('info')}
            >
              <Layers3 />
            </button>
          </div>
        </div>
        <div className="hints">
          <span className="keys">
            {['W', 'A', 'S', 'D'].map((k) => (
              <kbd key={k}>{k}</kbd>
            ))}
          </span>
          {drive ? 'Drive' : 'Move'}
          <i />
          <Mouse size={15} /> Drag to look
        </div>
      </div>

      <div className="locator">
        <button
          className="radar glass"
          aria-label="Movement map"
          title="Movement map (M)"
          onClick={() => setPanel('map')}
        >
          <Radar pose={pose} model={model} />
        </button>
        <button className="source" onClick={() => setPanel('info')}>
          <Info size={14} />
          {label}
        </button>
      </div>
      <div
        className="joystick"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          joystick(e);
        }}
        onPointerMove={joystick}
        onLostPointerCapture={() => {
          input.stick = [0, 0];
          setStick([0, 0]);
        }}
      >
        <span style={{ transform: 'translate(' + stick[0] * 28 + 'px,' + stick[1] * 28 + 'px)' }} />
      </div>
      {message && (
        <div className="toast glass" role="status">
          {message}
        </div>
      )}

      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) setPanel(null);
        }}
        onClick={(e) => {
          if (e.target === dialog.current && !busy) setPanel(null);
        }}
        aria-labelledby="panel-title"
      >
        <article>
          <div className="panel-heading">
            <h2 id="panel-title">
              {
                {
                  help: 'Controls',
                  gallery: 'Choose space',
                  import: 'Import a space',
                  info: 'Scene details',
                  map: 'Movement map',
                }[panel || 'help']
              }
            </h2>
            <button className="round" aria-label="Close" disabled={busy} onClick={() => setPanel(null)}>
              <X />
            </button>
          </div>
          {panel === 'gallery' && (
            <div className="gallery">
              {rooms.map((item) => (
                <button key={item.id} onClick={() => select(item)}>
                  <span style={{ backgroundImage: 'url(' + item.base + item.id + '.jpg)' }} />
                  {item.title}
                  {item.id === room.id && <Check />}
                </button>
              ))}
            </div>
          )}
          {panel === 'import' && (
            <>
              <p>
                Use a stitched 2:1 panorama for a full room. Square photos and wider crops (2.1:1 to 3:1) open
                as partial views.
              </p>
              <button
                disabled={busy}
                className={'drop ' + (dragOver ? 'over' : '')}
                onClick={() => fileInput.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (e.dataTransfer.files.length) upload(e.dataTransfer.files[0]);
                }}
              >
                {busy ? (
                  <>
                    <LoaderCircle className="spin" />
                    Estimating depth…
                  </>
                ) : (
                  <>
                    <Upload />
                    Choose a photo or drop it here<small>JPEG · PNG · WebP · Up to 25 MB</small>
                  </>
                )}
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) upload(e.target.files[0]);
                }}
              />
              {importError && <p role="alert">{importError}</p>}
              <p className="subtle">
                Your image is processed and stored on the local server. Export dual-lens files as panoramas in
                Insta360 Studio first.
              </p>
            </>
          )}
          {panel === 'info' && (
            <>
              <div className="details">
                <b>{room.title}</b>
                <span>{label}</span>
              </div>
              <p>
                {room.capture && !capture
                  ? 'The original square photo provides depth for the front view. AI generated the surrounding panorama and its texture. Unseen areas are imagined.'
                  : model.panorama
                    ? 'The panorama is projected onto a depth mesh. Travel is limited to the estimated open floor near the camera.'
                    : wide
                      ? 'This wide capture uses an estimated 155° horizontal view. Areas beyond the edges are unknown. Driving requires a full panorama.'
                      : 'This square photo covers about 100°. The grid marks the area outside the photo. Free driving requires a 360° panorama.'}
              </p>
              <dl>
                <dt>Source</dt>
                <dd>{room.original || room.title}</dd>
                <dt>Texture</dt>
                <dd>{model.size.join(' × ')}</dd>
                <dt>Triangles</dt>
                <dd>{model.triangles.toLocaleString('en-US')}</dd>
              </dl>
              {room.capture && (
                <button className="row" onClick={() => select(room, !capture)}>
                  <ImagePlus />
                  {capture ? 'Explore AI extension' : 'View original capture'}
                  <ArrowUpRight />
                </button>
              )}
              <button
                className="row"
                onClick={() => {
                  setWire(!wire);
                  setPanel(null);
                }}
              >
                <Scan />
                {wire ? 'Hide' : 'Show'} wireframe
              </button>
              <a className="action" download={room.id + (capture ? '-capture' : '') + '.glb'} href={url}>
                <Download />
                Download 3D model
              </a>
            </>
          )}
          {panel === 'help' && (
            <>
              <div className="help">
                {[
                  ['Move or drive', 'W A S D'],
                  ['Turn', '← →'],
                  ['Look around', 'Drag'],
                  ['Walk to a point', 'Click'],
                  ['Zoom', 'Scroll'],
                  ['Switch mode', 'V'],
                  ['Brake', 'Space'],
                  ['Reset view', 'R'],
                  ['Save snapshot', 'C'],
                  ['Movement map', 'M'],
                ].map(([what, key]) => (
                  <div key={what}>
                    {what}
                    <kbd>{key}</kbd>
                  </div>
                ))}
              </div>
              <p>On touchscreens, drag to look and use the joystick to move. Tap the floor to walk.</p>
            </>
          )}
          {panel === 'map' && (
            <>
              <div className="big-map">
                <Radar pose={pose} model={model} />
              </div>
              <p>
                The outline shows the estimated area you can explore. The arrow points in the direction you’re
                looking. North is relative to the image.
              </p>
              <button
                className="action"
                onClick={() => {
                  reset();
                  setPanel(null);
                }}
              >
                <RotateCcw />
                Return to start
              </button>
            </>
          )}
        </article>
      </dialog>
    </main>
  );
}
