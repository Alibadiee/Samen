import { normalizeAnswer, stripAccents } from '../content/text';
import { TALKS, type Reply, type Talk, type Turn } from '../content/talks';
import type { ProfileState } from '../core/fold';
import { levenshtein } from './checker';

/** Understanding what someone means, the way a patient Dutch person does: by the words that matter, not by the spelling. */

const ONES = ['nul', 'een', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen', 'tien', 'elf', 'twaalf', 'dertien', 'veertien', 'vijftien', 'zestien', 'zeventien', 'achttien', 'negentien'];
const TENS = ['', '', 'twintig', 'dertig', 'veertig', 'vijftig', 'zestig', 'zeventig', 'tachtig', 'negentig'];

/** 38 is "achtendertig": speech recognition writes numbers as digits. */
export function numberWord(n: number): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return n % 10 ? `${ONES[n % 10]}en${TENS[Math.floor(n / 10)]}` : TENS[n / 10]!;
  return String(n);
}

/** A time in digits as it is said: 15:15 is "kwart over drie". */
function timeWords(h: number, m: number): string {
  const at = (x: number) => ONES[((x + 11) % 12) + 1]!;
  if (m === 0) return `${at(h)} uur`;
  if (m === 15) return `kwart over ${at(h)}`;
  if (m === 30) return `half ${at(h + 1)}`;
  if (m === 45) return `kwart voor ${at(h + 1)}`;
  if (m < 15) return `${numberWord(m)} over ${at(h)}`;
  if (m > 45) return `${numberWord(60 - m)} voor ${at(h + 1)}`;
  return m < 30 ? `${numberWord(30 - m)} voor half ${at(h + 1)}` : `${numberWord(m - 30)} over half ${at(h + 1)}`;
}

export function wordsOf(text: string): string[] {
  const said = text
    .replace(/\b(\d{1,2})[:.](\d{2})\b( uur)?/g, (all, h: string, m: string) => (Number(h) < 24 && Number(m) < 60 ? timeWords(Number(h), Number(m)) : all))
    .replace(/\b\d{1,2}\b/g, (d) => numberWord(Number(d)));
  return stripAccents(normalizeAnswer(said))
    .replace(/[^\p{L}\d' ]+/gu, ' ')
    .split(' ')
    .filter(Boolean);
}

/** One letter off in a longer word is still that word. */
const near = (word: string, key: string) => word === key || (key.length >= 5 && word.length >= 4 && levenshtein(word, key) <= (key.length >= 9 ? 2 : 1));

export function hasKey(words: readonly string[], key: string): boolean {
  const k = stripAccents(key.toLowerCase());
  if (k.endsWith('*')) return words.some((w) => w.startsWith(k.slice(0, -1)));
  const parts = k.split(' ');
  return words.some((_, i) => parts.every((p, j) => words[i + j] !== undefined && near(words[i + j]!, p)));
}

const ASKS_AGAIN = ['herhalen', 'nog een keer', 'nog eens', 'langzamer', 'langzaam', 'wat zegt u', 'wat zei u', 'wat zeg je', 'wat zei je', 'begrijp het niet', 'begrijp u niet', 'begrijp je niet', 'snap het niet', 'versta u niet', 'versta je niet', 'versta het niet'];

export type Understood = { reply: Reply; /** What was heard, in the version that made sense. */ text: string } | 'again' | null;

/**
 * What an answer means in this turn. `heard` is what was typed, or the guesses of the speech recognition, the likeliest
 * first. The reply with the most in common wins; the order in the file decides between equals.
 */
export function understand(turn: Pick<Turn, 'replies'>, heard: readonly string[]): Understood {
  for (const text of heard) {
    const words = wordsOf(text);
    if (!words.length) continue;
    const fits = (turn.replies ?? [])
      .filter((r) => r.keys.every((g) => g.some((k) => hasKey(words, k))) && words.length >= (r.words ?? 1))
      .sort((a, b) => b.keys.length - a.keys.length);
    const asks = ASKS_AGAIN.some((k) => hasKey(words, k));
    // An answer that takes anything does not swallow a request to say it again.
    if (fits[0] && !(asks && !fits[0].keys.length)) return { reply: fits[0], text };
    if (asks) return 'again';
  }
  return null;
}

/** The learner's name put in, for a sentence that needs it. */
export const withName = (say: string, me: string) => say.replaceAll('{me}', me);

/** The way to say it that is closest to what was said. */
export function closestSay(r: Pick<Reply, 'say'>, said: string, me: string): string {
  const words = new Set(wordsOf(said));
  const common = (s: string) => {
    const w = wordsOf(s);
    return w.filter((x) => words.has(x)).length / Math.max(w.length, words.size, 1);
  };
  return r.say.map((s) => withName(s, me)).sort((a, b) => common(b) - common(a))[0]!;
}

/** How much help an answer took. */
export type Help = 0 | 1 | 2;
/** Points for a turn: by yourself, after not being understood, with the first words, or read from the screen. */
export const turnScore = (help: Help, misses: number) => (help === 2 ? 0.4 : help === 1 ? 0.7 : misses ? 0.85 : 1);

/** The first words of a sentence, to get going. */
export const beginning = (say: string) => {
  const w = say.split(' ');
  return `${w.slice(0, Math.max(1, Math.min(3, Math.floor(w.length / 2)))).join(' ')} …`;
};

/** Turns still to come along the shortest way to the end, for the progress bar. */
export function turnsLeft(t: Talk, from: string): number {
  let edge = [from];
  const seen = new Set(edge);
  for (let n = 0; edge.length; n++) {
    if (edge.some((id) => !t.turns[id]?.replies)) return n;
    edge = edge.flatMap((id) => t.turns[id]!.replies!.map((r) => r.to)).filter((id) => !seen.has(id) && seen.add(id));
  }
  return 0;
}

/** Talks are recorded like exercises, in a unit of their own that no unit file has. */
export const TALK_UNIT = 'talk';
export const talkKey = (id: string) => `${TALK_UNIT}/${id}`;

export const LEVELS = ['A1.2', 'A2.1', 'A2.2', 'B1'] as const;

/** The talk for tonight: one never done first, of the learner's own level and then below it, then the one done longest ago. */
export function talkFor(st: Pick<ProfileState, 'exerciseLastWall'>, level: Talk['level'], before = Infinity, talks: readonly Talk[] = TALKS): Talk | undefined {
  const last = (t: Talk) => st.exerciseLastWall[talkKey(t.id)] ?? 0;
  return talks
    .filter((t) => LEVELS.indexOf(t.level) <= LEVELS.indexOf(level) && last(t) < before)
    .sort((a, b) => last(a) - last(b) || LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level))[0];
}

const SMALL_WORDS = new Set('ik jij je jou jouw u uw hij zij ze we wij mij me mijn de het een er dat dit die is ben bent zijn was in op aan van met voor te en of ja nee dan maar ook wel nog even graag'.split(' '));
const NOT = ['niet', 'geen', 'nooit', 'niets', 'zonder'];

/** A word with and without its ending, and with double letters once: "woon", "woont" and "wonen" share "won". */
const stems = (w: string) => [w, w.replace(/(en|t|e)$/, '')].map((x) => x.replace(/(.)\1/g, '$1')).filter((x) => x.length >= 3);
const sameWord = (a: string, b: string) => near(a, b) || stems(a).some((x) => stems(b).includes(x));

/**
 * The example that a spoken answer comes down to: the words that carry the meaning are there, and both say yes or both
 * say no. Small words and endings are then something to hear in the example, not a wrong answer.
 */
export function sameMeaning(given: string, models: readonly string[]): string | undefined {
  const said = wordsOf(given);
  const no = (w: readonly string[]) => w.some((x) => NOT.includes(x));
  return models
    .map((m) => {
      const words = wordsOf(m);
      const heavy = [...new Set(words.filter((w) => !SMALL_WORDS.has(w)))];
      const need = heavy.length ? heavy : words;
      return { m, part: no(words) === no(said) ? need.filter((w) => said.some((x) => sameWord(x, w))).length / need.length : 0 };
    })
    .filter((x) => x.part >= 0.6)
    .sort((a, b) => b.part - a.part)[0]?.m;
}
