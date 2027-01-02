import type { Unit } from '../content/schema';
import type { ProfileState } from '../core/fold';
import { draw, makeCoopSet, newSeed, QUIZ_KINDS, type CoopMode, type CoopSet } from './coop';
import { lessonKey } from './planner';

type Learner = Pick<ProfileState, 'reviewsByCard' | 'lessons' | 'exerciseLastWall'>;

/** What both devices need to build the same game. */
export interface GamePlan {
  mode: CoopMode;
  seed: string;
  upToUnit: number;
  count: number;
  /** The questions, chosen by who starts the game: from what they have learned. Games from before this have none. */
  items?: string[];
}

/** The questions of a game, on either device. */
export const setOf = (units: readonly Unit[], g: GamePlan): CoopSet => makeCoopSet(g.mode, units, g.upToUnit, g.seed, g.count, g.items);

/** What was learned first, and when that is not enough, what comes next in the course. */
function learned<T extends { u: Unit; id: string }>(all: readonly T[], known: (x: T) => boolean, upToUnit: number, seed: string, count: number): string[] {
  const met = all.filter(known);
  if (met.length >= count) return draw(met, upToUnit, seed, count).map((x) => x.id);
  const next = all.filter((x) => !known(x)).sort((a, b) => b.u.number - a.u.number);
  const unit = next[0]?.u.number;
  // The unit they are in, from its first word on, then the ones before.
  return draw([...met, ...next.filter((x) => x.u.number === unit), ...next.filter((x) => x.u.number !== unit)].slice(0, count), upToUnit, seed, count).map((x) => x.id);
}

/**
 * Plan a game. A duel used to ask any word of the unit, also those nobody had seen yet, and two beginners got one or two of ten
 * right. Now it asks what the players on this device have learned.
 */
export function planGame(mode: CoopMode, units: readonly Unit[], players: readonly Learner[], upToUnit: number, count: number): GamePlan {
  const seed = newSeed();
  const plan = { mode, seed, upToUnit, count };
  const pool = units.filter((u) => u.number <= Math.max(1, upToUnit));
  if (mode === 'wordDuel') {
    const words = pool.flatMap((u) => u.lexicon.filter((l) => l.pos !== 'phrase').map((l) => ({ u, id: `${u.id}/${l.id}` })));
    const met = ({ id }: { id: string }) => players.every((st) => (st.reviewsByCard[`w:${id.replace('/', ':')}:r`]?.length ?? 0) > 0);
    return { ...plan, items: learned(words, met, upToUnit, seed, count) };
  }
  if (mode === 'coopQuiz') {
    const asked = pool.flatMap((u) => u.lessons.flatMap((l) => l.steps.flatMap((id) => u.exercises.filter((e) => e.id === id && QUIZ_KINDS.includes(e.kind)).map(() => ({ u, id: `${u.id}/${id}`, lesson: lessonKey(u.id, l.id) })))));
    const once = asked.filter((x, i) => asked.findIndex((y) => y.id === x.id) === i);
    const done = (x: (typeof once)[number]) => players.every((st) => !!st.lessons[x.lesson] || st.exerciseLastWall[x.id] !== undefined);
    return { ...plan, items: learned(once, done, upToUnit, seed, count) };
  }
  return plan;
}
