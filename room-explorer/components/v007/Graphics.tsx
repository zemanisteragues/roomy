'use client';

import { Check, MonitorCog, X } from 'lucide-react';
import { save, type Runtime } from '../../lib/v008/runtime';
import { useEffect, useRef, useState } from 'react';
import { levels, type Quality } from '../../lib/v007/preferences';

const descriptions = {
  Low: 'Lighter shadows and less distant detail reduce the load on your device.',
  Medium: 'Balanced street detail. Resolution adjusts automatically as you move.',
  High: 'Live reflections, detailed streets and sharper shadows. Uses more GPU power.',
};

export function GraphicsButton({ open, active }: { open: () => void; active: boolean }) {
  return (
    <button
      type="button"
      className="frost graphicsButton7"
      aria-label="Graphics"
      title="Graphics (Q)"
      aria-haspopup="dialog"
      aria-expanded={active}
      onClick={open}
    >
      <MonitorCog />
      <span>Graphics</span>
    </button>
  );
}

type Props = { engine?: Runtime; quality: Quality; choose: (quality: Quality) => void; close: () => void };

export function Graphics({ quality, choose, close, engine }: Props) {
  const [, update] = useState(0);
  const configure = (changes: Partial<Pick<Runtime, 'target' | 'hud'>>) => {
    if (!engine) return;
    Object.assign(engine, changes);
    save(engine);
    update((v) => v + 1);
  };
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="graphics7"
      aria-label="Graphics quality"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section>
        <div className="graphicsHead7">
          <h2>Graphics quality</h2>
          <button aria-label="Close graphics" onClick={close}>
            <X />
          </button>
        </div>
        <div className="presets7" role="group" aria-label="Quality preset">
          {levels.map((level, i) => (
            <button key={level} type="button" aria-pressed={level === quality} onClick={() => choose(level)}>
              <svg aria-hidden="true" width="24" height="18" viewBox="0 0 24 18" fill="currentColor">
                {[0, 1, 2].map((bar) => (
                  <rect
                    key={bar}
                    x={2 + bar * 7}
                    y={11 - bar * 5}
                    width="5"
                    height={6 + bar * 5}
                    opacity={i >= bar ? 1 : 0.22}
                    rx="1.4"
                  />
                ))}
              </svg>
              {level}
            </button>
          ))}
        </div>
        <p aria-live="polite">{descriptions[quality]}</p>
        {engine && (
          <div className="tuning8">
            <div>
              <strong>Target FPS</strong>
              <div role="group" aria-label="Target frame rate">
                {([60, 120] as const).map((rate) => (
                  <button
                    type="button"
                    aria-pressed={engine.target === rate}
                    key={rate}
                    onClick={() => configure({ target: rate })}
                  >
                    {rate} FPS
                  </button>
                ))}
              </div>
            </div>
            {engine.target > engine.refresh && (
              <small>Display currently delivering about {engine.refresh} Hz</small>
            )}
            <label>
              Show FPS and resolution
              <input
                type="checkbox"
                checked={engine.hud}
                onChange={(e) => configure({ hud: e.currentTarget.checked })}
              />
            </label>
            <small>
              Terrain decoding<b>{engine.terrain === 'wasm-simd' ? 'WebAssembly SIMD' : 'JavaScript'}</b>
            </small>
            {engine.lighting !== 'none' && (
              <small>
                Panorama lighting
                <b>
                  {engine.lighting === 'webgpu'
                    ? 'WebGPU'
                    : engine.lighting === 'cpu'
                      ? 'CPU'
                      : 'Calculating…'}
                </b>
              </small>
            )}
          </div>
        )}
        <div className="graphicsFoot7">
          <span>
            <Check /> Changes apply immediately
          </span>
          <button className="mint" onClick={close}>
            Done
          </button>
        </div>
      </section>
    </dialog>
  );
}
