import { useState, type CSSProperties } from 'react';
import { Crosshair, Eye, EyeOff, Scan } from 'lucide-react';
import type { Plan, RoomObject } from '../../lib/v001/types';
import Floorplan from './Floorplan';
import type { Pose } from '../../lib/navigation';

export function label(o: RoomObject) {
  if (o.style === 'arrangement') return o.support ? 'Table flowers' : 'Floor vase';
  if (o.style === 'pendant') return 'Pendant light';
  if (o.style === 'tabletop') return 'Table lamp';
  if (o.style === 'mounted') return 'Wall TV';
  if (o.style === 'console') return 'Console';
  if (o.style === 'softbox') return 'Studio light';
  if (o.style === 'island') return 'Kitchen island';
  if (o.style === 'side') return 'Side table';
  if (o.label === 'art') return 'Wall art';
  if (o.style === 'wardrobe') return 'Wardrobe';
  if (o.style === 'workstation') return 'Desk with laptop';
  if (o.style === 'stool') return 'Stool';
  if (o.style === 'arc') return 'Curved sofa';
  if (o.style === 'lounge') return 'Armchair';
  if (o.label === 'tv') return 'Television';
  if (o.label === 'table' && o.height < 0.55) return 'Coffee table';
  return o.label[0].toUpperCase() + o.label.slice(1);
}

export default function Inspector({
  plan,
  hidden,
  toggle,
  focus,
  pose,
}: {
  plan: Plan;
  hidden: string[];
  toggle: (id: string) => void;
  focus: (item: RoomObject) => void;
  pose: Pose;
}) {
  const [id, select] = useState(plan.objects[0]?.id);
  const [trace, setTrace] = useState(true);
  const item = plan.objects.find((o) => o.id === id);
  return (
    <div className="inspection">
      <div>
        <div className="evidence" style={{ '--aspect': plan.size[0] / plan.size[1] } as CSSProperties}>
          <img src={plan.photo} alt={plan.title + (plan.modeled ? ' floor plan' : ' source photo')} />
          {trace && (
            <svg viewBox="0 0 1 1" preserveAspectRatio="none">
              {plan.windows.map((o, i) => (
                <g key={i}>
                  {o.evidence.map((p, j) => (
                    <polygon
                      key={j}
                      points={p.join(' ')}
                      fill="#79e0f520"
                      stroke="#87e3ff"
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </g>
              ))}
              {plan.objects.map((o) => (
                <g
                  key={o.id}
                  className="mask"
                  onClick={() => select(o.id)}
                  opacity={hidden.includes(o.id) ? 0.28 : 1}
                >
                  <title>{label(o)}</title>
                  {o.evidence.map((p, i) => (
                    <polygon
                      key={i}
                      points={p.join(' ')}
                      fill={o.id === id ? '#ceff6266' : '#ffffff22'}
                      stroke={o.id === id ? '#ceff62' : 'white'}
                      strokeWidth={o.id === id ? 2 : 1}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </g>
              ))}
            </svg>
          )}
          <button className="glass" aria-pressed={trace} onClick={() => setTrace(!trace)}>
            <Scan /> {plan.modeled ? 'Outlines' : 'Masks'}
          </button>
        </div>
        <div className="legend">
          <span>{plan.modeled ? 'Floor plan' : plan.panorama ? '360° panorama' : 'Partial photo'}</span>
          <span>
            <i /> {plan.corridor ? 'Opening' : 'Windows'} · {plan.windows.length}
          </span>
        </div>
        {item && (
          <div className="match">
            <div className="locator-match">
              <Floorplan plan={plan} pose={pose} route={[]} selected={id} />
            </div>
            <div>
              <strong>{label(item)}</strong>
              <p>
                {item.source === 'modeled' ? (
                  'Modeled furniture'
                ) : (
                  <>
                    {item.source === 'grounded'
                      ? 'Grounding DINO'
                      : item.source === 'semantic'
                        ? 'SegFormer'
                        : 'YOLO11'}{' '}
                    · {Math.round(item.score * 100)}% model score
                  </>
                )}
              </p>
              <p>
                {item.source !== 'modeled' && 'Est. '}
                {item.width.toFixed(2)} × {item.depth.toFixed(2)} × {item.height.toFixed(2)} m
                {item.arc ? ' along the curve' : ''}
              </p>
              <p>
                {item.support
                  ? 'On ' + label(plan.objects.find((o) => o.id === item.support)!).toLowerCase()
                  : item.style === 'pendant'
                    ? 'Ceiling fixture'
                    : item.solid
                      ? 'Floor object'
                      : 'Wall fixture'}
              </p>
              <button disabled={hidden.includes(item.id)} onClick={() => focus(item)}>
                <Crosshair /> Locate in room
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="findings">
        <div className="eyebrow">
          <span className="dot" />
          {plan.objects.length - hidden.length} OF {plan.objects.length} VISIBLE
        </div>
        <p className="subtle">
          {plan.modeled
            ? 'Select an object to locate it in the room. Hide furniture to explore the open floor.'
            : item
              ? 'Hide a mistaken detection to remove it from the room and open up its floor space.'
              : 'No supported furniture detected. The floor is open for exploration.'}
        </p>
        <div className="results">
          {plan.objects.map((o, i) => (
            <div
              key={o.id}
              className="finding"
              data-hidden={hidden.includes(o.id)}
              data-current={o.id === id}
            >
              <button onClick={() => select(o.id)} aria-pressed={o.id === id}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                <i style={{ background: o.color }} />
                {label(o)}
                {o.source !== 'modeled' && <small>{Math.round(o.score * 100)}%</small>}
              </button>
              <button
                aria-label={(hidden.includes(o.id) ? 'Restore ' : 'Hide ') + label(o)}
                onClick={() => {
                  select(o.id);
                  toggle(o.id);
                }}
              >
                {hidden.includes(o.id) ? <EyeOff /> : <Eye />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
