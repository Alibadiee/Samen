import type { Exercise } from '../content/schema';
import { SEPARABLE_PREFIXES } from './checker';

/** What to say about one verb form: a push that does not give it away, and the same after the answer is known. */
export interface VerbRule {
  hint: string;
  why: string;
}
const same = (text: string): VerbRule => ({ hint: text, why: text });

/** Verbs whose present does not follow the pattern. */
const PRESENT: Record<string, string> = {
  zijn: 'ik ben, jij bent, hij is, wij zijn',
  hebben: 'ik heb, jij hebt, hij heeft, wij hebben',
  kunnen: 'ik kan, jij kunt or kan, hij kan, wij kunnen',
  mogen: 'ik mag, jij mag, hij mag, wij mogen',
  willen: 'ik wil, jij wilt or wil, hij wil, wij willen',
  zullen: 'ik zal, jij zult or zal, hij zal, wij zullen',
};
const PAST: Record<string, string> = {
  zijn: 'was for one, waren for more',
  hebben: 'had for one, hadden for more',
  kunnen: 'kon, konden',
  mogen: 'mocht, mochten',
  willen: 'wilde or wou, wilden',
  worden: 'werd, werden',
};
const NO_GE = /^(be|er|ge|her|ont|ver)/;
const LONG = /(aa|ee|oo|uu)/;

/** The verb without its ending, in the spellings it can have: lezen gives lees and les, spellen gives spel. */
function stems(verb: string): string[] {
  if (/[^aeiou](aan|oen|ien)$/.test(verb) && !/(dien|zoen|groen)$/.test(verb)) return [verb.slice(0, -1), verb.slice(0, -1).replace(/aa$/, 'a')];
  const bare = verb.replace(/en$/, '').replace(/v$/, 'f').replace(/z$/, 's');
  const single = bare.replace(/([bcdfgklmnprst])\1$/, '$1');
  return single !== bare ? [single] : [bare, bare.replace(/([^aeiou]|^)([aeou])([bcdfgklmnprst])$/, '$1$2$2$3')];
}

/** What happens to the spelling when the ending goes. */
function spelling(verb: string, form: string): string {
  const long = LONG.test(form) && !LONG.test(verb.replace(/n$/, ''));
  const last = /zen$/.test(verb) ? 'z becomes an s' : /ven$/.test(verb) ? 'v becomes an f' : '';
  if (long) return ` The sound stays long, so its letter is written twice${last && `, and the ${last}`}.`;
  if (last) return ` The ${last}.`;
  const twice = /([bdfgklmnprst])\1en$/.exec(verb);
  return twice && !form.includes(twice[1]! + twice[1]!) ? ` One ${twice[1]} is enough at the end.` : '';
}

/** The verb without a part that can stand apart, and that part. */
function apart(verb: string, form: string): { core: string; part: string } {
  const part = SEPARABLE_PREFIXES.find((p) => verb.startsWith(p) && verb.length > p.length + 3 && !form.startsWith(verb.slice(0, p.length + 1)));
  return part ? { core: verb.slice(part.length), part } : { core: verb, part: '' };
}

function present(verb: string, form: string, sentence: string, subject: string, order: boolean): VerbRule | null {
  const { core, part } = apart(verb, form);
  if (order && core === 'zijn') return { hint: '“zijn” has a word of its own for this. It is not “ben” or “is”.', why: 'To tell someone how to be, “zijn” has a word of its own: wees.' };
  const table = PRESENT[core];
  if (table) return { hint: `“${core}” has forms of its own. Say them in a row: ik, jij, hij, wij …`, why: `“${core}” has forms of its own: ${table}.` };
  const end = part ? ` “${part}” stands at the end.` : '';
  if (form === core) return same(`With wij, jullie, zij (they) and more than one thing, the verb stays whole.${end}`);
  const stem = stems(core).find((s) => form === s || form === `${s}t`);
  if (!stem) return null;
  const without = /en$/.test(core) && !/(oen|ien)$/.test(core) ? '-en' : '-n';
  const more = spelling(core, form) + end;
  if (order) return same(`To tell a friend to do something, use only the stem: the verb without ${without}.${more}`);
  if (/^ik\b/i.test(subject)) return same(`With ik you need only the stem: the verb without ${without}.${more}`);
  if (/___\s+(je|jij)\b/i.test(sentence) && form === stem) return same(`When je or jij comes after the verb, there is no -t: only the stem.${more}`);
  if (form === stem && /t$/.test(stem)) return same(`With jij, u, hij and zij (she) the stem gets a -t, but this stem already ends in one.${more}`);
  if (form === `${stem}t`) return same(`With jij, u, hij, zij (she) or one thing: the stem and a -t.${more}`);
  return null;
}

/** -t or -d, -te or -de: the whole verb decides, also where its stem is written with an s or an f. */
const ending = (verb: string, hard: string, soft: string) => {
  const voiced = /([vz])en$/.exec(verb)?.[1];
  return voiced ? `The whole verb has a ${voiced}, so it gets -${soft}, although you write ${voiced === 'v' ? 'an f' : 'an s'}.` : `After t, k, f, s, ch or p comes -${hard}, and otherwise -${soft}.`;
};

/** The past form after hebben or zijn. */
function participle(verb: string, form: string): VerbRule | null {
  if (verb.includes(' ')) return same('With a second verb there is no form with ge-: both verbs stay whole.');
  const part = SEPARABLE_PREFIXES.find((p) => verb.startsWith(p) && form.startsWith(p) && verb.length > p.length + 3);
  const core = part ? verb.slice(part.length) : verb;
  const rest = part ? form.slice(part.length) : form;
  const without = NO_GE.test(core) && !(core.startsWith('ge') ? rest.startsWith('gege') : rest.startsWith('ge'));
  const ge = !part && without ? 'Verbs with be-, er-, ge-, her-, ont- and ver- get no extra ge-.' : part ? `The ge- comes after “${part}”.` : '';
  const bare = without ? rest : rest.replace(/^ge/, '');
  if (part && !rest.startsWith('ge')) return null;
  const weak = stems(core).some((s) => bare === s || bare === `${s}t` || bare === `${s}d`);
  if (weak) return same(`${ge || 'It starts with ge-.'} ${ending(core, 't', 'd')}`);
  if (/(en|aan)$/.test(rest)) return same(`${ge || 'It starts with ge-.'} This verb is irregular and ends in ${/aan$/.test(rest) ? '-aan' : '-en'}, often with another vowel.`);
  return same(`${ge ? `${ge} ` : ''}This verb is irregular: learn it as one word.`);
}

function past(verb: string, form: string): VerbRule | null {
  const { core, part } = apart(verb, form);
  const table = PAST[core];
  if (table) return { hint: `“${core}” has past forms of its own. Is it about one or more?`, why: `“${core}” has past forms of its own: ${table}.` };
  const end = part ? ` “${part}” stands at the end.` : '';
  const weak = /^(.+?)(te|de|ten|den)$/.exec(form);
  if (weak && stems(core).some((s) => s === weak[1])) return same(`Start from the stem. ${ending(core, 'te', 'de')}${/n$/.test(form) ? ' With more than one person an -n is added.' : ''}${end}`);
  if (/cht(en)?$/.test(form)) return same(`This verb is irregular: learn it as one word.${end}`);
  return same(`This verb is irregular: another vowel, and no -de or -te.${/en$/.test(form) ? ' With more than one person it ends in -en.' : ''}${end}`);
}

const PERFECT = new Set(['perfect', 'pluperfect']);

/**
 * The rule behind the verb form that an exercise asks for; null where the general marking says more.
 * `given` is what was typed, in an exercise with gaps that of the first one.
 */
export function verbRule(e: Exercise, given: string): VerbRule | null {
  const words = (s: string) => s.toLowerCase().split(/\s+/).filter((w) => w && w !== '...');
  const mine = new Set(words(given));
  if (e.kind === 'conjugate') {
    const verb = e.verb.replace(/^zich /, '');
    const answer = words(e.answers[0]!);
    const sentence = e.sentence ?? '';
    if (/passive/.test(sentence)) return null;
    if (PERFECT.has(e.tense)) {
      const form = verb.includes(' ') ? answer.slice(-2).join(' ') : answer.at(-1)!;
      // Only the helper was wrong: that has its own explanation.
      return words(form).every((w) => mine.has(w)) ? null : participle(verb, form);
    }
    const form = answer[0]!;
    if (mine.has(form)) return null;
    if (e.tense === 'present') return present(verb, form, sentence, e.subject, e.subject.startsWith('imperative'));
    return e.tense === 'imperfect' ? past(verb, form) : null;
  }
  if (e.kind !== 'gapFill') return null;
  const verb = /\(([a-z]+n)\)/.exec(e.text)?.[1];
  const form = e.gaps[0]?.[0]?.toLowerCase();
  if (!verb || !form || form.includes(' ')) return null;
  if (words(given).includes(form)) return null;
  const has = (...t: string[]) => e.tags.some((x) => t.includes(x));
  if (SEPARABLE_PREFIXES.includes(form)) return same('The first part of this verb stands apart, at the end of the sentence.');
  if (has('participle', 'perfectHebben', 'perfectZijn', 'pluperfect') || SEPARABLE_PREFIXES.some((p) => verb.startsWith(p) && form.startsWith(`${p}ge`))) return participle(verb, form);
  if (has('imperfect')) return past(verb, form);
  if (!has('presentTense', 'separable', 'inversion', 'imperative') || has('modalInf', 'omTe')) return null;
  if (form === verb && !/\b(wij|we|jullie|zij)\b/i.test(e.text)) return same('There is already another verb, so this one stays whole.');
  const ik = /\bik\s+___|___\s+ik\b/i.test(e.text);
  return present(verb, form, e.text, ik ? 'ik' : '', has('imperative'));
}
