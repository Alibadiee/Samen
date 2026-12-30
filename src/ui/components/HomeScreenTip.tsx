import { useState } from 'react';
import { browserStorage } from '../App';

const KEY = 'samen.tip.homescreen';

/** On a phone, once: how to put Samen among the other apps. */
export function HomeScreenTip() {
  const [gone, setGone] = useState(() => browserStorage().getItem(KEY) === '1');
  const phone = globalThis.matchMedia?.('(pointer: coarse) and (max-width: 860px)').matches;
  const installed = globalThis.matchMedia?.('(display-mode: standalone)').matches;
  if (gone || !phone || installed) return null;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return (
    <div className="card soft stack">
      <strong>Put Samen on your home screen</strong>
      <p className="small">
        {apple ? 'In Safari, tap the Share button, then “Add to Home Screen”.' : 'In the browser menu (⋮), tap “Add to Home screen” or “Install app”.'} Then it opens like any other app. Sign in there once.
      </p>
      <button
        type="button"
        onClick={() => {
          browserStorage().setItem(KEY, '1');
          setGone(true);
        }}
      >
        Got that
      </button>
    </div>
  );
}
