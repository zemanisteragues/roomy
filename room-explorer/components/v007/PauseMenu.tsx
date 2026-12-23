'use client';

import { useEffect, useRef } from 'react';
import { Keyboard, Layers3, Map, MousePointer2, Play, Volume2, VolumeX } from 'lucide-react';
import { levels, type Quality } from '../../lib/v007/preferences';
import type { LookSettings } from './useMouseLook';

type Props = {
  location: string;
  canLock: boolean;
  quality: Quality;
  chooseQuality: (quality: Quality) => void;
  settings: LookSettings;
  changeLook: (settings: LookSettings) => void;
  sound: boolean;
  toggleSound: () => void;
  resume: () => void;
  cursor: () => void;
  controls: () => void;
  plan?: () => void;
  map?: () => void;
};

export function PauseMenu({
  location,
  canLock,
  quality,
  chooseQuality,
  settings,
  changeLook,
  sound,
  toggleSound,
  resume,
  cursor,
  controls,
  plan,
  map,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={dialog} className="pause7" aria-label="Pause menu" onCancel={(e) => e.preventDefault()}>
      <section>
        <div className="pausePlace7">
          <Layers3 size={17} /> {location}
        </div>
        <h2>Paused</h2>
        <div className="pauseActions7">
          <button className="mint" onClick={resume}>
            <Play fill="currentColor" />
            Resume
          </button>
          {canLock && (
            <button onClick={cursor}>
              <MousePointer2 />
              Use cursor
            </button>
          )}
        </div>
        {canLock && (
          <>
            <div className="pauseRow7">
              <label htmlFor="lookSpeed7">Mouse sensitivity</label>
              <output htmlFor="lookSpeed7">{Math.round(settings.sensitivity * 100)}%</output>
            </div>
            <input
              id="lookSpeed7"
              type="range"
              min="0.25"
              max="2"
              step="0.05"
              value={settings.sensitivity}
              onChange={(e) => changeLook({ ...settings, sensitivity: e.currentTarget.valueAsNumber })}
            />
            <label className="pauseRow7">
              Invert vertical look
              <input
                type="checkbox"
                checked={settings.invert}
                onChange={(e) => changeLook({ ...settings, invert: e.currentTarget.checked })}
              />
            </label>
          </>
        )}
        <div className="pauseRow7">
          Sound
          <button className="pauseSound7" aria-label="Game sound" aria-pressed={sound} onClick={toggleSound}>
            {sound ? <Volume2 /> : <VolumeX />} {sound ? 'On' : 'Off'}
          </button>
        </div>
        <div className="pauseRow7">Graphics quality</div>
        <div className="pauseQuality7" role="group" aria-label="Graphics quality">
          {levels.map((level) => (
            <button key={level} aria-pressed={level === quality} onClick={() => chooseQuality(level)}>
              {level}
            </button>
          ))}
        </div>
        <footer>
          <button onClick={controls}>
            <Keyboard /> Controls
          </button>
          {plan && (
            <button onClick={plan}>
              <Layers3 /> Floor plan
            </button>
          )}
          {map && (
            <button onClick={map}>
              <Map /> Map and homes
            </button>
          )}
        </footer>
      </section>
    </dialog>
  );
}
