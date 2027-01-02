import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type FSRS, type Grade } from 'ts-fsrs';
import type { ReviewLog } from '../core/fold';
import type { LexemeEntry, Unit } from '../content/schema';
import type { MatchResult } from '../content/text';

/**
 * Card ids. Every word gives two cards, so knowing a word when you see it and being able to say it are tracked apart:
 *   w:<unit>:<lexeme>:r  recognise (Dutch shown, recall the meaning)
 *   w:<unit>:<lexeme>:p  produce (English shown, type the Dutch with de/het for nouns)
 * The unit is part of the id because lexeme ids are only unique inside a unit.
 */
export type CardDirection = 'r' | 'p';

export interface WordCardRef {
  cardId: string;
  unitId: string;
  lexemeId: string;
  direction: CardDirection;
}

export function wordCardId(unitId: string, lexemeId: string, direction: CardDirection): string {
  return `w:${unitId}:${lexemeId}:${direction}`;
}

export function parseCardId(cardId: string): WordCardRef | undefined {
  const m = /^w:(u\d{2}):([a-z0-9][a-z0-9-]*):([rp])$/.exec(cardId);
  if (!m) return undefined;
  return { cardId, unitId: m[1]!, lexemeId: m[2]!, direction: m[3] as CardDirection };
}

/**
 * A card that has lapsed this often, and is still weak (stability under a week), is a leech: it leaves the normal queue
 * and goes to "trouble words" practice. Once it is remembered for a week again it returns to normal reviews.
 */
export const LEECH_LAPSES = 6;
export const LEECH_RECOVERED_DAYS = 7;
/** Longest interval, so nothing disappears for years while the two of you are still learning. */
export const MAX_INTERVAL_DAYS = 365;

export interface CardState {
  cardId: string;
  card: Card;
  /** Probability of recall right now (0 to 1). */
  retrievability: number;
  isDue: boolean;
  isLeech: boolean;
  reviews: number;
  lastRating: Grade | undefined;
}

export function makeScheduler(targetRetention: number): FSRS {
  return fsrs(
    generatorParameters({
      request_retention: targetRetention,
      maximum_interval: MAX_INTERVAL_DAYS,
      enable_fuzz: true,
      enable_short_term: true,
    }),
  );
}

/**
 * Rebuild a card from its review history. Reviews are events, so the card itself is never stored:
 * replaying them gives the same card on every device, and a change to the retention target applies to past reviews too.
 */
export function replayCard(scheduler: FSRS, reviews: readonly ReviewLog[]): Card {
  const sorted = [...reviews].sort((a, b) => a.wall - b.wall || (a.eventId < b.eventId ? -1 : 1));
  let card = createEmptyCard(sorted[0] ? new Date(sorted[0].wall) : new Date(0));
  for (const r of sorted) card = scheduler.next(card, new Date(r.wall), r.rating as Grade).card;
  return card;
}

/** The last replay of each card with what went into it: after an answer one review is added, not all of them done again. */
const replays = new Map<string, { walls: number[]; ratings: number[]; card: Card }>();
function replay(scheduler: FSRS, retention: number, cardId: string, reviews: readonly ReviewLog[]): Card {
  if (reviews.some((r, i) => i > 0 && reviews[i - 1]!.wall >= r.wall)) return replayCard(scheduler, reviews);
  const key = `${retention}|${cardId}|${reviews[0]!.wall}`;
  let known = replays.get(key);
  if (!known || known.walls.length > reviews.length || known.walls.some((w, i) => w !== reviews[i]!.wall || known!.ratings[i] !== reviews[i]!.rating)) known = { walls: [], ratings: [], card: replayCard(scheduler, []) };
  let { card } = known;
  const at = known.walls.length;
  if (at === reviews.length) return card;
  if (at === 0) card = replayCard(scheduler, reviews);
  else for (const r of reviews.slice(at)) card = scheduler.next(card, new Date(r.wall), r.rating as Grade).card;
  replays.set(key, { walls: reviews.map((r) => r.wall), ratings: reviews.map((r) => r.rating), card });
  return card;
}

export function cardStates(
  reviewsByCard: Record<string, ReviewLog[]>,
  targetRetention: number,
  now: number,
): Map<string, CardState> {
  const scheduler = makeScheduler(targetRetention);
  const out = new Map<string, CardState>();
  for (const [cardId, reviews] of Object.entries(reviewsByCard)) {
    if (reviews.length === 0) continue;
    const card = replay(scheduler, targetRetention, cardId, reviews);
    const last = reviews.reduce((a, b) => (b.wall >= a.wall ? b : a));
    out.set(cardId, {
      cardId,
      card,
      retrievability: card.state === State.New ? 0 : scheduler.get_retrievability(card, new Date(now), false),
      isDue: card.due.getTime() <= now,
      isLeech: card.lapses >= LEECH_LAPSES && card.stability < LEECH_RECOVERED_DAYS,
      reviews: reviews.length,
      lastRating: last.rating as Grade,
    });
  }
  return out;
}

/**
 * Turn the result of a typed answer into an FSRS rating.
 * Wrong is Again. A missing accent is Hard. A right answer is Good, or Easy when it came quickly
 * (under 4 s for recognition, under 8 s for typing the Dutch). Self-rated cards pass the learner's own rating through.
 */
export function gradeFromResult(result: MatchResult, durationMs: number, direction: CardDirection): Grade {
  if (result === 'wrong') return Rating.Again;
  if (result === 'accentOnly') return Rating.Hard;
  const fast = direction === 'r' ? 4_000 : 8_000;
  return durationMs > 0 && durationMs < fast ? Rating.Easy : Rating.Good;
}

/** Words a unit adds to the review pool, in teaching order. */
export function unitWordCards(unit: Unit): { ref: WordCardRef; lexeme: LexemeEntry }[] {
  const out: { ref: WordCardRef; lexeme: LexemeEntry }[] = [];
  for (const lexeme of unit.lexicon) {
    for (const direction of ['r', 'p'] as const) {
      out.push({ ref: { cardId: wordCardId(unit.id, lexeme.id, direction), unitId: unit.id, lexemeId: lexeme.id, direction }, lexeme });
    }
  }
  return out;
}

/** What to type for a produce card: nouns need their article, so the article is learnt with the word. */
export function produceAnswers(lexeme: LexemeEntry): string[] {
  if (lexeme.pos === 'noun' && lexeme.article) return [`${lexeme.article} ${lexeme.lemma}`];
  return [lexeme.lemma];
}
