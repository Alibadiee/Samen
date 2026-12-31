import { useEffect, useRef, type RefObject } from 'react';
import type { Speaking } from './live';
import { mouthAt, mouthPath, type Mouth } from './mouth';

export const stillness = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Moves a drawn mouth to the voice, straight in the drawing: nothing is rendered again for each frame. */
export function useMouth(line: Speaking | null, x: number, y: number): { lips: RefObject<SVGPathElement | null>; teeth: RefObject<SVGPathElement | null> } {
  const lips = useRef<SVGPathElement>(null);
  const teeth = useRef<SVGPathElement>(null);
  useEffect(() => {
    if (!line || typeof requestAnimationFrame === 'undefined') return;
    const now: Mouth = { w: 11, h: 0, round: 0 };
    let id = 0;
    const draw = () => {
      const to = mouthAt(line.text, line.probe());
      // A little behind the letters: lips do not jump.
      for (const k of ['w', 'h', 'round'] as const) now[k] += (to[k] - now[k]) * 0.42;
      lips.current?.setAttribute('d', mouthPath(now, x, y));
      teeth.current?.setAttribute('d', now.h > 5 && now.round < 0.5 ? mouthPath({ w: now.w * 0.68, h: Math.min(4, now.h * 0.35), round: 0 }, x, y - now.h * 0.12) : '');
      id = requestAnimationFrame(draw);
    };
    if (stillness()) {
      lips.current?.setAttribute('d', mouthPath({ w: 12, h: 8, round: 0 }, x, y));
      return;
    }
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [line, x, y]);
  return { lips, teeth };
}
