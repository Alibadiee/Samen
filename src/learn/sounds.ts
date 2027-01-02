import { REAL, type Real } from '../content/real';
import { SOUNDS, type Sound } from '../content/sounds';
import type { ProfileState } from '../core/fold';

/** Recorded like exercises, in a unit of their own that no unit file has. */
export const SOUND_UNIT = 'sounds';
export const soundKey = (id: string) => `${SOUND_UNIT}/${id}`;
const LEVELS = ['A1.2', 'A2.1', 'A2.2', 'B1'];

/**
 * What the ears get tonight, one thing a day until all are done: a hard sound and a piece of real spoken Dutch by turns,
 * the second not above the level of the lessons.
 */
export function earsFor(st: Pick<ProfileState, 'exerciseLastWall'>, level: string, before = Infinity): Sound | Real | undefined {
  const last = (x: { id: string }) => st.exerciseLastWall[soundKey(x.id)];
  if ([...SOUNDS, ...REAL].some((x) => (last(x) ?? 0) >= before)) return undefined;
  const sound = SOUNDS.find((x) => last(x) === undefined);
  const real = [...REAL].sort((a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level)).find((x) => last(x) === undefined && LEVELS.indexOf(x.level) <= LEVELS.indexOf(level));
  const done = (xs: { id: string }[]) => xs.filter((x) => last(x) !== undefined).length;
  return sound && (!real || done(SOUNDS) <= done(REAL)) ? sound : real;
}
export const earsById = (id: string): Sound | Real | undefined => [...SOUNDS, ...REAL].find((x) => x.id === id);
