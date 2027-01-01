import { useEffect } from 'react';

/** Keeps the screen on, where the browser can: a phone that locks itself also stops talking. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const l = await navigator.wakeLock.request('screen');
        if (over) void l.release();
        else lock = l;
      } catch {
        // Refused, for example with a low battery: the screen goes off as usual.
      }
    };
    void ask();
    // It ends when another app is opened.
    document.addEventListener('visibilitychange', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}
