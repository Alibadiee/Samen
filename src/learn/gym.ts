import { LADDERS, type Ladder } from '../content/gym';
import type { ProfileState } from '../core/fold';

/** Ladders are recorded like exercises, in a unit of their own that no unit file has. */
export const GYM_UNIT = 'gym';
export const ladderKey = (id: string) => `${GYM_UNIT}/${id}`;
const LEVELS = ['A1.2', 'A2.1', 'A2.2', 'B1'];

/**
 * The ladder to do now, one a day: of the learner's level or below, a weak point first, then one never done, from the
 * learner's own level down, then the one
 * done longest ago.
 */
export function ladderFor(st: Pick<ProfileState, 'exerciseLastWall'>, level: string, weak: readonly string[] = [], before = Infinity): Ladder | undefined {
  const last = (l: Ladder) => st.exerciseLastWall[ladderKey(l.id)] ?? 0;
  if (LADDERS.some((l) => last(l) >= before)) return undefined;
  const isWeak = (l: Ladder) => l.tags.some((t) => weak.includes(t));
  const open = LADDERS.filter((l) => LEVELS.indexOf(l.level) <= LEVELS.indexOf(level));
  // A weak point is not the same ladder every night: a week apart.
  const week = before === Infinity ? Infinity : before - 7 * 86_400_000;
  return [...open].sort((a, b) => Number(isWeak(b) && last(b) < week) - Number(isWeak(a) && last(a) < week) || last(a) - last(b) || LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level) || LADDERS.indexOf(a) - LADDERS.indexOf(b))[0];
}
