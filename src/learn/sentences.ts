import type { Exercise, LexemeEntry } from '../content/schema';
import type { Picked, Tonight } from './evening';
import { gapSentences } from './forms';
import { strengthOf } from './strength';

/**
 * Practice made from the learner's own words: every word comes with three examples, and after the evening it was met only the
 * first was ever seen again. The exercises of the course are a fixed list, and in the first month the same few came back up to
 * seven times. These sentences are new each time and only use what this learner has met.
 */

/** A sentence rests this long before it comes again. */
const REST = 21 * 86_400_000;

const PREFIX = 'zin-';
export const isOwnSentence = (exerciseId: string) => exerciseId.startsWith(PREFIX) || exerciseId.includes(`/${PREFIX}`);

const base = (l: LexemeEntry, k: number) => ({ id: `${PREFIX}${l.id}-${k}`, tags: [] as never[] });

/** To hear and say. */
function toSay(l: LexemeEntry, k: number): Exercise {
  const { nl, en } = examples(l)[k]!;
  return { ...base(l, k), kind: 'shadowing', skill: 'speaking', prompt: 'Say it after the voice.', text: nl, en, focus: '' };
}

function gapOf(l: LexemeEntry, k: number): Exercise | undefined {
  const { nl, en } = examples(l)[k]!;
  const gap = gapSentences(l).find((g) => g.nl === nl);
  return gap && { ...base(l, k), kind: 'gapFill', skill: 'grammar', prompt: 'Which word is missing?', text: `${gap.before}___ (${l.lemma[0]}…)${gap.after}`, en, gaps: [[l.lemma]] };
}

/** To make: the word left out, or a short sentence to put in order. In a longer one more than one order would be right. */
function toMake(l: LexemeEntry, k: number): Exercise | undefined {
  const { nl, en } = examples(l)[k]!;
  const gap = (k + l.id.length) % 2 === 0 ? gapOf(l, k) : undefined;
  if (gap) return gap;
  const tiles = nl.split(' ');
  if (tiles.length >= 4 && tiles.length <= 7 && !/[.!?].*[.!?]/.test(nl)) return { ...base(l, k), kind: 'wordOrder', skill: 'grammar', prompt: 'Put the words in the right order.', tiles, en, answers: [nl] };
  return undefined;
}

/** A sentence with this word left out, for a word that keeps slipping away. */
export function sentenceWith(l: LexemeEntry): Exercise | undefined {
  return examples(l)
    .map((_, k) => k)
    .reverse()
    .map((k) => gapOf(l, k))
    .find((e) => e);
}

const examples = (l: LexemeEntry) => [l.example, ...(l.more ?? [])];

/** Sentences for tonight, one for each word: those never used first, and of these the words that are still weak. */
export function ownSentences(t: Pick<Tonight, 'units' | 'st' | 'cards' | 'now' | 'dayStart'>, use: 'say' | 'make', max: number): Picked[] {
  const last = (unitId: string, l: LexemeEntry, k: number) => t.st.exerciseLastWall[`${unitId}/${PREFIX}${l.id}-${k}`];
  const order = { trouble: 0, learning: 1, known: 2, strong: 3, new: 4 };
  const found = t.units.flatMap((u) =>
    u.lexicon.flatMap((l) => {
      const r = t.cards.get(`w:${u.id}:${l.id}:r`);
      // Met tonight: the night in between comes first. Phrases are whole sentences already.
      if (!r || l.pos === 'phrase' || Math.min(...(t.st.reviewsByCard[r.cardId] ?? []).map((x) => x.wall)) >= t.dayStart) return [];
      const all = examples(l);
      const times = all.map((_, k) => last(u.id, l, k));
      if (times.some((x) => x !== undefined && x >= t.dayStart)) return [];
      // The first example was on the card: the others are newer.
      const ks = [...all.keys()].sort((a, b) => (times[a] ?? 0) - (times[b] ?? 0) || Number(a === 0) - Number(b === 0) || a - b);
      for (const k of ks) {
        if ((times[k] ?? 0) > t.now - REST) continue;
        const exercise = use === 'say' ? toSay(l, k) : toMake(l, k);
        if (exercise) return [{ unitId: u.id, exercise, used: times.filter((x) => x !== undefined).length, strength: order[strengthOf(r, t.cards.get(`w:${u.id}:${l.id}:p`))], seen: r.card.last_review?.getTime() ?? 0 }];
      }
      return [];
    }),
  );
  return found
    .sort((a, b) => a.used - b.used || a.strength - b.strength || a.seen - b.seen || (a.exercise.id < b.exercise.id ? -1 : 1))
    .slice(0, max)
    .map(({ unitId, exercise }) => ({ unitId, exercise }));
}
