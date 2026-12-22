'use client';
import { useEffect, useRef } from 'react';
import {
  Sun,
  Sunrise,
  Sunset,
  Cloud,
  CloudRain,
  CloudFog,
  CloudSnow,
  Moon,
  X,
  RotateCcw,
  Play,
  Pause,
} from 'lucide-react';
import { defaults, setSky, skySettings, weathers, type Conditions } from '../../lib/v006/atmosphere';

const weatherIcons = { clear: Sun, cloudy: Cloud, rain: CloudRain, fog: CloudFog, snow: CloudSnow };
const names = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', fog: 'Fog', snow: 'Snow' };
const presets = [
  { name: 'Dawn', hour: 6, Icon: Sunrise },
  { name: 'Day', hour: 15, Icon: Sun },
  { name: 'Dusk', hour: 18.25, Icon: Sunset },
  { name: 'Night', hour: 22, Icon: Moon },
];
function time(hour: number) {
  const m = Math.floor(hour * 60);
  return (
    (Math.floor(m / 60) % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (hour >= 12 ? ' PM' : ' AM')
  );
}

export function ConditionsButton({ open, active }: { open: () => void; active: boolean }) {
  const { hour, weather } = skySettings;
  const Icon = weather === 'clear' && (hour >= 19 || hour < 6) ? Moon : weatherIcons[weather];
  return (
    <button
      type="button"
      className="frost weather6"
      aria-haspopup="dialog"
      aria-expanded={active}
      aria-label="Time and weather"
      title={names[weather] + ' · Time and weather (T)'}
      onClick={open}
    >
      <Icon />
      <span>{time(hour)}</span>
    </button>
  );
}

export function ConditionsPanel({ close, refresh }: { close: () => void; refresh: () => void }) {
  const popover = useRef<HTMLDialogElement>(null);
  const { hour, cycle, weather } = skySettings;
  function change(patch: Partial<Conditions>) {
    setSky(patch);
    refresh();
  }
  useEffect(() => {
    const d = popover.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={popover}
      className="conditions6 frost"
      aria-label="Time and weather"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <div className="conditionsHead6">
          <div>
            <small>Boston</small>
            <h2>Time and weather</h2>
          </div>
          <button aria-label="Close time and weather" onClick={close}>
            <X />
          </button>
        </div>
        <div className="time6">
          <output htmlFor="hour6">{time(hour)}</output>
          <button
            onClick={() => change({ cycle: !cycle })}
            aria-pressed={cycle}
            title="One day in 12 minutes of play"
          >
            {cycle ? <Pause /> : <Play />}Day cycle
          </button>
        </div>
        <input
          id="hour6"
          type="range"
          min={0}
          max={1439}
          step={1}
          aria-label="Time of day"
          aria-valuetext={time(hour)}
          value={Math.floor(hour * 60)}
          onChange={(e) => change({ hour: +e.currentTarget.value / 60, cycle: false })}
        />
        <div className="choices6" role="group" aria-label="Time presets">
          {presets.map(({ Icon, name, hour: h }) => (
            <button key={name} onClick={() => change({ hour: h, cycle: false })} aria-pressed={hour === h}>
              <Icon />
              {name}
            </button>
          ))}
        </div>
        <h3>Weather</h3>
        <div className="choices6" role="group" aria-label="Weather">
          {weathers.map((type) => {
            const Icon = weatherIcons[type];
            return (
              <button key={type} onClick={() => change({ weather: type })} aria-pressed={weather === type}>
                <Icon />
                {names[type]}
              </button>
            );
          })}
        </div>
        <div className="conditionsFoot6">
          <button onClick={() => change(defaults)}>
            <RotateCcw />
            Reset
          </button>
          <button className="mint" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
