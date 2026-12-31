import raw from '../../content/phrases.json';
import type { LexemeEntry } from './schema';

/**
 * Everyday phrases for real conversations. They stand outside the 32 units, so everyone gets a few each evening wherever
 * they are in the course. Their cards use this unit id, which no unit file has.
 */
export const PHRASE_UNIT = 'u00';

export interface PhraseTheme {
  title: string;
  phrases: LexemeEntry[];
}

export const PHRASE_THEMES = raw as PhraseTheme[];
/** In teaching order. */
export const PHRASES: readonly LexemeEntry[] = PHRASE_THEMES.flatMap((t) => t.phrases);
export const phraseId = (l: LexemeEntry) => `w:${PHRASE_UNIT}:${l.id}`;
