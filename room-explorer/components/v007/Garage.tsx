'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Camera, Check, CarFront, X } from 'lucide-react';
import {
  changeGarage,
  defaultGarage,
  garage,
  paints,
  subscribeGarage,
  vehicles,
  views,
  driveCameraKey,
  type Paint,
  type Vehicle,
} from '../../lib/v007/vehicle';
import './garage.css';

export { driveCameraKey };
export function GarageButton({ open }: { open: () => void }) {
  return (
    <button className="frost round garageBtn7" onClick={open} aria-label="Garage" title="Garage (B)">
      <CarFront />
    </button>
  );
}
export function DriveCamera() {
  const { view, vehicle } = useSyncExternalStore(subscribeGarage, garage, defaultGarage);
  return (
    <button
      className="frost camera5"
      data-camera={view}
      data-car={vehicle}
      onClick={() => driveCameraKey('KeyC')}
      title="Driving camera (C)"
      aria-label={'Change driving camera · ' + view}
    >
      <Camera />
      <span>{view}</span>
      <kbd>C</kbd>
    </button>
  );
}

// Side elevations follow the different roof profiles in body.ts.
function Preview({ id, color }: { id: Vehicle; color: string }) {
  const tall = id === 'suv',
    sedan = id === 'sedan';
  const roof = tall
    ? 'Q79 18 96 18 H175 Q188 18 197 50'
    : sedan
      ? 'Q87 23 101 23 H146 Q157 23 184 51'
      : 'Q89 29 104 29 H129 Q143 29 187 51';
  const belt = tall ? 46 : 52;
  return (
    <svg viewBox="0 0 224 100" aria-hidden="true">
      <ellipse cx="113" cy="86" rx="109" ry="6" fill="#080c10" opacity=".48" />
      <path
        d={'M7 76 Q2 57 22 54 L58 48 ' + roof + ' L211 54 Q221 59 216 76 Z'}
        fill={color}
        stroke="#ffffff55"
        strokeWidth="1.5"
      />
      <path
        d={'M62 50 ' + roof + ' Z'}
        transform="translate(13 5) scale(.89 .91)"
        fill="#121e29"
        stroke="#ffffff77"
      />
      <path
        d={`M118 ${tall ? 21 : sedan ? 26 : 32} v25 M17 ${belt + 10} L214 ${belt + 7}`}
        stroke="#d8ecf4"
        opacity=".45"
        strokeWidth="2"
      />
      <path d="M9 67 L68 66 L155 68 L217 63 L216 77 H8" fill="#050a16" opacity=".36" />
      <path d="M10 58 L32 57 L25 61 H9" fill="#fff6d8" />
      <path d="M194 56 H215 L216 61 H200" fill="#f43429" />
      {[47, 173].map((x) => (
        <g key={x}>
          <circle cx={x} cy="74" r="17" fill="#101419" />
          <circle cx={x} cy="74" r="11" fill="#75818b" stroke="#c6cbcd" />
          <circle
            cx={x}
            cy="74"
            r="7"
            fill="none"
            stroke="#252c37"
            strokeWidth="6"
            strokeDasharray="5 2.33"
          />
        </g>
      ))}
    </svg>
  );
}

export function Garage({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [selection, set] = useState(garage);
  const { vehicle, view, paint, mirrors } = selection;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="garage7 frost"
      aria-label="Garage"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="garageHead7">
          <h2>Garage</h2>
          <button aria-label="Close garage" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="cars7">
          {(Object.keys(vehicles) as Vehicle[]).map((id) => {
            const car = vehicles[id];
            return (
              <button
                key={id}
                aria-pressed={vehicle === id}
                onClick={() => set({ ...selection, vehicle: id })}
              >
                <Preview id={id} color={vehicle === id ? paints[paint] : '#7d8a94'} />
                <strong>{car.name}</strong>
                <small>{car.body}</small>
              </button>
            );
          })}
        </div>
        <div className="paint7">
          <span>
            Finish <b>{paint}</b>
          </span>
          <div>
            {(Object.keys(paints) as Paint[]).map((p) => (
              <button
                key={p}
                aria-label={p}
                aria-pressed={paint === p}
                title={p}
                style={{ backgroundColor: paints[p] }}
                onClick={() => set({ ...selection, paint: p })}
              >
                {paint === p && <Check size={15} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
        <label className="garageOption7">
          Driving camera
          <select value={view} onChange={(e) => set({ ...selection, view: views[e.target.selectedIndex] })}>
            {views.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="garageOption7">
          Live cockpit mirrors
          <input
            type="checkbox"
            checked={mirrors}
            onChange={(e) => set({ ...selection, mirrors: e.target.checked })}
          />
        </label>
        <button
          className="mint garageSave7"
          onClick={() => {
            changeGarage(selection);
            close();
          }}
        >
          Apply changes
        </button>
      </section>
    </dialog>
  );
}
