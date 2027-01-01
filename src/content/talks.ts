import { z } from 'zod';
import raw from '../../content/talks.json';
import { Item, Mood, Place, Pose } from './stories';
import type { SpokenLine } from './spoken';

/**
 * Conversations with the characters in which the learner answers in their own words. Each thing that is said has the
 * answers that would be understood, as groups of words: an answer fits when every group has a word in it. What is
 * understood decides how the conversation goes on, so there is no single right sentence.
 */
const Line = z.string().min(1).max(200);

export const Reply = z.strictObject({
  /** "koffie", "dank*" (a beginning) or "nog een keer" (words together). No groups: anything long enough. */
  keys: z.array(z.array(z.string().min(1)).min(1)).max(3),
  /** Fewest words, for an answer without groups. */
  words: z.number().int().min(1).max(10).optional(),
  /** What a Dutch person could say here. `{me}` is the learner's name. */
  say: z.array(Line).min(1).max(5),
  to: z.string(),
});
export const Turn = z.strictObject({
  nl: Line,
  en: Line,
  pose: Pose.optional(),
  mood: Mood.optional(),
  hold: Item.optional(),
  /** What to answer, in English. Without it the conversation ends here. */
  task: Line.optional(),
  replies: z.array(Reply).min(1).max(5).optional(),
});
export const Talk = z.strictObject({
  id: z.string().regex(/^tk-[a-z-]+$/),
  title: Line,
  titleEn: Line,
  level: z.enum(['A1.2', 'A2.1', 'A2.2', 'B1']),
  place: Place,
  setting: Line,
  /** Who the learner is. */
  you: Line,
  who: z.strictObject({ name: z.string(), role: z.string(), voice: z.enum(['female', 'male']) }),
  /** They say "u" to each other. */
  formal: z.boolean(),
  /** On the phone, so they are not in one place. */
  phone: z.boolean().optional(),
  start: z.string(),
  turns: z.record(z.string(), Turn),
});
export const TalkFile = z.array(Talk).min(1);

export type Reply = z.infer<typeof Reply>;
export type Turn = z.infer<typeof Turn>;
export type Talk = z.infer<typeof Talk>;

/** From easy to harder. Checked by content:check and the tests, so parsing here is light. */
export const TALKS = raw as unknown as Talk[];

/** Said when an answer was not understood. */
export const SORRY = { formal: 'Sorry, ik begrijp u niet helemaal. Wat bedoelt u?', informal: 'Sorry, ik begrijp je niet helemaal. Wat bedoel je?' } as const;
export const sorryOf = (t: Pick<Talk, 'formal'>) => (t.formal ? SORRY.formal : SORRY.informal);

/** Everything the other person can say, and the sentences to learn from that have no name in them. */
export const talkLines = (t: Talk): SpokenLine[] => [
  ...[...Object.values(t.turns).map((x) => x.nl), sorryOf(t)].map((text) => ({ text, speaker: t.who.name, voice: t.who.voice })),
  ...Object.values(t.turns).flatMap((x) => (x.replies ?? []).flatMap((r) => r.say.filter((s) => !s.includes('{me}')).map((text) => ({ text })))),
];
