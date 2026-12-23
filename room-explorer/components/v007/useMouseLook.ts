'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Journey } from '../../lib/v005/journey';

const onFoot = (j: Journey) => j.mode === 'walk' || j.mode === 'visit' || j.mode === 'room';

export type LookSettings = { sensitivity: number; invert: boolean };
const defaults = { sensitivity: 1, invert: false };
const key = 'roam.look7';

export function parseLook(text: string | null): LookSettings {
  try {
    const { sensitivity, invert } = JSON.parse(text ?? '{}');
    return {
      sensitivity:
        typeof sensitivity === 'number' && sensitivity >= 0.25 && sensitivity <= 2 ? sensitivity : 1,
      invert: invert === true,
    };
  } catch {
    return defaults;
  }
}

// Only listen over the scene. Moving to a HUD control, releasing a drag or
// returning from a menu establishes a new origin for the next mouse stroke.
export function trackMouse(
  view: HTMLDivElement,
  j: Journey,
  paused: RefObject<boolean>,
  options: LookSettings = defaults,
) {
  const doc = view.ownerDocument;
  let x = 0,
    y = 0;
  let origin: Journey['mode'] | undefined;
  const reset = () => {
    origin = undefined;
  };
  const allowed = (e: MouseEvent) =>
    !paused.current &&
    !doc.hidden &&
    !e.altKey &&
    !e.metaKey &&
    !e.ctrlKey &&
    onFoot(j) &&
    !j.path.length &&
    !j.doorTarget &&
    !(j.mode === 'room' && j.nav?.route.length);
  const turn = (dx: number, dy: number) => {
    const scale = (1.79 * options.sensitivity) / Math.max(360, Math.min(850, view.clientHeight));
    j.input.turn += dx * scale;
    j.input.tilt -= dy * scale * (options.invert ? -1 : 1);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons || doc.pointerLockElement || !allowed(e)) return reset();
    if (origin === j.mode) turn(e.clientX - x, e.clientY - y);
    origin = j.mode;
    x = e.clientX;
    y = e.clientY;
  };
  // Locked cursors have fixed client coordinates. Only consume the relative
  // mouse event here, so browsers emitting both event types rotate once.
  const relative = (e: MouseEvent) => {
    if (doc.pointerLockElement === view && allowed(e)) turn(e.movementX, e.movementY);
  };
  const controller = new AbortController();
  const { signal } = controller;
  view.addEventListener('pointermove', move, { signal });
  view.addEventListener('pointerleave', reset, { signal });
  view.addEventListener('pointerdown', reset, { signal });
  doc.addEventListener('pointerlockchange', reset, { signal });
  doc.addEventListener('visibilitychange', reset, { signal });
  doc.addEventListener('mousemove', relative, { signal });
  doc.defaultView?.addEventListener('blur', reset, { signal });
  return () => controller.abort();
}

export function useMouseLook(
  j: Journey,
  enabled: boolean,
  panelOpen: boolean,
  paused: RefObject<boolean>,
  notify: (message: string) => void,
  pause: () => void,
) {
  const viewport = useRef<HTMLDivElement>(null);
  const [locked, setLocked] = useState(false);
  const [supported, setSupported] = useState(false);
  const [settings, setSettings] = useState(defaults);
  const active = enabled && onFoot(j);
  const canLock = active && supported;
  const captured = useRef(false);
  const pending = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    try {
      setSettings(parseLook(localStorage.getItem(key)));
    } catch {
      // Private browsing can deny access to storage.
    }
  }, [enabled]);

  function changeLook(next: LookSettings) {
    setSettings(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      notify('Camera settings changed for this session.');
    }
  }

  // Releasing for a settings panel, mode change, or L is deliberate. A
  // native unlock (including Esc consumed by the browser) opens the menu.
  const release = useCallback(() => {
    captured.current = false;
    pending.current = false;
    setLocked(false);
    if (viewport.current && document.pointerLockElement === viewport.current) document.exitPointerLock();
  }, []);

  const toggleLock = useCallback(async () => {
    const view = viewport.current;
    if (!view || !canLock || paused.current || !onFoot(j)) return;
    if (document.pointerLockElement === view) return release();
    if (pending.current) return;
    pending.current = true;
    try {
      // Run within the click/keyboard handler. Requesting lock on mount
      // or after a delayed state update loses browser user activation.
      await view.requestPointerLock();
      if (document.pointerLockElement === view && (paused.current || !onFoot(j) || !view.isConnected)) {
        document.exitPointerLock();
      }
    } catch {
      if (pending.current) {
        pending.current = false;
        notify('Mouse capture unavailable. Drag to look or Alt-click to interact.');
      }
    }
  }, [canLock, j, notify, paused, release]);

  useEffect(() => {
    const view = viewport.current;
    if (!view || !active) return;
    const media = window.matchMedia('(any-pointer: fine)');
    const check = () => setSupported(media.matches && typeof view.requestPointerLock === 'function');
    check();
    media.addEventListener('change', check);
    return () => media.removeEventListener('change', check);
  }, [active]);

  useEffect(() => {
    const view = viewport.current;
    if (!view || !active || panelOpen) return;
    return trackMouse(view, j, paused, settings);
  }, [active, j, panelOpen, paused, settings]);

  useEffect(() => {
    const view = viewport.current;
    if (!view || !canLock || panelOpen) return;
    const change = () => {
      const owns = document.pointerLockElement === view;
      if (owns && (paused.current || !onFoot(j) || document.hidden)) {
        release();
        return;
      }
      const escaped = captured.current && !owns;
      captured.current = owns;
      pending.current = false;
      setLocked(owns);
      if (escaped && onFoot(j)) pause();
    };
    const failure = () => {
      if (!pending.current) return;
      pending.current = false;
      notify('Mouse capture unavailable. Drag to look or Alt-click to interact.');
    };
    const leave = () => {
      if (captured.current) pause();
      release();
    };
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [contenteditable]'))
      )
        return;
      if ((e.code === 'AltLeft' || e.code === 'AltRight') && captured.current) release();
      if (e.code === 'KeyL' && !e.altKey) void toggleLock();
    };
    document.addEventListener('pointerlockchange', change);
    document.addEventListener('pointerlockerror', failure);
    document.addEventListener('visibilitychange', leave);
    window.addEventListener('blur', leave);
    window.addEventListener('keydown', shortcut);
    // Resume can acquire the pointer before React finishes closing the dialog.
    if (document.pointerLockElement === view) change();
    return () => {
      document.removeEventListener('pointerlockchange', change);
      document.removeEventListener('pointerlockerror', failure);
      document.removeEventListener('visibilitychange', leave);
      window.removeEventListener('blur', leave);
      window.removeEventListener('keydown', shortcut);
      release();
    };
  }, [canLock, j, notify, panelOpen, pause, paused, release, toggleLock]);

  return { viewport, canLock, locked, toggleLock, settings, changeLook, release };
}
