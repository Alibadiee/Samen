import type { Exercise, Lesson, Unit } from '../content/schema';
import type { GrammarTag } from '../content/taxonomy';
import { parseCardId, unitWordCards, type CardState } from './srs';

/** Rough time per item, used to fit a session into the minutes the learner has. */
export const SECONDS = { review: 12, newCard: 30, exercise: 45 } as const;
/** Reviews never take more than this share of a session, so there is always time for new material. */
export const MAX_REVIEW_SHARE = 0.6;
/** Share of a session for new words, when there is no review backlog. */
export const NEW_SHARE = 0.2;
/** At most this many new cards a day (10 words, both directions). */
export const MAX_NEW_PER_DAY = 20;
/** At most this many weak-point exercises in one session. */
export const MAX_WEAK_EXERCISES = 8;
/** A tag needs this many logged errors before it is called a weak point. */
export const WEAK_TAG_MIN_ERRORS = 3;

export interface PlanInput {
  now: number;
  /** Start of the learner's local day, in ms, for the new-cards-per-day limit. */
  dayStart: number;
  minutes: number;
  units: readonly Unit[];
  cards: ReadonlyMap<string, CardState>;
  /** When each card was first reviewed. */
  firstReviewWall: ReadonlyMap<string, number>;
  /** Keys made with lessonKey(unitId, lessonId). */
  completedLessonIds: ReadonlySet<string>;
  startUnitId: string;
  testedOutUnitIds: readonly string[];
  errorTagCounts: Readonly<Record<string, number>>;
  /** Exercise ids answered in the last few days, so weak-point practice doesn't repeat them. */
  recentExerciseIds: ReadonlySet<string>;
}

export interface WeakPractice {
  tag: GrammarTag;
  errors: number;
  exercises: { unitId: string; exercise: Exercise }[];
}

export interface SessionPlan {
  reviews: string[];
  newCards: string[];
  weak: WeakPractice[];
  nextLesson: { unit: Unit; lesson: Lesson } | undefined;
  /** Due cards left for another day because the session had no room for them. */
  deferredDue: number;
  leeches: string[];
  /** Estimated minutes for each part. */
  minutes: { reviews: number; newCards: number; weak: number; lesson: number };
  backlog: boolean;
}

/** Units the learner has opened: from the start unit up to the furthest unit with a completed lesson, plus tested-out units. */
export function openedUnits(input: Pick<PlanInput, 'units' | 'completedLessonIds' | 'startUnitId' | 'testedOutUnitIds'>): Unit[] {
  const start = input.units.find((u) => u.id === input.startUnitId)?.number ?? 1;
  let furthest = start;
  for (const u of input.units) if (u.lessons.some((l) => input.completedLessonIds.has(lessonKey(u.id, l.id)))) furthest = Math.max(furthest, u.number);
  const tested = new Set(input.testedOutUnitIds);
  return input.units.filter((u) => tested.has(u.id) || (u.number >= start && u.number <= furthest));
}

/** The first lesson not yet done, from the start unit on, skipping units the placement test let the learner skip. */
export function nextLesson(input: Pick<PlanInput, 'units' | 'completedLessonIds' | 'startUnitId' | 'testedOutUnitIds'>): { unit: Unit; lesson: Lesson } | undefined {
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

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function planSession(input: PlanInput): SessionPlan {
  const budget = Math.max(5, input.minutes) * 60;

  // 1. Reviews: everything due except leeches, most-at-risk first. If that is more than the review share, the rest waits:
  //    a long break turns into a few heavier days, not one impossible one.
  const due: CardState[] = [];
  const leeches: string[] = [];
  for (const c of input.cards.values()) {
    if (c.isLeech) leeches.push(c.cardId);
    else if (c.isDue) due.push(c);
  }
  due.sort((a, b) => a.retrievability - b.retrievability || a.card.due.getTime() - b.card.due.getTime() || (a.cardId < b.cardId ? -1 : 1));
  const reviewCap = Math.floor((budget * MAX_REVIEW_SHARE) / SECONDS.review);
  const reviews = due.slice(0, reviewCap).map((c) => c.cardId);
  const deferredDue = due.length - reviews.length;
  const backlog = deferredDue > 0;

  // 2. New cards: none while there is a backlog. Otherwise words from opened units, recognise before produce,
  //    within the daily limit and the new-card share of the session.
  const newCards: string[] = [];
  if (!backlog) {
    const introducedToday = [...input.firstReviewWall.values()].filter((w) => w >= input.dayStart).length;
    const room = Math.min(MAX_NEW_PER_DAY - introducedToday, Math.floor((budget * NEW_SHARE) / SECONDS.newCard));
    if (room > 0) {
      for (const unit of openedUnits(input)) {
        for (const { ref } of unitWordCards(unit)) {
          if (newCards.length >= room) break;
          if (input.cards.has(ref.cardId)) continue;
          if (ref.direction === 'p') {
            // Produce only after the word has been recognised at least once.
            const sibling = input.cards.get(ref.cardId.replace(/:p$/, ':r'));
            if (!sibling || sibling.reviews === 0) continue;
          }
          newCards.push(ref.cardId);
        }
      }
    }
  }

  // 3. Weak points: the two tags with the most errors, practised with exercises from opened units the learner hasn't seen lately.
  const weakRoom = Math.min(MAX_WEAK_EXERCISES, Math.max(0, Math.floor((budget * 0.25) / SECONDS.exercise)));
  const weakTags = Object.entries(input.errorTagCounts)
    .filter(([, n]) => n >= WEAK_TAG_MIN_ERRORS)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 2);
  const weak: WeakPractice[] = [];
  const opened = openedUnits(input);
  const dayKey = String(Math.floor(input.dayStart / 86_400_000));
  let weakCount = 0;
  for (const [tag, errors] of weakTags) {
    const perTag = Math.ceil(weakRoom / weakTags.length);
    const pool = opened
      .flatMap((u) => u.exercises.filter((e) => e.tags.includes(tag as GrammarTag)).map((exercise) => ({ unitId: u.id, exercise })))
      .filter((x) => !input.recentExerciseIds.has(`${x.unitId}/${x.exercise.id}`))
      // A different but stable pick each day.
      .sort((a, b) => hash(dayKey + a.unitId + a.exercise.id) - hash(dayKey + b.unitId + b.exercise.id));
    const take = pool.slice(0, Math.min(perTag, weakRoom - weakCount));
    weakCount += take.length;
    if (take.length) weak.push({ tag: tag as GrammarTag, errors, exercises: take });
  }

  const weakSeconds = weakCount * SECONDS.exercise;
  const lesson = nextLesson(input);
  const lessonSeconds = lesson ? lesson.lesson.estMinutes * 60 : 0;

  return {
    reviews,
    newCards,
    weak,
    nextLesson: lesson,
    deferredDue,
    leeches: leeches.sort(),
    minutes: {
      reviews: Math.round((reviews.length * SECONDS.review) / 60),
      newCards: Math.round((newCards.length * SECONDS.newCard) / 60),
      weak: Math.round(weakSeconds / 60),
      lesson: Math.round(lessonSeconds / 60),
    },
    backlog,
  };
}

/** Which unit and lexeme a card belongs to, for showing it. */
export function lexemeForCard(units: readonly Unit[], cardId: string) {
  const ref = parseCardId(cardId);
  if (!ref) return undefined;
  const unit = units.find((u) => u.id === ref.unitId);
  const lexeme = unit?.lexicon.find((l) => l.id === ref.lexemeId);
  return lexeme && unit ? { unit, lexeme, direction: ref.direction } : undefined;
}
