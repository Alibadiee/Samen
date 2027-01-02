import { Rating, State } from 'ts-fsrs';
import type { ReviewLog } from '../../src/core/fold';
import { UNITS } from '../../src/content/load';
import {
  cardStates,
  gradeFromResult,
  LEECH_LAPSES,
  makeScheduler,
  parseCardId,
  produceAnswers,
  replayCard,
  unitWordCards,
  wordCardId,
} from '../../src/learn/srs';

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 4, 19);
const log = (rating: 1 | 2 | 3 | 4, wall: number, i = 0): ReviewLog => ({ rating, wall, durationMs: 5000, eventId: `e${wall}-${i}` });

describe('card ids', () => {
  it('round-trips and rejects junk', () => {
    const id = wordCardId('u03', 'fiets', 'p');
    expect(id).toBe('w:u03:fiets:p');
    expect(parseCardId(id)).toEqual({ cardId: id, unitId: 'u03', lexemeId: 'fiets', direction: 'p' });
    expect(parseCardId('w:u3:fiets:p')).toBeUndefined();
    expect(parseCardId('g:u03:x')).toBeUndefined();
  });

  it('every unit word gives two unique cards across the whole course', () => {
    const ids = UNITS.flatMap((u) => unitWordCards(u).map((c) => c.ref.cardId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(UNITS.reduce((n, u) => n + u.lexicon.length * 2, 0));
  });

  it('produce answers include the article for nouns', () => {
    const noun = UNITS.flatMap((u) => u.lexicon).find((l) => l.pos === 'noun')!;
    expect(produceAnswers(noun)[0]).toBe(`${noun.article} ${noun.lemma}`);
  });
});

describe('replay', () => {
  it('gives the same card whatever order the reviews arrive in', () => {
    const s = makeScheduler(0.9);
    const reviews = [log(3, T0), log(3, T0 + DAY), log(1, T0 + 5 * DAY), log(3, T0 + 5 * DAY + 600_000), log(4, T0 + 8 * DAY)];
    const a = replayCard(s, reviews);
    const b = replayCard(s, [...reviews].reverse());
    expect(b).toEqual(a);
    expect(a.reps).toBe(5);
    expect(a.lapses).toBe(1);
  });

  it('higher retention target gives shorter intervals', () => {
    const reviews = [log(3, T0), log(3, T0 + 3 * DAY), log(3, T0 + 10 * DAY)];
    const lo = replayCard(makeScheduler(0.8), reviews);
    const hi = replayCard(makeScheduler(0.95), reviews);
    expect(hi.due.getTime()).toBeLessThan(lo.due.getTime());
  });

  it('marks due cards and leeches', () => {
    const leech: ReviewLog[] = [log(3, T0)];
    let t = T0;
    for (let i = 0; i < LEECH_LAPSES; i++) {
      t += 3 * DAY;
      leech.push(log(3, t - DAY, i), log(1, t, i));
    }
    const states = cardStates({ a: [log(3, T0)], b: leech, empty: [] }, 0.9, t + 30 * DAY);
    expect(states.has('empty')).toBe(false);
    expect(states.get('a')!.isDue).toBe(true);
    expect(states.get('a')!.retrievability).toBeGreaterThan(0);
    expect(states.get('a')!.retrievability).toBeLessThan(1);
    expect(states.get('b')!.isLeech).toBe(true);
    expect(states.get('b')!.card.state).not.toBe(State.New);
    // Remembered again over growing gaps: no longer a leech.
    const recovered = [...leech];
    let w = t;
    for (const gap of [1, 3, 7, 15, 30]) {
      w += gap * DAY;
      recovered.push(log(3, w, gap));
    }
    expect(cardStates({ b: recovered }, 0.9, w).get('b')!.isLeech).toBe(false);
  });
});

describe('grading', () => {
  it('maps answer results to ratings', () => {
    expect(gradeFromResult('wrong', 2000, 'r')).toBe(Rating.Again);
    expect(gradeFromResult('accentOnly', 2000, 'p')).toBe(Rating.Hard);
    expect(gradeFromResult('correct', 3000, 'r')).toBe(Rating.Easy);
    expect(gradeFromResult('correct', 6000, 'r')).toBe(Rating.Good);
    expect(gradeFromResult('correct', 6000, 'p')).toBe(Rating.Easy);
    expect(gradeFromResult('correct', 0, 'p')).toBe(Rating.Good);
  });
});

it('a card built up one review at a time is the card replayed at once', () => {
  const walls = [0, 600_000, 2 * 86_400_000, 9 * 86_400_000, 9 * 86_400_000 + 1000, 30 * 86_400_000].map((x) => 1_800_000_000_000 + x);
  const logs = walls.map((wall, i) => ({ wall, rating: ([3, 3, 4, 1, 3, 2] as const)[i]!, durationMs: 1000, eventId: `e${i}` }));
  for (let n = 1; n <= logs.length; n++) expect(cardStates({ x: logs.slice(0, n) }, 0.9, walls[5]!).get('x')!.card).toEqual(replayCard(makeScheduler(0.9), logs.slice(0, n)));
  // Another history of the same card, and one review less.
  const other = logs.map((l, i) => (i === 2 ? { ...l, rating: 1 as const } : l));
  expect(cardStates({ x: other }, 0.9, walls[5]!).get('x')!.card).toEqual(replayCard(makeScheduler(0.9), other));
  expect(cardStates({ x: logs.slice(0, 2) }, 0.9, walls[5]!).get('x')!.card).toEqual(replayCard(makeScheduler(0.9), logs.slice(0, 2)));
});
