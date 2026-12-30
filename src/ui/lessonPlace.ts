/** Where a learner stopped in a lesson, until it is finished. Signed in, it follows them to other devices (src/account/places.ts). */
export interface LessonPlace {
  step: number;
  of: number;
  scores: number[];
  /** Exercises answered wrong, to come back at the end. */
  again: string[];
  /** Time spent before this visit. */
  ms: number;
  at: number;
  /** Progress inside the current step: the question reached, a text being written, a conversation. */
  inner?: Inner;
}

/** What a longer step needs to carry on: a reading, a text, a roleplay. Kept small, because it is synced. */
export type Inner = Record<string, unknown>;

const DAY = 86_400_000;
const key = (profileId: string, unitId: string, lessonId: string) => `samen.place.${profileId}.${unitId}/${lessonId}`;

export function readPlace(profileId: string, unitId: string, lessonId: string, of: number): LessonPlace | null {
  try {
    const p = JSON.parse(localStorage.getItem(key(profileId, unitId, lessonId)) ?? 'null') as LessonPlace | null;
    // A lesson that changed, or that was left a fortnight ago, is better started afresh.
    if (!p || p.of !== of || p.step < 0 || (p.step === 0 && !p.inner) || p.step > of || !Array.isArray(p.scores) || !Array.isArray(p.again) || Date.now() - p.at > 14 * DAY) return null;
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
