import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

/** Where a card was pushed: right or up is on to the next one, left or down is not yet. */
export type Push = 'on' | 'back';

const FAR = 90;

/** Whether there is more to read by scrolling: in the card itself or in the page around it. */
function scrolls(el: HTMLElement | null): boolean {
  for (let e = el; e; e = e.parentElement) {
    if (e.scrollHeight <= e.clientHeight + 2) continue;
    if (e === document.documentElement || /auto|scroll/.test(getComputedStyle(e).overflowY)) return true;
  }
  return false;
}

/**
 * A card with two sides. A tap turns it over; dragging, swiping or scrolling pushes it off the table. Whoever uses it
 * also shows buttons for the same things, so nobody has to know the gestures.
 */
export function FlipCard({ front, back, corner, flipped, onFlip, onPush, only }: { front: ReactNode; back: ReactNode; /** Stays in the corner on both sides, such as the star. */ corner?: ReactNode; flipped: boolean; onFlip: () => void; onPush?: (to: Push) => void; /** The only way this card can go. */ only?: Push }) {
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number; id: number; moved: boolean } | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [gone, setGone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const pushOf = (x: number, y: number): Push | null => {
    const to = Math.abs(x) >= Math.abs(y) ? (x > FAR ? 'on' : x < -FAR ? 'back' : null) : y < -FAR ? 'on' : y > FAR ? 'back' : null;
    return only && to ? only : to;
  };
  const leave = (to: Push, x: number, y: number) => {
    setGone(true);
    const far = 700 / Math.max(1, Math.hypot(x, y));
    setAt({ x: x * far, y: y * far });
    timer.current = setTimeout(() => onPush!(to), 170);
  };

  const down = (e: PointerEvent) => {
    if (!onPush || gone || !e.isPrimary || (e.target as Element).closest('button, a, input')) return;
    from.current = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
  };
  const move = (e: PointerEvent) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    const [x, y] = [e.clientX - f.x, e.clientY - f.y];
    if (!f.moved && Math.hypot(x, y) < 8) return;
    // Only a real drag takes the pointer, so a tap still reaches the word under it.
    if (!f.moved) box.current?.setPointerCapture?.(f.id);
    f.moved = true;
    setAt({ x, y });
  };
  const up = (e: PointerEvent) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    if (!f.moved) return void (from.current = null);
    const [x, y] = [e.clientX - f.x, e.clientY - f.y];
    // The click that follows a drag is not a tap.
    setTimeout(() => (from.current = null), 0);
    const to = e.type === 'pointerup' ? pushOf(x, y) : null;
    if (to) leave(to, x, y);
    else setAt(null);
  };

  // Scrolling pushes the card on, unless its side has more to read. One push for each scroll, however long it rolls on.
  const wheel = useRef({ sum: 0, last: 0, spent: false });
  const side = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The scroll that brought this card may still be rolling.
    wheel.current = { sum: 0, last: Date.now(), spent: true };
  }, []);
  // A finger moving up or down reads on when there is more to read, and pushes the card when there is not.
  const [long, setLong] = useState(false);
  useLayoutEffect(() => setLong(flipped && scrolls(side.current)), [flipped]);
  const roll = (dx: number, dy: number) => {
    const w = wheel.current;
    const now = Date.now();
    if (now - w.last > 220) Object.assign(w, { sum: 0, spent: false });
    w.last = now;
    if (!onPush || gone || w.spent || (flipped && scrolls(side.current))) return;
    const d = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    w.sum += d;
    if (Math.abs(w.sum) < FAR) return;
    w.spent = true;
    const to = only ?? (w.sum > 0 ? 'on' : 'back');
    leave(to, 0, to === 'on' ? -1 : 1);
  };

  const hint = at && !gone ? pushOf(at.x, at.y) : null;
  return (
    <div
      ref={box}
      className={`flip${flipped ? ' flipped' : ''}${long ? ' long' : ''}${at && !gone ? ' held' : ''}${gone ? ' gone' : ''}${hint ? ` to-${hint}` : ''}`}
      style={at ? { transform: `translate(${at.x}px, ${at.y}px) rotate(${at.x / 25}deg)` } : undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onWheel={(e) => roll(e.deltaX, e.deltaY)}
      onClick={(e) => {
        if (from.current?.moved || gone || (e.target as Element).closest('button, a, .tap, .gloss')) return;
        onFlip();
      }}
    >
      <div className="flip-in">
        <div className="flip-side" aria-hidden={flipped} inert={flipped}>
          {front}
        </div>
        <div className="flip-side flip-back" ref={side} aria-hidden={!flipped} inert={!flipped}>
          {flipped && back}
        </div>
      </div>
      {corner && <div className="flip-corner">{corner}</div>}
    </div>
  );
}
