import type { Lesson, Unit } from '../content/schema';
import { parseCardId } from './srs';

/** A tag needs this many recent errors before it is called a weak point. */
export const WEAK_TAG_MIN_ERRORS = 3;

/** Where a learner is in the course. */
export interface Course {
  units: readonly Unit[];
  /** Keys made with lessonKey(unitId, lessonId). */
  completedLessonIds: ReadonlySet<string>;
  startUnitId: string;
  testedOutUnitIds: readonly string[];
}

/** Units the learner has opened: from the start unit up to the furthest unit with a completed lesson, plus tested-out units. */
export function openedUnits(input: Course): Unit[] {
  const start = input.units.find((u) => u.id === input.startUnitId)?.number ?? 1;
  let furthest = start;
  for (const u of input.units) if (u.lessons.some((l) => input.completedLessonIds.has(lessonKey(u.id, l.id)))) furthest = Math.max(furthest, u.number);
  const tested = new Set(input.testedOutUnitIds);
  return input.units.filter((u) => tested.has(u.id) || (u.number >= start && u.number <= furthest));
}

/** The first lesson not yet done, from the start unit on, skipping units the placement test let the learner skip. */
export function nextLesson(input: Course): { unit: Unit; lesson: Lesson } | undefined {
  const start = input.units.find((u) => u.id === input.startUnitId)?.number ?? 1;
  const tested = new Set(input.testedOutUnitIds);
  for (const unit of [...input.units].sort((a, b) => a.number - b.number)) {
    if (unit.number < start || tested.has(unit.id)) continue;
    const lesson = unit.lessons.find((l) => !input.completedLessonIds.has(lessonKey(unit.id, l.id)));
    if (lesson) return { unit, lesson };
  }
  return undefined;
}

/** Lesson ids are only unique inside a unit, so completed lessons are tracked as "<unit>/<lesson>". */
export function lessonKey(unitId: string, lessonId: string): string {
  return `${unitId}/${lessonId}`;
}

/** Which unit and lexeme a card belongs to, for showing it. */
export function lexemeForCard(units: readonly Unit[], cardId: string) {
  const ref = parseCardId(cardId);
  if (!ref) return undefined;
  const unit = units.find((u) => u.id === ref.unitId);
  const lexeme = unit?.lexicon.find((l) => l.id === ref.lexemeId);
  return lexeme && unit ? { unit, lexeme, direction: ref.direction } : undefined;
}
