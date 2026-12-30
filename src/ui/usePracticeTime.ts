import { useEffect, useRef } from 'react';

/** Without a touch, a key or a sound for this long, someone has walked away. Long enough to read a text. */
export const IDLE_MS = 150_000;

/** Counts the time someone is really practising: the screen is in view and was used in the last minutes. */
export function usePracticeTime(onTime: (ms: number) => void) {
  const cb = useRef(onTime);
  useEffect(() => {
    cb.current = onTime;
  });
  useEffect(() => {
    let last = Date.now();
    let used = last;
    const use = () => {
      used = Date.now();
    };
    const tick = () => {
      const now = Date.now();
      // A device that slept makes one long gap: at most a few seconds of it are practice.
      if (document.visibilityState === 'visible' && now - used < IDLE_MS) cb.current(Math.min(5_000, now - last));
      last = now;
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchmove'] as const;
    for (const e of events) window.addEventListener(e, use, { passive: true, capture: true });
    const t = setInterval(tick, 1000);
    return () => {
      clearInterval(t);
      for (const e of events) window.removeEventListener(e, use, { capture: true });
    };
  }, []);
}
