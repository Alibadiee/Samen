import { lemmaLabel } from '../content/spoken';
import type { LexemeEntry, Unit } from '../content/schema';
import { CORE_GLOSSES } from '../content/coreGlosses';

/** Look up a Dutch word as it stands in a sentence: "huizen" finds "het huis", "belde" finds "bellen". */

export interface Gloss {
  label: string;
  en: string;
  /** The course word, when it is one. Words every learner starts with have none. */
  word?: { unitId: string; lexeme: LexemeEntry };
}
export type Glossary = ReadonlyMap<string, Gloss>;

const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").trim();
const VOWEL = 'aeiou';

/** -en taken off, with Dutch spelling put right: maken gives maak, bellen gives bel, reizen gives reis. */
export function verbStem(infinitive: string): string {
  if (!infinitive.endsWith('en')) return infinitive.replace(/n$/, '');
  let s = infinitive.slice(0, -2);
  const [a, b, c] = [s.at(-3) ?? '', s.at(-2) ?? '', s.at(-1) ?? ''];
  if (b === c && !VOWEL.includes(c)) s = s.slice(0, -1);
  // One stressed open syllable (ma-ken): the vowel doubles. Unstressed endings (openen, wandelen) stay.
  else if (!VOWEL.includes(c) && 'aou'.includes(b) && (a === '' || !VOWEL.includes(a))) s = s.slice(0, -1) + b + c;
  else if (!VOWEL.includes(c) && b === 'e' && (a === '' || !VOWEL.includes(a)) && ![...s.slice(0, -2)].some((x) => VOWEL.includes(x))) s = s.slice(0, -1) + 'e' + c;
  return s.replace(/v$/, 'f').replace(/z$/, 's');
}

/** The form an adjective takes before a noun: groot gives grote, lief gives lieve. */
export function inflectedAdjective(adj: string): string {
  if (adj.endsWith('e') || adj.endsWith('en')) return adj;
  const m = /^(.*[^aeiou])?([aeiou])\2([^aeiou])$/.exec(adj);
  if (m) return `${m[1] ?? ''}${m[2]}${m[3]!.replace('f', 'v').replace('s', 'z')}e`;
  if (/^[^aeiou]*[aeiou][^aeiouwxy]$/.test(adj)) return `${adj}${adj.at(-1)}e`;
  return `${adj.replace(/([aeiou]{2})f$/, '$1v').replace(/([aeiou]{2})s$/, '$1z')}e`;
}

function formsOf(l: LexemeEntry): string[] {
  const out = [l.lemma];
  if (l.plural) out.push(l.plural);
  if (l.pos === 'adj') out.push(inflectedAdjective(l.lemma), `${l.lemma}er`, `${inflectedAdjective(l.lemma)}r`, `${l.lemma}st`, `${l.lemma}ste`);
  if (l.pos === 'noun') out.push(`${l.lemma}je`, `${l.lemma}tje`);
  if (l.verb) {
    const prefix = l.verb.separablePrefix ?? '';
    const base = l.lemma.startsWith(prefix) ? l.lemma.slice(prefix.length) : l.lemma;
    out.push(prefix + verbStem(base), l.verb.participle);
    for (const f of [l.verb.present3, l.verb.pastSg, l.verb.pastPl]) {
      const first = f.split(' ')[0]!;
      // "belt op" also stands in a clause end as "opbelt".
      out.push(f, prefix ? prefix + first : first);
    }
    if (prefix) out.push(`${prefix}te${base}`);
  }
  return out.map(norm);
}

/** Earlier units win, so a word means what it meant when it was first taught. */
export function buildGlossary(units: readonly Unit[]): Glossary {
  const map = new Map<string, Gloss>();
  const add = (form: string, g: Gloss) => {
    if (form && !map.has(form)) map.set(form, g);
  };
  for (const [form, en] of Object.entries(CORE_GLOSSES)) add(form, { label: form, en });
  const entries = units.flatMap((u) => u.lexicon.map((lexeme) => ({ unitId: u.id, lexeme })));
  // Exact words before worked-out forms, so "was" as a noun never hides behind a verb form.
  for (const word of entries) add(norm(word.lexeme.lemma), { label: lemmaLabel(word.lexeme), en: word.lexeme.en, word });
  for (const word of entries) for (const f of formsOf(word.lexeme)) add(f, { label: lemmaLabel(word.lexeme), en: word.lexeme.en, word });
  return map;
}

const cache = new WeakMap<object, Glossary>();
/** The same, made once for a course. */
export function glossaryFor(units: readonly Unit[]): Glossary {
  let g = cache.get(units);
  if (!g) cache.set(units, (g = buildGlossary(units)));
  return g;
}

export interface TextPart {
  text: string;
  /** Set on words, so punctuation and spaces stay plain. */
  isWord: boolean;
}

export function splitWords(text: string): TextPart[] {
  return text
    .split(/([\p{L}\d](?:[\p{L}\d'’-]*[\p{L}\d])?)/u)
    .filter(Boolean)
    .map((t) => ({ text: t, isWord: /[\p{L}]/u.test(t) }));
}

export function lookUp(g: Glossary, word: string): Gloss | undefined {
  const w = norm(word);
  return g.get(w) ?? g.get(w.replace(/('s|s)$/, ''));
}
