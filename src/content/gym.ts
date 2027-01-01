import { z } from 'zod';
import raw from '../../content/gym.json';
import type { SpokenLine } from './spoken';
import { tokenize } from './text';
import { GRAMMAR_TAG_IDS, type GrammarTag } from './taxonomy';

/** Sentence ladders: a small sentence that grows step by step, with the same few words, so the eye is on how it is built. */
const Text = z.string().min(1).max(160);
export const Step = z.strictObject({
  en: Text,
  /** The verbs stand between stars: their places are what there is to see. */
  nl: Text.regex(/\*[^*]+\*/),
  also: z.array(Text).optional(),
  /** What this step shows, after the answer. */
  rule: Text.optional(),
  /** What to do, before the answer: "Start with morgen". */
  cue: Text.optional(),
});
export const Ladder = z.strictObject({
  id: z.string().regex(/^[a-z-]+$/),
  level: z.enum(['A1.2', 'A2.1', 'A2.2', 'B1']),
  title: Text,
  titleEn: Text,
  tags: z.array(z.enum(GRAMMAR_TAG_IDS as [GrammarTag, ...GrammarTag[]])).min(1),
  steps: z.array(Step).min(5).max(7),
});
export const LadderFile = z.array(Ladder).min(1);
export type Step = z.infer<typeof Step>;
export type Ladder = z.infer<typeof Ladder>;

/** From easy to harder. Checked by content:check and the tests. */
export const LADDERS = raw as unknown as Ladder[];

export const plain = (nl: string) => nl.replaceAll('*', '');
/** Everything that is good Dutch here, also what does not do what the cue asks. */
export const allAnswers = (s: Step) => [plain(s.nl), ...(s.also ?? [])];

/** What counts: with "Start with …" only sentences that start so ("Op zaterdag" too), with "Use …" only those that have the word. */
export function answersOf(s: Step): string[] {
  const [, how, what] = /^(Start with|Use) (.+)$/.exec(s.cue ?? '') ?? [];
  if (!what) return allAnswers(s);
  const ask = tokenize(what);
  return allAnswers(s).filter((a) => {
    const words = tokenize(a);
    return ` ${(how === 'Use' ? words : words.slice(0, ask.length + 1)).join(' ')} `.includes(` ${ask.join(' ')} `);
  });
}

const NAMES = new Set(['Utrecht', 'Amsterdam', 'Nederlands', 'Spanje']);
/** The words of a step, without the capital and the full stop that would give away the first and the last one. */
export const tilesOf = (s: Step): string[] =>
  plain(s.nl)
    .replace(/[.,?!]/g, '')
    .split(' ')
    .map((w) => (NAMES.has(w) ? w : w.toLowerCase()));

export const ladderLines = (l: Ladder): SpokenLine[] => l.steps.map((s) => ({ text: plain(s.nl) }));
