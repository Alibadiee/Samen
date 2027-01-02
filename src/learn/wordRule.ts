import type { Unit } from '../content/schema';
import type { CheckIssue } from './checker';
import { glossaryFor, lookUp } from './glossary';
import { verbForms } from './proofread';

const words = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/[.,?!;:"“”]/g, ' ').split(/\s+/).filter(Boolean);
const PERSON = new Set('ik jij je u hij zij ze wij we jullie'.split(' '));

/** “hier” has a long note in the glossary; one or two meanings are enough beside a mistake. */
const short = (en: string) => en.replace(/\s*\([^)]*\)/g, '').split(/[;,]/)[0]!.trim();

/**
 * Makes the explanation of a wrong word say what it is about: the noun behind de or het, the person behind a verb form, the
 * meaning of two words that were mixed up. It also takes back a rule that cannot be true, because the word is no verb or no
 * adjective.
 */
export function wordRule(issue: CheckIssue, answer: string, units: readonly Unit[]): CheckIssue {
  const { given, expected } = issue;
  if (issue.kind !== 'form' || !given || !expected) return issue;
  const R = words(answer);
  const at = R.indexOf(expected);
  const { finite, closing, nouns, gender, plural, adj, spelled } = verbForms(units);
  const say = (message: string, tags = issue.tags): CheckIssue => ({ ...issue, message, tags });
  const spelling = () => say(`Spelling: "${expected}".`, ['spelling']);

  if (issue.tags[0] === 'article' && /^(de|het)$/.test(expected) && /^(de|het)$/.test(given)) {
    const noun = R.slice(at + 1, at + 4).find((w) => gender.has(w) || plural.has(w));
    if (!noun && nouns.has(R[at + 1]!)) return issue;
    if (!noun || (finite.has(R[at + 1]!) && gender.get(R[at + 1]!) !== expected)) return expected === 'het' && (at === 0 || finite.has(R[at - 1]!) || finite.has(R[at + 1] ?? '')) ? say('“het” means “it” here.', ['pronouns']) : issue;
    const own = gender.get(noun);
    if (!own) return expected === 'de' ? say(`“${noun}” is more than one, and then it is always de.`) : issue;
    if (own !== expected) return issue;
    return say(/je$/.test(noun) && own === 'het' ? `“${noun}” ends in -je, and those words are always het-words.` : `“${noun}” is a ${own}-word. Learn them together: “${own} ${noun}”.`);
  }
  // Rules that were guessed from the letters alone and do not hold for this word.
  const part = given.startsWith(expected) || expected.startsWith(given);
  const isAdj = adj.has(expected) || adj.has(given) || (spelled.has(expected) && spelled.has(given) && !finite.has(expected) && !gender.has(expected));
  if (
    (/agrees with the subject|simple past/i.test(issue.message) && !finite.has(expected)) ||
    (/^Plural/.test(issue.message) && (gender.has(expected) || expected.length < 4)) ||
    (/participle/i.test(issue.message) && (plural.has(expected) || finite.has(expected))) ||
    // No Dutch word at all, and only its end is off: a slip of the pen, unless the end is an ending.
    (part && !spelled.has(given) && !/the verb gets a -t|only the stem|ends in -en:|agrees with|^Plural|^Diminutive|with -e:/.test(issue.message) && !(/^Past part/.test(issue.message) && /[td]$/.test(expected) && given.length < expected.length)) ||
    (/with(out)? -e:/.test(issue.message) && !isAdj)
  ) return spelling();
  if (/without -e:/.test(issue.message) && !R.slice(at + 1, at + 3).some((w) => gender.has(w) || plural.has(w))) return say(`“${expected}” has no noun after it here, so it gets no -e.`);
  if (/ends in -en:/.test(issue.message) && closing.has(expected) && ![R[at - 1], R[at + 1]].some((w) => /^(wij|we|jullie|zij|ze)$/.test(w ?? '')) && R.slice(0, at).some((w) => finite.has(w))) return say(`There is another verb already, so this one stays whole: “${expected}”.`, ['modalInf']);
  if (/agrees with the subject/.test(issue.message)) {
    const who = [R[at - 1], R[at + 1]].find((w) => w && PERSON.has(w));
    return who ? say(`With “${who}” it is “${expected}”.`) : issue;
  }
  if (/the verb gets a -t|only the stem|ends in -en:/.test(issue.message) && (!finite.has(expected) || /^hoe$/.test(R[at - 1] ?? ''))) return spelling();
  if (/ instead of "/.test(issue.message)) {
    const g = glossaryFor(units);
    const [a, b] = [lookUp(g, given), lookUp(g, expected)].map((x) => x && short(x.en));
    if (b === expected) return issue;
    if (b && a && a !== b) return say(`“${given}” means “${a}”, and “${expected}” means “${b}”.`);
    if (b && !a) return say(`“${expected}” means “${b}”.`);
  }
  return issue;
}
