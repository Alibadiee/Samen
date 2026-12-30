import { readEvening, type Evening } from '../learn/evening';

/** XP an evening still owes, taken out of it: when the phone was locked or closed in the middle, or on another day. */
export function takeOwed(profileId: string): number {
  try {
    const e = JSON.parse(localStorage.getItem(eveningKey(profileId)) ?? 'null') as Partial<Evening> | null;
    if (typeof e?.owed !== 'number' || !(e.owed > 0)) return 0;
    localStorage.setItem(eveningKey(profileId), JSON.stringify({ ...e, owed: 0, at: Date.now() }));
    return Math.min(1000, Math.round(e.owed));
  } catch {
    return 0;
  }
}

/** Where a learner stopped in a lesson, until it is finished. Signed in, it follows them to other devices (src/account/places.ts). */
export interface LessonPlace {
  step: number;
  of: number;
  scores: number[];
  /** Exercises answered wrong, to come back at the end. */
  again: string[];
  /** The ones among them not put right yet. */
  open?: string[];
  /** Mistakes put right on a second try, counted for half. */
  bonus?: number;
  /** Time spent before this visit. */
  ms: number;
  at: number;
  /** Progress inside the current step: the question reached, a text being written, a conversation. */
  inner?: Inner;
}

/** What a longer step needs to carry on: a reading, a text, a roleplay. Kept small, because it is synced. */
export type Inner = Record<string, unknown>;

const DAY = 86_400_000;
const eveningKey = (profileId: string) => `samen.place.${profileId}.evening`;

/** Tonight's evening in progress. Kept with the places in lessons, so it follows a learner to other devices too. */
export function loadEvening(profileId: string, day: string, now: number): Evening | null {
  try {
    return readEvening(JSON.parse(localStorage.getItem(eveningKey(profileId)) ?? 'null'), day, now);
  } catch {
    return null;
  }
}

/** Returns the stamp it was kept with: the newest one wins between devices. */
export function storeEvening(profileId: string, e: Evening, at = Date.now()): number {
  try {
    localStorage.setItem(eveningKey(profileId), JSON.stringify({ ...e, at }));
  } catch {
    // Storage refused: the evening is not resumed after a reload.
  }
  return at;
}

const key = (profileId: string, unitId: string, lessonId: string) => `samen.place.${profileId}.${unitId}/${lessonId}`;

export function readPlace(profileId: string, unitId: string, lessonId: string, of: number): LessonPlace | null {
  try {
    const p = JSON.parse(localStorage.getItem(key(profileId, unitId, lessonId)) ?? 'null') as LessonPlace | null;
    // A lesson that changed, or that was left a fortnight ago, is better started afresh.
    if (!p || p.of !== of || p.step < 0 || (p.step === 0 && !p.inner) || p.step > of + (Array.isArray(p.again) ? p.again.length : 0) || !Array.isArray(p.scores) || !Array.isArray(p.again) || Date.now() - p.at > 14 * DAY) return null;
    return p;
  } catch {
    return null;
  }
}

export function savePlace(profileId: string, unitId: string, lessonId: string, place: LessonPlace | null) {
  try {
    // A finished lesson leaves a dated mark, so an older place on another device does not come back.
    localStorage.setItem(key(profileId, unitId, lessonId), JSON.stringify(place ?? { at: Date.now(), gone: true }));
  } catch {
    // Storage refused: the lesson starts again next time.
  }
}
