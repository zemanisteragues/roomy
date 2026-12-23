'use client';
import { useState, useRef, useEffect, type PointerEvent, type ChangeEvent } from 'react';
import {
  Check,
  ChevronLeft,
  DoorOpen,
  Film,
  ImagePlus,
  Layers,
  LoaderCircle,
  MapPin,
  Plus,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import type { Plan } from '../../lib/v001/types';
import type { Front, Home } from '../../lib/v005/site';
import { address } from '../../lib/v005/site';
import type { Area, RoomPin, Layout } from '../../lib/v007/suite';
import type { Journey } from '../../lib/v005/journey';
import { keyframes } from '../../lib/v007/video';

type Pin = Omit<RoomPin, 'plan'> & { plan?: Plan };
type Drawing = { id: string; url: string; areas?: Area[] };

const fits = (p: Pin, a: Area) => p.bounds?.every((v, k) => a.bounds[k] === v);
const locationOf = ({ x, y, bounds }: Area) => ({ x, y, bounds });

type Coord = { x: number; y: number };

const size = (p: Plan) => {
  const [[x, z], , [u, v]] = p.boundary;
  return (u - x).toFixed(1) + ' × ' + (v - z).toFixed(1) + ' m';
};
async function save<T>(url: string, data: File | object, method = 'POST'): Promise<T> {
  const body = new FormData();
  if (data instanceof File) {
    if (data.size > 25 * 1024 * 1024) throw Error('Choose a photo up to 25 MB.');
    body.set('file', data);
  }
  const response = await fetch('/service/v007/' + url, {
    method,
    ...(data instanceof File
      ? { body }
      : { body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }),
  });
  const item = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Error(
      typeof item.detail === 'string'
        ? item.detail
        : 'Check the file, room names and floor. The local service must be running.',
    );
  return item;
}

function Board({
  drawing,
  pins,
  current,
  select,
  place,
  width,
  trace,
  outline,
  areas = [],
  assign,
}: {
  areas?: Area[];
  assign?: (area: Area) => void;
  trace?: boolean;
  outline?: (bounds: RoomPin['bounds']) => void;
  drawing?: string | null;
  pins: Pin[];
  current: number;
  select: (n: number) => void;
  place?: (i: number, p: Coord) => void;
  width?: number | null;
}) {
  const start = useRef<Coord | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const [aspect, ratio] = useState(1.55);
  const drag = useRef<{ i: number; x: number; y: number } | null>(null);
  function point(e: PointerEvent) {
    const r = board.current!.getBoundingClientRect();
    const norm = (v: number) => Math.round(Math.max(0.025, Math.min(0.975, v)) * 10000) / 10000;
    return { x: norm((e.clientX - r.left) / r.width), y: norm((e.clientY - r.top) / r.height) };
  }
  const canAssign = !!assign && !trace && !!place;
  return (
    <div className="board7">
      <div
        ref={board}
        className={'paper7' + (drawing ? ' drawn' : '')}
        style={{ aspectRatio: aspect, width: 'min(100%, calc(var(--boardHeight) * ' + aspect + '))' }}
        onPointerDown={(e) => {
          if (!place || e.target !== e.currentTarget) return;
          if (trace) {
            start.current = point(e);
            e.currentTarget.setPointerCapture(e.pointerId);
          } else place(current, point(e));
        }}
        onPointerMove={(e) => {
          const a = start.current;
          if (!a || !trace) return;
          const b = point(e);
          outline?.([Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)]);
        }}
        onLostPointerCapture={() => {
          start.current = null;
        }}
      >
        {drawing && (
          <img
            src={drawing}
            alt="Floor plan"
            draggable={false}
            onLoad={(e) => ratio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
          />
        )}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden={!canAssign}>
          {areas.map((area, i) => {
            const used = pins.findIndex((p) => fits(p, area));
            const selected = fits(pins[current], area);
            if (!assign && used < 0) return null;
            return (
              <polygon
                key={'area' + i}
                points={area.outline.map(([x, y]) => [x * 100, y * 100].join(',')).join(' ')}
                className={'area7' + (selected ? ' current' : used >= 0 ? ' placed' : '')}
                role={canAssign ? 'button' : undefined}
                tabIndex={canAssign ? 0 : undefined}
                aria-label={'Detected area ' + (i + 1)}
                aria-pressed={!!selected}
                vectorEffect="non-scaling-stroke"
                style={{ pointerEvents: canAssign ? 'all' : 'none' }}
                onClick={() => {
                  if (canAssign) assign(area);
                }}
                onKeyDown={(e) => {
                  if (canAssign && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    assign(area);
                  }
                }}
              />
            );
          })}
          {pins.map(
            ({ bounds: b }, i) =>
              b &&
              !areas.some((a) => fits(pins[i], a)) && (
                <rect
                  key={'box' + i}
                  x={100 * b[0]}
                  y={100 * b[1]}
                  width={100 * (b[2] - b[0])}
                  height={100 * (b[3] - b[1])}
                  fill={i === current ? '#ffc06441' : '#1294781a'}
                  stroke={i === current ? '#cb761c' : '#138974'}
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              ),
          )}
          {pins.map(
            (p, i) =>
              p.parent !== null && (
                <line
                  key={i}
                  x1={100 * p.x}
                  y1={100 * p.y}
                  x2={100 * pins[p.parent].x}
                  y2={100 * pins[p.parent].y}
                  strokeWidth="2.5"
                  strokeDasharray="5 4"
                  stroke="#078b81"
                  vectorEffect="non-scaling-stroke"
                />
              ),
          )}
        </svg>
        {pins.map((p, i) => (
          <button
            type="button"
            key={i}
            className="pindot7"
            style={{ pointerEvents: trace ? 'none' : 'auto', left: 100 * p.x + '%', top: 100 * p.y + '%' }}
            aria-pressed={current === i}
            aria-label={'Pin ' + (i + 1) + ' ' + p.name}
            onPointerDown={(e) => {
              if (place) {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = { i, x: e.clientX, y: e.clientY };
                select(i);
              }
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (d && d.i === i && Math.hypot(d.x - e.clientX, d.y - e.clientY) > 2) place?.(i, point(e));
            }}
            onLostPointerCapture={() => (drag.current = null)}
            onClick={() => select(i)}
          >
            {i + 1}
            <span
              style={{
                left: p.x < 0.15 ? 0 : p.x > 0.85 ? 'auto' : '50%',
                right: p.x > 0.85 ? 0 : 'auto',
                transform: p.x < 0.15 || p.x > 0.85 ? 'none' : 'translateX(-50%)',
              }}
            >
              {p.name || 'Room ' + (i + 1)}
            </span>
          </button>
        ))}
      </div>
      {width && <div className="scale7">Plan width · {width} m</div>}
    </div>
  );
}

function Pick({
  label,
  accept,
  upload,
  disabled,
}: {
  label: string;
  accept: string;
  upload: (file: File) => void;
  disabled?: boolean;
}) {
  return (
    <label className="file7">
      <input
        aria-label={label}
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = '';
        }}
      />
      {accept.includes('video') ? <Film size={16} /> : <ImagePlus size={16} />} {label}
    </label>
  );
}

export function Studio({
  front,
  back,
  done,
  close,
  editing,
}: {
  editing?: Home;
  front: Front;
  back: () => void;
  done: (h: Home) => void;
  close: () => void;
}) {
  const [pins, setPins] = useState<Pin[]>(
    editing?.layout?.rooms ?? [{ x: 0.5, y: 0.5, name: 'Living room', parent: null, north: 0 }],
  );
  const [current, select] = useState(0),
    [title, name] = useState(editing?.title ?? ''),
    [floor, setFloor] = useState(String(editing?.floor ?? 2)),
    [house, type] = useState(editing?.kind === 'house');
  const [trace, tracing] = useState(false);
  const source = editing?.layout?.drawing;
  const [width, setWidth] = useState(String(editing?.layout?.width ?? '')),
    [drawing, setDrawing] = useState<Drawing | undefined>(
      source ? { url: source, id: source.split('/').pop()!, areas: editing?.layout?.areas } : undefined,
    ),
    [busy, setBusy] = useState(''),
    [error, setError] = useState('');
  const [frames, setFrames] = useState<Awaited<ReturnType<typeof keyframes>>>([]);
  const [suggest, showAreas] = useState(true);
  const areas = drawing?.areas ?? [];
  const shown = suggest && !trace ? areas : [];
  const placed = useRef(!!editing);

  const pin = pins[current];
  const update = (i: number, p: Partial<Pin>) => {
    if ('x' in p || 'y' in p || 'bounds' in p || p.plan) placed.current = true;
    setPins((prev) => prev.map((v, k) => (k === i ? { ...v, ...p } : v)));
  };
  const run = async (text: string, job: () => Promise<void>) => {
    if (busy) return;
    setBusy(text);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete the import.');
    } finally {
      setBusy('');
    }
  };
  const draw = (file: File) =>
    run('Finding rooms…', async () => {
      const next = await save<Drawing>('drawings', file);
      setDrawing(next);
      tracing(false);
      showAreas(true);
      // Suggestions must never overwrite a user's placement or attach an
      // existing capture to a different room on plan replacement.
      if (!placed.current && pins.length === 1) {
        const first = next.areas?.[0];
        setPins([{ ...pins[0], ...(first ? locationOf(first) : { x: 0.5, y: 0.5, bounds: null }) }]);
      }
    });
  const photo = (file: File) =>
    run('Reconstructing ' + pin.name + '…', async () => {
      const plan = await save<Plan>('captures', file);
      update(current, { plan });
      setFrames([]);
    });
  const video = (file: File) => run('Finding sharp views…', async () => setFrames(await keyframes(file)));
  const submit = () =>
    run('Saving home…', async () => {
      if (!title.trim()) throw Error('Give your home a name.');
      if (pins.some((p) => !p.name.trim() || !p.plan))
        throw Error('Give every room a name and a stitched 360° photo.');
      if (width && !(+width >= 1 && +width <= 300)) throw Error('Use a plan width of 1 to 300 metres.');
      done(
        await save<Home>(
          editing ? 'homes/' + editing.id : 'homes',
          {
            title,
            buildingId: front.building.id,
            kind: house ? 'house' : 'apartment',
            floor: house ? 1 : Number(floor),
            drawing: drawing?.id,
            width: width ? Number(width) : null,
            rooms: pins.map(({ plan, ...p }) => ({ ...p, capture: plan!.id })),
          },
          editing ? 'PUT' : 'POST',
        ),
      );
    });
  const choose = (i: number) => {
    if (!busy) {
      select(i);
      tracing(false);
      // A drag on the current pin should keep the video candidates open.
      if (i !== current) setFrames([]);
      setError('');
    }
  };
  const add = () => {
    const i = pins.length;
    placed.current = true;
    const next = shown.find((a) => !pins.some((p) => fits(p, a)));
    setPins([
      ...pins,
      {
        x: 0.25 + 0.25 * (i % 3),
        y: 0.25 + 0.2 * Math.floor(i / 3),
        ...(next ? locationOf(next) : {}),
        name: 'Room ' + (i + 1),
        parent: current,
        north: 0,
      },
    ]);
    choose(i);
  };
  const remove = () => {
    setFrames([]);
    setPins(
      pins
        .filter((_, i) => i !== current)
        .map((p, i) => ({
          ...p,
          parent: i === 0 ? null : p.parent === current ? 0 : p.parent! > current ? p.parent! - 1 : p.parent,
        })),
    );
    choose(0);
  };
  return (
    <section className="studio7">
      <div className="studioTop7">
        <button type="button" onClick={back} disabled={!!busy}>
          <ChevronLeft size={17} /> Building
        </button>
        <b>{address(front)}</b>
        <button type="button" aria-label="Close map" onClick={close}>
          <X size={19} />
        </button>
      </div>
      <div className="studioView7">
        <div className="planHeading7">
          <h2>Floor plan</h2>
          <Pick
            label={drawing ? 'Replace plan' : 'Upload floor plan'}
            accept="image/png,image/jpeg,image/webp"
            upload={draw}
            disabled={!!busy}
          />
        </div>
        <Board
          pins={pins}
          drawing={drawing?.url}
          current={current}
          select={choose}
          areas={shown}
          assign={(area) => update(current, locationOf(area))}
          place={
            busy
              ? undefined
              : (i, point) => {
                  const b = pins[i].bounds;
                  const outside = b && (point.x < b[0] || point.y < b[1] || point.x > b[2] || point.y > b[3]);
                  if (outside && areas.some((a) => fits(pins[i], a))) update(i, { ...point, bounds: null });
                  else update(i, point);
                }
          }
          width={+width || undefined}
          trace={trace}
          outline={(bounds) =>
            bounds &&
            update(current, { bounds, x: (bounds[0] + bounds[2]) / 2, y: (bounds[1] + bounds[3]) / 2 })
          }
        />
        <div className="outline7">
          {areas.length > 0 && !trace && (
            <button
              type="button"
              className="areasToggle7"
              disabled={!!busy}
              aria-pressed={suggest}
              onClick={() => showAreas(!suggest)}
            >
              <Layers size={14} />
              {areas.length} {areas.length === 1 ? 'area' : 'areas'}
            </button>
          )}
          <button aria-pressed={trace} disabled={!!busy} onClick={() => tracing(!trace)}>
            {trace ? 'Finish outline' : 'Trace room'}
          </button>
          {pin.bounds && (
            <button
              disabled={!!busy}
              onClick={() => {
                update(current, { bounds: null });
                tracing(false);
              }}
            >
              Clear outline
            </button>
          )}
        </div>
        <div className="planNote7">
          {trace
            ? 'Drag a rectangle across the room. Set plan width to scale the 3D room.'
            : shown.length
              ? 'Tap an outline to place this room. Drag the pin to the camera position.'
              : drawing && !areas.length
                ? 'No clear rooms found. Trace an outline or drag the pin into place.'
                : drawing
                  ? 'Drag the pins to the camera positions on your plan.'
                  : 'Upload a plan image or use the grid. Tap anywhere to move the selected room.'}
        </div>
      </div>
      <div className="editor7">
        <fieldset disabled={!!busy}>
          <div className="overline">Property details</div>
          <label>
            Home name
            <input
              placeholder="e.g. The Garden Flat"
              maxLength={64}
              value={title}
              onChange={(e) => name(e.target.value)}
            />
          </label>
          <div className="split7">
            <label>
              Type
              <select value={house ? 'house' : 'apt'} onChange={(e) => type(e.target.value === 'house')}>
                <option value="apt">Apartment</option>
                <option value="house">House</option>
              </select>
            </label>
            {!house && (
              <label>
                Floor
                <input
                  type="number"
                  min="1"
                  max="40"
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                />
              </label>
            )}
            <label>
              Plan width (m)
              <input
                type="number"
                placeholder="Optional"
                min="1"
                max="300"
                value={width}
                onChange={(e) => setWidth(e.target.value)}
              />
            </label>
          </div>
          <div className="roomTitle7">
            <h3>Rooms · {pins.length}</h3>
            <button type="button" className="add7" disabled={pins.length >= 12} onClick={add}>
              <Plus size={15} /> Add room
            </button>
          </div>
          <div className="rooms7">
            {pins.map((p, i) => (
              <button key={i} type="button" aria-pressed={current === i} onClick={() => choose(i)}>
                {i + 1} · {p.name}
                {p.plan && <Check size={14} />}
              </button>
            ))}
          </div>
          <div className="split7">
            <label>
              Room name
              <input
                maxLength={36}
                value={pin.name}
                onChange={(e) => update(current, { name: e.target.value })}
              />
            </label>
            {current > 0 && (
              <label>
                Connect to
                <select
                  value={pin.parent!}
                  onChange={(e) => update(current, { parent: Number(e.target.value) })}
                >
                  {pins.slice(0, current).map((p, i) => (
                    <option key={i} value={i}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {pins.length > 1 && (
              <button type="button" aria-label="Remove room" onClick={remove}>
                <Trash2 size={16} />
              </button>
            )}
          </div>
          {pin.plan && (
            <div className="photo7">
              <img src={pin.plan.photo} alt={pin.name} />
              <span>
                {pin.plan.objects.length} objects · ~{size(pin.plan)}
              </span>
            </div>
          )}
          <div className="split7">
            <Pick
              label={pin.plan ? 'Replace photo' : '360° photo'}
              accept="image/jpeg,image/webp,image/png"
              upload={photo}
            />
            <Pick label="360° video" accept="video/mp4,video/webm,video/quicktime" upload={video} />
          </div>
          {frames.length > 0 && (
            <>
              <p>Choose a frame for this room. Sharpest first.</p>
              <div className="frames7">
                {frames.map(({ url, time }, i) => (
                  <button
                    key={i}
                    data-time={time}
                    aria-label={'Use frame ' + (i + 1)}
                    onClick={async () =>
                      photo(new File([await (await fetch(url)).blob()], 'frame.jpg', { type: 'image/jpeg' }))
                    }
                  >
                    <img alt="" src={url} />
                    <span>{time.toFixed(2)} s</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <p>
            Stitched 2:1 Insta360 · JPEG, PNG or WebP up to 25 MB. Video stays in your browser. Only the
            chosen frame is reconstructed.
          </p>
          <button
            className="add7"
            type="button"
            onClick={() => update(current, { north: (pin.north + 90) % 360 })}
          >
            <RotateCw size={15} /> Room orientation · {pin.north}°
          </button>
        </fieldset>
        <footer>
          {error && <p role="alert">{error}</p>}
          <button type="button" className="mint save7" disabled={!!busy} onClick={submit}>
            {busy ? (
              <>
                <LoaderCircle className="spin" size={17} />
                {busy}
              </>
            ) : (
              <>
                <MapPin size={16} />
                {editing ? 'Update home' : 'Save home to map'}
              </>
            )}
          </button>
        </footer>
      </div>
    </section>
  );
}

export function FloorView({ j, go, close }: { j: Journey; go: (i: number) => void; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  const h = j.home,
    layout: Layout = h.layout ?? {
      drawing: null,
      rooms: [{ plan: h.plan, x: 0.5, y: 0.5, name: h.title, north: 0, parent: null }],
    };
  return (
    <dialog ref={ref} aria-label="Floor plan" className="floor7" onCancel={close}>
      <div className="studioTop7">
        <span>
          <Layers size={18} /> Floor {h.floor} · {h.title}
        </span>
        <button aria-label="Close floor plan" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="floorLayout7">
        <Board
          pins={layout.rooms}
          areas={layout.areas}
          current={j.roomIndex}
          select={go}
          drawing={layout.drawing}
          width={layout.width}
        />
        <div className="floorList7">
          <div className="overline">
            {h.demo ? 'Illustrative plan' : 'Your home'} · {layout.rooms.length}{' '}
            {layout.rooms.length === 1 ? 'room' : 'rooms'}
          </div>
          <h2>Floor plan</h2>
          {layout.rooms.map(({ name, plan }, i) => (
            <button key={i} aria-current={j.roomIndex === i} onClick={() => go(i)}>
              <img src={plan.photo} alt="" />
              <span>
                <b>
                  {i + 1} · {name}
                </b>
                <small>
                  {j.roomIndex === i ? 'You are here' : plan.panorama ? '360° + 3D' : '3D room'} · ~
                  {size(plan)}
                </small>
              </span>
              <DoorOpen size={18} />
            </button>
          ))}
          <p>
            Select a room to enter. In 3D, tap a door, walk through it or face it and press E. Dimensions are
            estimates.
          </p>
        </div>
      </div>
    </dialog>
  );
}
