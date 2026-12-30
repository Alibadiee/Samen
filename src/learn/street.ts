import type { Unit } from '../content/schema';
import { addDays, isoWeek } from '../core/days';
import type { ProfileState } from '../core/fold';
import { lessonKey, nextLesson } from './planner';
import { PASS_SCORE } from './readiness';
import { LEECH_LAPSES, type CardState } from './srs';

/**
 * The course as a street: one house per unit, one window or door per lesson, a lantern for the unit test.
 * Everything here is worked out from recorded learning, so it is the same on both computers and is never lost.
 */

export const HOUSES_PER_STREET = 8;
export const NEIGHBOURHOODS = ['Oudegracht', 'Lombok', 'Wittevrouwen', 'Oog in Al'] as const;

export interface HouseState {
  unitId: string;
  number: number;
  /** One per lesson: six windows and the door. Half: finished, but with too many mistakes to light it fully. */
  windows: ('lit' | 'half' | 'dark')[];
  /** Fully lit windows. */
  lit: number;
  /** Lessons finished, lit or half lit. */
  done: number;
  lessons: number;
  /** The unit test is passed. */
  lantern: boolean;
  /** Both learners finished every lesson. */
  flowers: boolean;
  /** Before the starting point, or skipped by the placement test. */
  skipped: boolean;
  current: boolean;
  /** Reached: the house stands. Later houses are only outlined. */
  built: boolean;
}

/** A house for a picture, with this many windows lit. */
export function paintedHouse(id: string, number: number, lit: number, extra: Partial<HouseState> = {}): HouseState {
  const windows = Array.from({ length: 7 }, (_, i) => (i < lit ? 'lit' : 'dark') as 'lit' | 'dark');
  return { unitId: id, number, windows, lit, done: lit, lessons: 7, lantern: false, flowers: false, skipped: false, current: false, built: true, ...extra };
}

const lessonsDone = (u: Unit, st: ProfileState) => u.lessons.filter((l) => st.lessons[lessonKey(u.id, l.id)]).length;

export function currentLesson(units: readonly Unit[], st: ProfileState) {
  return nextLesson({
    units: [...units],
    completedLessonIds: new Set(Object.keys(st.lessons)),
    startUnitId: st.placement?.startUnitId ?? st.settings.startUnitId ?? 'u01',
    testedOutUnitIds: st.placement?.testedOutUnitIds ?? [],
  });
}

export function houses(units: readonly Unit[], me: ProfileState, partner?: ProfileState): HouseState[] {
  const now = currentLesson(units, me)?.unit;
  const tested = new Set(me.placement?.testedOutUnitIds ?? []);
  const startId = me.placement?.startUnitId ?? me.settings.startUnitId ?? 'u01';
  const start = units.find((u) => u.id === startId)?.number ?? 1;
  return units.map((u) => {
    const windows = u.lessons.map((l) => {
      const x = me.lessons[lessonKey(u.id, l.id)];
      return !x ? 'dark' : x.lit ? 'lit' : 'half';
    });
    const lit = windows.filter((w) => w === 'lit').length;
    const done = windows.filter((w) => w !== 'dark').length;
    return {
      unitId: u.id,
      number: u.number,
      windows,
      lit,
      done,
      lessons: u.lessons.length,
      lantern: (me.lessons[lessonKey(u.id, 'test')]?.bestScore ?? 0) >= PASS_SCORE,
      flowers: !!partner && done === u.lessons.length && lessonsDone(u, partner) === u.lessons.length,
      skipped: done === 0 && (tested.has(u.id) || u.number < start),
      current: now?.id === u.id,
      built: done > 0 || !now || u.number <= now.number || tested.has(u.id),
    };
  });
}

/** Evenings practised this week (Monday to Sunday), added up over the learners. */
export function weekEvenings(states: readonly ProfileState[], today: string): number {
  const week = isoWeek(today);
  let n = 0;
  for (let k = 0; k < 7; k++) {
    const day = addDays(today, -k);
    if (isoWeek(day) === week) for (const st of states) if (st.practisedDays.has(day)) n++;
  }
  return n;
}

/** Three evenings each. */
export const weekGoal = (learners: number) => 3 * learners;

export interface Tulip {
  cardId: string;
  /** Closed while the word is waiting for a review. */
  open: boolean;
}

/** Words that were forgotten often and are known again. */
export function tulips(cards: Iterable<CardState>): Tulip[] {
  return [...cards]
    .filter((c) => c.card.lapses >= LEECH_LAPSES && !c.isLeech)
    .map((c) => ({ cardId: c.cardId, open: !c.isDue }))
    .sort((a, b) => (a.cardId < b.cardId ? -1 : 1));
}

/** Street decorations earned by playing together. */
export const DECORATIONS = [
  { id: 'boat', games: 1, name: 'a boat' },
  { id: 'lamps', games: 3, name: 'street lamps' },
  { id: 'bunting', games: 6, name: 'bunting' },
  { id: 'swans', games: 10, name: 'two swans' },
] as const;
export type Decoration = (typeof DECORATIONS)[number]['id'];

export function decorations(st: ProfileState): { earned: Decoration[]; next: { name: string; inGames: number } | null } {
  const games = new Set(st.coopResults.map((r) => r.sessionId)).size;
  const next = DECORATIONS.find((d) => d.games > games);
  return { earned: DECORATIONS.filter((d) => d.games <= games).map((d) => d.id), next: next ? { name: next.name, inGames: next.games - games } : null };
}
