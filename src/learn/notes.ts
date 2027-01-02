import { CORE_WORDS } from '../content/coreWords';
import type { Unit } from '../content/schema';
import { glossaryFor, lookUp, splitWords } from './glossary';

export const NOTE_MAX = 280;
const CORE = new Set<string>(CORE_WORDS);

/**
 * Words of a note that the course does not know, to look at once more. Not mistakes: a name or a rare word is fine, so words
 * with a capital inside a sentence are left alone.
 */
export function unknownWords(units: readonly Unit[], text: string): string[] {
  const g = glossaryFor(units);
  const out = new Set<string>();
  let starts = true;
  for (const p of splitWords(text)) {
    if (!p.isWord) {
      if (/[.!?\n]/.test(p.text)) starts = true;
      continue;
    }
    const name = !starts && /^\p{Lu}/u.test(p.text);
    starts = false;
    const w = p.text.toLowerCase();
    if (!name && !CORE.has(w) && !lookUp(g, w)) out.add(p.text);
  }
  return [...out];
}
