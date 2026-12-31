import { useEffect, useRef, useState } from 'react';
import { GULL, Item, type Place } from '../../content/stories';
import type { Placed } from './act';
import { Backdrop, Foreground, Rain } from './Backdrop';
import type { Speaking } from './live';
import { lookOf } from './look';
import { Person } from './Person';
import { Gull, Thing } from './Thing';

const GROUND = 384;
const isThing = (name: string) => (Item.options as string[]).includes(name);
/** As long as the walk in the style sheet. */
const WALK_MS = 900;

function Actor({ a, voice, line, scale }: { a: Placed; voice?: 'female' | 'male'; line: Speaking | null; scale: number }) {
  const [walking, setWalking] = useState(false);
  const was = useRef(a.x);
  useEffect(() => {
    if (was.current === a.x) return;
    was.current = a.x;
    const on = setTimeout(() => setWalking(true), 0);
    const off = setTimeout(() => setWalking(false), WALK_MS);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [a.x]);
  const gull = a.name === GULL;
  const flying = gull && (a.y ?? 0) > 0;
  const size = gull ? 0.85 : scale;
  return (
    <g className="actor" style={{ transform: `translate(${a.x}px, ${GROUND - (a.y ?? 0)}px)`, opacity: a.away ? 0 : 1 }}>
      {!flying && <ellipse cx={0} cy={1} rx={gull ? 30 : 46 * scale} ry={5} fill="#000000" opacity={0.16} />}
      <g transform={gull ? `scale(${size}) translate(-60 -100)` : `scale(${size}) translate(-100 -350)`}>
        {gull ? (
          <Gull mood={a.mood} look={a.look} flying={flying} hold={a.hold || undefined} />
        ) : (
          <Person name={a.name} voice={voice} pose={a.pose} mood={a.mood} look={a.look} hold={a.hold || undefined} wear={a.wear} walking={walking} line={line} />
        )}
      </g>
    </g>
  );
}

/** A place with people in it. Whoever says the line that sounds now moves their mouth to it. */
export function Stage({ place, cast, voices, line = null, rain, label }: { place: Place; cast: Placed[]; voices?: Record<string, 'female' | 'male'>; line?: Speaking | null; rain?: boolean; label: string }) {
  const things = cast.filter((a) => isThing(a.name));
  const people = cast.filter((a) => !isThing(a.name));
  return (
    <svg className="stage" viewBox="0 0 640 400" role="img" aria-label={label} preserveAspectRatio="xMidYMax slice">
      <Backdrop place={place} />
      {things.map((a) => (
        <g key={a.name} className="actor" style={{ transform: `translate(${a.x}px, ${GROUND - (a.y ?? 0)}px)`, opacity: a.away ? 0 : 1 }}>
          <Thing kind={a.name as Item} x={0} y={0} />
        </g>
      ))}
      {people.map((a) => (
        <Actor key={a.name} a={a} voice={voices?.[a.name]} scale={0.78 * (lookOf(a.name, voices?.[a.name]).tall ?? 1)} line={line && line.speaker === a.name ? line : null} />
      ))}
      <Foreground place={place} />
      {rain && <Rain />}
    </svg>
  );
}
