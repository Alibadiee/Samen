import { z } from 'zod';
import raw from '../../content/book.json';
import { Item, Mood, Place, Pose } from './stories';
import type { SpokenLine } from './spoken';

/** One long story in short chapters, which get longer and harder on the way from A1.2 to B1. */
const Text = z.string().min(1).max(260);
export const Chapter = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  level: z.enum(['A1.2', 'A2.1', 'A2.2', 'B1']),
  title: Text,
  titleEn: Text,
  place: Place,
  cast: z.array(z.strictObject({ name: z.string(), x: z.number(), pose: Pose, mood: Mood.optional(), hold: Item.optional() })).min(1).max(4),
  /** Paragraphs of sentences. */
  text: z.array(z.array(z.strictObject({ nl: Text, en: Text })).min(1)).min(2),
  /** Words as they stand in this chapter. They come before the course words, whose meaning may be another one. */
  words: z.array(z.strictObject({ nl: z.string(), en: z.string() })),
  questions: z.array(z.strictObject({ id: z.string(), question: z.string(), options: z.array(z.string()).length(3), correct: z.number().int().min(0).max(2), /** The sentences that say it. */ from: z.array(z.number().int().min(0)).min(1).max(4) })).min(2),
});
export const Book = z.array(Chapter).min(1);
export type Chapter = z.infer<typeof Chapter>;

export const BOOK = { title: 'De brief in de fiets', titleEn: 'The letter in the bike', about: 'Negar buys an old blue bike, and something inside it goes tick, tick, tick.' };
/** Checked by content:check and the tests. */
export const CHAPTERS = raw as unknown as Chapter[];

/** People and places in the book that are not in any word list. */
export const BOOK_NAMES = ['Ali', 'Negar', 'Marieke', 'Karin', 'Daan', 'Johanna', 'Willem', 'Smit', 'Eva', 'Kees', 'Bas', 'Piet', 'Boer', 'Bikes', 'Utrecht', 'Texel', 'Helder', 'Den', 'Amersfoort', 'Langestraat', 'Parijs', 'Nederland', 'Tring'];

/** One voice reads the whole book. */
export const NARRATOR = { speaker: 'Verteller', voice: 'female' } as const;
export const chapterLines = (c: Chapter): SpokenLine[] => c.text.flat().map((s) => ({ text: s.nl, ...NARRATOR }));
