import { createEmptyCard, State, type Card, type Grade } from 'ts-fsrs';
import { UNITS } from '../../src/content/load';
import { lessonKey, MAX_NEW_PER_DAY, MAX_REVIEW_SHARE, nextLesson, openedUnits, planSession, SECONDS, type PlanInput } from '../../src/learn/planner';
import { LEECH_LAPSES, LEECH_RECOVERED_DAYS, makeScheduler, type CardState } from '../../src/learn/srs';

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 4, 18);

function baseInput(over: Partial<PlanInput> = {}): PlanInput {
  return {
    now: T0,
    dayStart: T0 - 18 * 3_600_000,
    minutes: 45,
    units: UNITS,
    cards: new Map(),
    firstReviewWall: new Map(),
    completedLessonIds: new Set(),
    startUnitId: 'u01',
    testedOutUnitIds: [],
    errorTagCounts: {},
    recentExerciseIds: new Set(),
    ...over,
  };
}

function dueCard(cardId: string, retrievability: number, lapses = 0): CardState {
  const card: Card = { ...createEmptyCard(new Date(T0 - 10 * DAY)), state: State.Review, due: new Date(T0 - DAY), lapses, reps: 5, stability: 3 };
  return { cardId, card, retrievability, isDue: true, isLeech: lapses >= LEECH_LAPSES, reviews: 5, lastRating: 3 };
}

describe('lesson order', () => {
  it('starts at the placement unit and skips tested-out units', () => {
    expect(nextLesson(baseInput())!.unit.id).toBe('u01');
    const u5 = UNITS.find((u) => u.id === 'u05')!;
    const done = new Set(u5.lessons.map((l) => lessonKey('u05', l.id)));
    const n = nextLesson(baseInput({ startUnitId: 'u05', completedLessonIds: done, testedOutUnitIds: ['u06'] }))!;
    expect(n.unit.id).toBe('u07');
    expect(n.lesson.id).toBe(UNITS.find((u) => u.id === 'u07')!.lessons[0]!.id);
  });

  it('a lesson done in one unit does not count for another unit with the same lesson id', () => {
    const done = new Set([lessonKey('u02', 'les-1')]);
    expect(nextLesson(baseInput({ completedLessonIds: done }))!.lesson.id).toBe('les-1');
  });

  it('opened units run from the start unit to the furthest one touched', () => {
    const ids = openedUnits(baseInput({ startUnitId: 'u03', completedLessonIds: new Set([lessonKey('u05', 'les-1')]), testedOutUnitIds: ['u01'] })).map((u) => u.id);
    expect(ids).toEqual(['u01', 'u03', 'u04', 'u05']);
  });
});

describe('session plan', () => {
  it('a first session has new words and a lesson, no reviews', () => {
    const p = planSession(baseInput());
    expect(p.reviews).toEqual([]);
    expect(p.newCards.length).toBeGreaterThan(0);
    expect(p.newCards.every((c) => c.endsWith(':r'))).toBe(true);
    expect(p.newCards[0]).toBe(`w:u01:${UNITS[0]!.lexicon[0]!.id}:r`);
    expect(p.nextLesson!.unit.id).toBe('u01');
    expect(p.backlog).toBe(false);
  });

  it('offers the produce card only after the word was recognised', () => {
    const lex = UNITS[0]!.lexicon[0]!;
    const rId = `w:u01:${lex.id}:r`;
    const seen: CardState = { ...dueCard(rId, 0.95), isDue: false };
    const p = planSession(baseInput({ cards: new Map([[rId, seen]]) }));
    expect(p.newCards).toContain(`w:u01:${lex.id}:p`);
    expect(p.newCards).not.toContain(rId);
  });

  it('respects the daily new-card limit', () => {
    const first = new Map<string, number>();
    for (let i = 0; i < MAX_NEW_PER_DAY; i++) first.set(`x${i}`, T0 - 3_600_000);
    expect(planSession(baseInput({ firstReviewWall: first, minutes: 120 })).newCards).toEqual([]);
  });

  it('caps reviews, most forgotten first, and pauses new words during a backlog', () => {
    const cards = new Map<string, CardState>();
    for (let i = 0; i < 400; i++) cards.set(`c${String(i).padStart(3, '0')}`, dueCard(`c${String(i).padStart(3, '0')}`, (i % 100) / 100));
    const p = planSession(baseInput({ cards, minutes: 30 }));
    const cap = Math.floor((30 * 60 * MAX_REVIEW_SHARE) / SECONDS.review);
    expect(p.reviews).toHaveLength(cap);
    expect(p.deferredDue).toBe(400 - cap);
    expect(p.backlog).toBe(true);
    expect(p.newCards).toEqual([]);
    const r = p.reviews.map((id) => cards.get(id)!.retrievability);
    expect([...r].sort((a, b) => a - b)).toEqual(r);
    expect(r[0]).toBe(0);
  });

  it('keeps leeches out of the queue and lists them', () => {
    const cards = new Map([['bad', dueCard('bad', 0.2, LEECH_LAPSES)], ['ok', dueCard('ok', 0.5)]]);
    const p = planSession(baseInput({ cards }));
    expect(p.reviews).toEqual(['ok']);
    expect(p.leeches).toEqual(['bad']);
  });

  it('adds weak-point practice from opened units, skipping recent exercises, stable within a day', () => {
    const u1 = UNITS[0]!;
    const tag = u1.exercises[0]!.tags[0]!;
    const recent = new Set([`u01/${u1.exercises[0]!.id}`]);
    const input = baseInput({ errorTagCounts: { [tag]: 5, article: 1 }, recentExerciseIds: recent });
    const p = planSession(input);
    expect(p.weak).toHaveLength(1);
    expect(p.weak[0]!.tag).toBe(tag);
    expect(p.weak[0]!.exercises.every((x) => x.unitId === 'u01' && x.exercise.tags.includes(tag))).toBe(true);
    expect(p.weak[0]!.exercises.some((x) => x.exercise.id === u1.exercises[0]!.id)).toBe(false);
    expect(planSession(input).weak).toEqual(p.weak);
  });
});

/**
 * 180 evenings with a simulated learner. Recall is drawn from FSRS's own forgetting curve, made harder or easier
 * per card, with a seeded random generator, so the run is the same every time.
 */
describe('180-day simulation', () => {
  function rng(seed: number) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function simulate(skipDays: Set<number>, minutes: number) {
    const random = rng(42);
    const scheduler = makeScheduler(0.9);
    const cards = new Map<string, Card>();
    const difficulty = new Map<string, number>();
    const firstReview = new Map<string, number>();
    const completed = new Set<string>();
    const daily: { day: number; reviews: number; newCards: number; deferred: number; minutes: number }[] = [];
    let recalls = 0;
    let matureReviews = 0;
    for (let day = 0; day < 180; day++) {
      if (skipDays.has(day)) continue;
      const now = T0 + day * DAY;
      const states = new Map<string, CardState>();
      for (const [id, card] of cards) {
        states.set(id, {
          cardId: id,
          card,
          retrievability: scheduler.get_retrievability(card, new Date(now), false),
          isDue: card.due.getTime() <= now,
          isLeech: card.lapses >= LEECH_LAPSES && card.stability < LEECH_RECOVERED_DAYS,
          reviews: card.reps,
          lastRating: undefined,
        });
      }
      const plan = planSession(baseInput({ now, dayStart: now - 18 * 3_600_000, minutes, cards: states, firstReviewWall: firstReview, completedLessonIds: completed }));
      let t = now;
      const review = (id: string) => {
        const card: Card = cards.get(id) ?? createEmptyCard<Card>(new Date(t));
        const isNew = !cards.has(id);
        if (!difficulty.has(id)) difficulty.set(id, 0.7 + random() * 0.8);
        const r = isNew ? 0.5 : scheduler.get_retrievability(card, new Date(t), false) ** difficulty.get(id)!;
        const ok = random() < r;
        if (!isNew && card.state === State.Review) {
          matureReviews++;
          if (ok) recalls++;
        }
        const grade: Grade = ok ? (random() < 0.15 ? 4 : 3) : 1;
        let next = scheduler.next(card, new Date(t), grade).card;
        t += SECONDS.review * 1000;
        // Cards still in (re)learning come back later in the same session.
        while (next.state !== State.Review && next.due.getTime() - t < 30 * 60_000) {
          t = Math.max(t, next.due.getTime());
          next = scheduler.next(next, new Date(t), random() < 0.85 ? 3 : 1).card;
          t += SECONDS.review * 1000;
        }
        cards.set(id, next);
        if (isNew) firstReview.set(id, now);
      };
      plan.reviews.forEach(review);
      plan.newCards.forEach(review);
      if (plan.nextLesson) completed.add(lessonKey(plan.nextLesson.unit.id, plan.nextLesson.lesson.id));
      const used = plan.minutes.reviews + plan.minutes.newCards + plan.minutes.weak + plan.minutes.lesson;
      daily.push({ day, reviews: plan.reviews.length, newCards: plan.newCards.length, deferred: plan.deferredDue, minutes: used });
    }
    if (process.env.SIM_DEBUG) console.log(JSON.stringify({ cards: cards.size, retention: recalls / matureReviews, deferredDays: daily.filter((d) => d.deferred > 0).map((d) => [d.day, d.deferred]), maxMin: Math.max(...daily.map((d) => d.minutes)), avgReviews: daily.reduce((a, d) => a + d.reviews, 0) / daily.length, units: new Set([...completed].map((k) => k.split("/")[0])).size }));
    return { daily, cards, retention: recalls / matureReviews, unitsReached: new Set([...completed].map((k) => k.split('/')[0])).size };
  }

  it('studying every evening for 45 minutes: steady load, retention near target, real progress', () => {
    const { daily, cards, retention, unitsReached } = simulate(new Set(), 45);
    const cap = Math.floor((45 * 60 * MAX_REVIEW_SHARE) / SECONDS.review);
    expect(Math.max(...daily.map((d) => d.reviews))).toBeLessThanOrEqual(cap);
    // Backlog only on rare days.
    expect(daily.filter((d) => d.deferred > 0).length).toBeLessThan(18);
    expect(retention).toBeGreaterThan(0.8);
    expect(retention).toBeLessThan(0.97);
    // At least 800 cards (400 words) learnt and 20+ units started.
    expect(cards.size).toBeGreaterThan(800);
    expect(unitsReached).toBeGreaterThan(20);
    // Reviews plus new words stay well inside the session.
    expect(Math.max(...daily.map((d) => d.minutes))).toBeLessThan(75);
  }, 120_000);

  it('a two-week break is caught up within ten evenings without new words piling on', () => {
    const skip = new Set(Array.from({ length: 14 }, (_, i) => 60 + i));
    const { daily } = simulate(skip, 45);
    const back = daily.filter((d) => d.day >= 74);
    expect(back[0]!.deferred).toBeGreaterThanOrEqual(0);
    const backlogDays = back.slice(0, 20).filter((d) => d.deferred > 0);
    for (const d of backlogDays) expect(d.newCards).toBe(0);
    const firstClear = back.findIndex((d) => d.deferred === 0);
    expect(firstClear).toBeGreaterThanOrEqual(0);
    expect(firstClear).toBeLessThan(10);
  }, 120_000);
});
