import { CHAPTERS, type Chapter } from '../content/book';
import type { ProfileState } from '../core/fold';
import { opened, type Tonight } from './evening';

/** Chapters are recorded like exercises, in a unit of their own that no unit file has. */
export const BOOK_UNIT = 'book';
export const chapterKey = (id: string) => `${BOOK_UNIT}/${id}`;
type Read = Pick<ProfileState, 'exerciseLastWall'>;

/** Where the bookmark is: the first chapter not read yet. Undefined when the book is finished. */
export const nextChapter = (st: Read): Chapter | undefined => CHAPTERS.find((c) => st.exerciseLastWall[chapterKey(c.id)] === undefined);

const LEVELS = ['A1.2', 'A2.1', 'A2.2', 'B1'];

/** The chapter of this evening: one a day, and at most one level above the lessons, because a story can pull you along. */
export function chapterTonight(t: Pick<Tonight, 'st' | 'units' | 'dayStart'>): Chapter | undefined {
  const next = nextChapter(t.st);
  if (!next || CHAPTERS.some((c) => (t.st.exerciseLastWall[chapterKey(c.id)] ?? 0) >= t.dayStart)) return undefined;
  const level = opened(t.units, t.st).at(-1)?.level ?? 'A1.2';
  return LEVELS.indexOf(next.level) <= LEVELS.indexOf(level) + 1 ? next : undefined;
}
