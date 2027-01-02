import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Coach } from '../cast/Coach';
import { goesOn } from '../goOn';

/** The bar at the bottom of a task: always the same place for the answer, the marking and the way on. */
export function Dock({ tone, title, actions, children, coach, input }: { /** The way to answer, where that is the same for every question: always in sight. */ input?: ReactNode; tone?: 'good' | 'bad' | 'warn'; title?: string; actions: ReactNode; children?: ReactNode; /** Someone reacts to the answer. */ coach?: { seed: string; row?: number } }) {
  return (
    <div className="dock-place">
      {tone && coach && <Coach tone={tone} {...coach} />}
      <div className={`dock ${tone ?? ''}`} role={tone ? 'status' : undefined}>
        {tone && (
          <div className="dock-said">
            {title && (
              <strong className="dock-title">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="dock-mark">
                  <circle cx={12} cy={12} r={12} />
                  <path d={tone === 'good' ? 'M6.5 12.5l3.8 3.8 7.2-8' : tone === 'bad' ? 'M8 8l8 8M16 8l-8 8' : 'M12 6.5v6.5M12 17v.2'} />
                </svg>
                {title}
              </strong>
            )}
            {children}
          </div>
        )}
        {input && <div className="dock-input">{input}</div>}
        <div className="dock-actions">{actions}</div>
      </div>
    </div>
  );
}

/** How long a right answer stays before the next task comes by itself. */
const GO_ON_MS = 1100;

/**
 * The way on after an answer. With `auto` it presses itself after a moment; touching anything else or pressing another key
 * keeps the screen, so there is always time to look again.
 */
export function Continue({ auto = false, hold: busy = false, label = 'Continue', onPress }: { auto?: boolean; label?: string; /** Something is still being said. */ hold?: boolean; onPress: () => void }) {
  const [going, setGoing] = useState(() => auto && goesOn());
  const button = useRef<HTMLButtonElement>(null);
  const press = useRef(onPress);
  useEffect(() => {
    press.current = onPress;
  });
  useEffect(() => {
    if (!going || busy) return;
    const t = setTimeout(() => press.current(), GO_ON_MS);
    const hold = (e: Event) => {
      if (e.target instanceof Node && button.current?.contains(e.target)) return;
      setGoing(false);
    };
    document.addEventListener('pointerdown', hold, true);
    document.addEventListener('keydown', hold, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener('pointerdown', hold, true);
      document.removeEventListener('keydown', hold, true);
    };
  }, [going, busy]);
  return (
    <button ref={button} type="button" className={`primary${going && !busy ? ' going' : ''}`} autoFocus onClick={onPress}>
      {label}
    </button>
  );
}
