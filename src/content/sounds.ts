import { z } from 'zod';
import raw from '../../content/sounds.json';
import { seededShuffle } from '../learn/coop';
import type { SpokenLine } from './spoken';

/** The sounds that are hard for Persian speakers. Every word is one the course has recorded, so many voices say them. */
const Text = z.string().min(1).max(260);
const Group = z.strictObject({ sound: Text, how: Text, /** The letters that make the sound stand between stars. */ words: z.array(z.string().regex(/\*[^*]+\*/)).min(4).max(8) });
export const Sound = z.strictObject({ id: z.string().regex(/^[a-z-]+$/), title: Text, level: Text, fa: Text, groups: z.array(Group).min(1).max(3) });
export const SoundFile = z.array(Sound).min(1);
export type Sound = z.infer<typeof Sound>;

export const SOUNDS = raw as unknown as Sound[];
export const bare = (word: string) => word.replaceAll('*', '');

/** Which sound is it? Eight words, as many of each sound as can be, in a new order every time. */
export function rounds(s: Sound, seed: string, n = 8): { word: string; group: number }[] {
  if (s.groups.length < 2) return [];
  const each = s.groups.map((g, group) => seededShuffle([...g.words], `${seed}${group}`).slice(0, Math.ceil(n / s.groups.length)).map((word) => ({ word, group })));
  return seededShuffle(each.flat(), seed).slice(0, n);
}

/** What is said after the voice at the end: a few of each sound, by turns. */
export const toSay = (s: Sound): string[] => [0, 1, 2, 3, 4, 5].flatMap((i) => s.groups.map((g) => g.words[i]).filter((w) => w !== undefined)).slice(0, 6);

export const soundLines = (s: Sound): SpokenLine[] => s.groups.flatMap((g) => g.words.map((w) => ({ text: bare(w) })));
