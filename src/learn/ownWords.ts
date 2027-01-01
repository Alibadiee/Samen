import { CHAPTERS } from '../content/book';
import { UNITS } from '../content/load';
import { PHRASES } from '../content/phrases';
import type { LexemeEntry } from '../content/schema';
import { STORIES } from '../content/stories';
import { tokenize } from '../content/text';
import type { PayloadOf } from '../core/events';

/**
 * Words the learner brings in from outside: heard at work, read on a letter. They are cards like all others, under a unit
 * number that no house has.
 */
export const OWN_UNIT = 'u99';
export type OwnWord = Omit<PayloadOf<'ownWord'>, 'on'>;
export const ownId = (id: string) => `w:${OWN_UNIT}:${id}`;

interface Sentence {
  nl: string;
  en: string;
}
let all: { s: Sentence; words: string[] }[] | undefined;

/** Sentences of the course with this word in them, the shortest first. */
export function sentencesWith(nl: string, max = 2): Sentence[] {
  const want = tokenize(nl).join(' ');
  if (!want) return [];
  all ??= [
    ...UNITS.flatMap((u) => [...u.lexicon.flatMap((l) => [l.example, ...(l.more ?? [])]), ...u.dialogue.lines, ...u.grammar.flatMap((g) => g.examples)]),
    ...PHRASES.map((l) => l.example),
    ...STORIES.flatMap((s) => s.lines),
    ...CHAPTERS.flatMap((c) => c.text.flat()),
  ].map(({ nl: text, en }) => ({ s: { nl: text, en }, words: tokenize(text) }));
  return all
    .filter((x) => ` ${x.words.join(' ')} `.includes(` ${want} `) && x.words.length > tokenize(nl).length)
    .sort((a, b) => a.words.length - b.words.length)
    .slice(0, max)
    .map((x) => x.s);
}

/** "het huis" is het and huis. */
export function splitArticle(typed: string): { lemma: string; article?: 'de' | 'het' } {
  const m = /^(de|het)\s+(\S.*)$/i.exec(typed.trim());
  return m ? { article: m[1]!.toLowerCase() as 'de' | 'het', lemma: m[2]! } : { lemma: typed.trim() };
}

function lexeme(w: OwnWord): LexemeEntry {
  const label = w.article ? `${w.article} ${w.nl}` : w.nl;
  const found = [...(w.example ? [w.example] : []), ...sentencesWith(w.nl)];
  const [example = { nl: label, en: w.en }, ...more] = found;
  return { id: w.id, lemma: w.nl, pos: w.article ? 'noun' : w.nl.includes(' ') ? 'phrase' : /^to /.test(w.en) ? 'verb' : 'adj', ...(w.article && { article: w.article }), en: w.en, example, ...(more.length && { more }) };
}

/** Made once for each word: ids are random, so words of two learners on one computer never meet. */
const made = new Map<string, { from: string; l: LexemeEntry }>();
/** Cards are looked up by their id alone; this makes the learner's own ones known. Called whenever a learner's state is read. */
export function rememberOwn(words: Readonly<Record<string, OwnWord>>): void {
  for (const w of Object.values(words)) {
    const from = JSON.stringify(w);
    if (made.get(w.id)?.from !== from) made.set(w.id, { from, l: lexeme(w) });
  }
}
export const ownLexeme = (id: string): LexemeEntry | undefined => made.get(id)?.l;
