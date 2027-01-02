import { PHRASE_UNIT, PHRASES } from '../content/phrases';
import type { LexemeEntry, Unit } from '../content/schema';
import { levenshtein } from './checker';
import { seededShuffle } from './coop';
import { parseCardId } from './srs';

/**
 * The same word, asked in another way each time it comes back. Finding it in one form only teaches that form: a word is
 * known when it is understood by ear, in a sentence and alone.
 *   card     turn over and rate yourself, or type the Dutch
 *   meaning  see the Dutch, pick the meaning
 *   listen   only hear the Dutch, pick the meaning
 *   gap      a sentence with its translation, pick the missing Dutch word
 */
export type ReviewForm = 'card' | 'meaning' | 'listen' | 'gap';

/** Picking is easier than remembering, so every third (or second) time the answer has to come from memory. */
const UNDERSTAND: ReviewForm[] = ['meaning', 'listen', 'card'];
const SAY: ReviewForm[] = ['gap', 'card'];

export interface Choice {
  form: Exclude<ReviewForm, 'card'>;
  options: LexemeEntry[];
  right: number;
  /** For `gap`: the sentence on both sides of the missing word. */
  sentence?: { before: string; after: string; nl: string; en: string };
}

/** Separate meanings of a word, without "to" or "a", each with what stands in brackets: "(male) neighbour". */
const meanings = (l: LexemeEntry) =>
  l.en
    .toLowerCase()
    .split(/[;,/](?![^(]*\))/)
    .map((x) => ({ note: /\(([^)]*)\)/.exec(x)?.[1], of: x.replace(/\([^)]*\)/g, '').trim().replace(/^(to|a|an|the) /, '') }))
    .filter((x) => x.of);

/** Whether two words could both be the right answer: a shared meaning, or the same picture. */
export function alike(a: LexemeEntry, b: LexemeEntry): boolean {
  if (a.lemma === b.lemma || (a.pic && a.pic === b.pic)) return true;
  const of = meanings(a);
  // The note can be what tells two words apart: a male and a female neighbour.
  return meanings(b).some((m) => of.some((x) => x.of === m.of && (!x.note || !m.note || x.note === m.note)));
}

/** Words the learner has met that look or sound almost the same: kopen, koken and lopen. Two at most. */
export function mixUps(met: readonly LexemeEntry[], l: LexemeEntry): LexemeEntry[] {
  const size = l.lemma.length;
  if (size < 4 || l.lemma.includes(' ')) return [];
  return met
    .filter((x) => x.lemma !== l.lemma && x.lemma.length >= 4 && Math.abs(x.lemma.length - size) <= 2 && !x.lemma.includes(' '))
    .map((x) => ({ x, d: levenshtein(x.lemma.toLowerCase(), l.lemma.toLowerCase()) }))
    .filter(({ d }) => d <= (size >= 8 ? 2 : 1))
    .sort((a, b) => a.d - b.d || (a.x.id < b.x.id ? -1 : 1))
    .slice(0, 2)
    .map(({ x }) => x);
}

const WORD = /[\p{L}\p{N}'’-]/u;

/** The sentences of a word in which it stands once, exactly as it is learnt. */
export function gapSentences(l: LexemeEntry): NonNullable<Choice['sentence']>[] {
  if (!['noun', 'verb', 'adj', 'adv'].includes(l.pos) || l.lemma.includes(' ')) return [];
  return [l.example, ...(l.more ?? [])].flatMap(({ nl, en }) => {
    const at = nl.indexOf(l.lemma);
    const end = at + l.lemma.length;
    if (at < 0 || nl.indexOf(l.lemma, end) >= 0 || WORD.test(nl[at - 1] ?? '') || WORD.test(nl[end] ?? '')) return [];
    return [{ before: nl.slice(0, at), after: nl.slice(end), nl, en }];
  });
}

const OPTIONS = 4;

/** Words to choose between: of the same kind, from the same unit as far as it has them. */
function options(units: readonly Unit[], unitId: string, l: LexemeEntry, seed: string, fits: (x: LexemeEntry) => boolean): LexemeEntry[] {
  const here = unitId === PHRASE_UNIT ? PHRASES : (units.find((u) => u.id === unitId)?.lexicon ?? []);
  const near = units.filter((u) => unitId !== PHRASE_UNIT && u.id < unitId).flatMap((u) => u.lexicon);
  const rest = units.filter((u) => unitId !== PHRASE_UNIT && u.id > unitId).flatMap((u) => u.lexicon);
  const out: LexemeEntry[] = [l];
  for (const group of [here, near, rest]) {
    for (const x of seededShuffle(group, seed)) {
      if (out.length === OPTIONS) return out;
      if (x.pos === l.pos && fits(x) && !out.some((o) => alike(o, x))) out.push(x);
    }
  }
  return out;
}

/**
 * How to ask a card that was reviewed `reviews` times before, or undefined for the plain card. Always the same for the same
 * card and number, so a reload shows the same question.
 */
export function choiceFor(units: readonly Unit[], cardId: string, l: LexemeEntry, reviews: number, canHear: boolean): Choice | undefined {
  const ref = parseCardId(cardId);
  if (!ref) return undefined;
  const r = ref.direction === 'r';
  let form = r ? UNDERSTAND[Math.max(0, reviews - 1) % UNDERSTAND.length]! : SAY[reviews % SAY.length]!;
  if (form === 'listen' && !canHear) form = 'meaning';
  if (form === 'card') return undefined;
  const sentences = form === 'gap' ? gapSentences(l) : [];
  if (form === 'gap' && !sentences.length) return undefined;
  const seed = `${cardId}${reviews}`;
  // In a sentence the article in front would give the answer away.
  const all = options(units, ref.unitId, l, seed, (x) => form !== 'gap' || (!x.lemma.includes(' ') && x.article === l.article));
  if (all.length < OPTIONS) return undefined;
  const mixed = seededShuffle(all, `${seed}o`);
  return { form, options: mixed, right: mixed.indexOf(l), ...(form === 'gap' && { sentence: sentences[Math.floor(reviews / SAY.length) % sentences.length] }) };
}
