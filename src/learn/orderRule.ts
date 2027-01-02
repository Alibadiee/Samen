import type { Unit } from '../content/schema';
import type { GrammarTag } from '../content/taxonomy';
import { verbForms, WHEN } from './proofread';

export interface OrderRule {
  /** Where to look, without the answer. */
  hint: string;
  why: string;
  /** Empty when only two words changed places and no rule of grammar is behind it. */
  tags: GrammarTag[];
}

const set = (s: string) => new Set(s.split(' '));
const DET = set('de een mijn jouw onze hun uw geen elke iedere deze');
/** These stand alone too: "het regent", "ik zie je". */
const MAYBE_DET = set('het dit dat die zijn haar ons je jullie');
const PREPOSITION = set('aan achter bij binnen door in langs met na naar naast om onder op over per sinds tegen tot tussen uit van vanaf voor zonder');
const SUBJECT = set('ik je jij u hij zij ze het wij we jullie er');
const SUB = set('dat of als omdat toen wanneer hoewel terwijl voordat nadat zodat sinds totdat zodra indien doordat mits tenzij');
const ASK = set('wat waar wanneer wie hoe hoeveel waarom welke welk');
/** Hoe laat, welke bus: two words before the verb. */
const HOW = set('hoe hoeveel welke welk');
/** These can be the person or the thing: “De docent heeft het”. */
const EITHER = set('het er u je ze jullie');
const SMALL = set('me mij je jou hem haar ons zich er u het');
const PREFIX = set('aan af bij binnen door in langs mee na om onder op over samen terug thuis toe uit vast voor voorbij weg');
const MODAL = set('wil wilt willen kan kun kunt kunnen moet moeten mag mogen zal zul zult zullen zou zouden ga gaat gaan hoef hoeft hoeven wilde kon moest mocht');

const HELPER = set('ben bent is zijn was waren heb hebt heeft hebben had hadden word wordt worden werd werden');

const words = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/[.,?!;:"“”]/g, ' ').split(/\s+/).filter(Boolean);
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((w, i) => w === b[i]);

/**
 * What is wrong with the order when all the words are right; null when they are not. It names the two or three words it is
 * about, so that it is never a rule that the sentence already keeps.
 */
export function orderRule(given: string, answer: string, units: readonly Unit[]): OrderRule | null {
  const G = words(given);
  const R = words(answer);
  if (same(G, R) || !same([...G].sort(), [...R].sort())) return null;
  const { finite, closing, nouns } = verbForms(units);
  const raw = answer.trim().split(/\s+/);
  const q = (...w: string[]) => `“${w.map((x) => raw.find((y) => words(y)[0] === x && y !== raw[0]) ?? x).join(' ').replace(/[.,?!]/g, '')}”`;
  const p = R.findIndex((w, i) => w !== G[i]);
  const kept = (i: number) => G.some((w, j) => w === R[i] && G[j + 1] === R[i + 1]);
  const comma = raw.findIndex((w) => w.endsWith(',')) + 1;
  const question = /\?$/.test(answer.trim());

  // Two words that belong together.
  const noun = (i: number) => nouns.has(R[i] ?? '') || (nouns.has(R[i + 1] ?? '') && [i, i + 1].every((x) => !finite.has(R[x]!) && !SUBJECT.has(R[x]!) && !PREPOSITION.has(R[x]!)));
  const det = (i: number) => DET.has(R[i]!) || (MAYBE_DET.has(R[i]!) && noun(i + 1) && !(R[i] === 'dat' && i > 0));
  for (let i = 0; i < R.length - 1; i++) {
    const pair = det(i) || R[i] === 'te' || (PREPOSITION.has(R[i]!) && (det(i + 1) || nouns.has(R[i + 1]!)));
    if (pair && i + 1 !== comma && (R[i] === 'te' || !finite.has(R[i + 1]!)) && !kept(i)) return { hint: `Which word comes right after ${q(R[i]!)}?`, why: `${q(R[i]!)} comes right before ${q(R[i + 1]!)}: ${q(R[i]!, R[i + 1]!)}.`, tags: [] };
  }

  const clauseFirst = SUB.has(R[0]!) && comma > 0 && finite.has(R[comma] ?? '');
  const isVerb = (i: number) => finite.has(R[i]!) && !(i > 0 && nouns.has(R[i]!) && (det(i - 1) || PREPOSITION.has(R[i - 1]!))) && !(R[i] === 'zijn' && det(i));
  const v = clauseFirst ? comma : isVerb(0) && (question || SUBJECT.has(R[1]!) || !R.some((w, i) => i > 0 && i < 3 && isVerb(i))) ? 0 : HOW.has(R[0]!) && isVerb(2) ? 2 : R.findIndex((_, i) => i > 0 && isVerb(i));
  const first = clauseFirst ? `the part with “${R[0]}”` : q(...R.slice(0, v));
  const person = SUBJECT.has(R[v + 1] ?? '') && (v === 0 || (!SUBJECT.has(R[0]!) && (!EITHER.has(R[v + 1]!) || question || clauseFirst || PREPOSITION.has(R[0]!) || WHEN.has(R[0]!)))) ? R[v + 1]! : '';
  if (v >= 0 && p <= v && G[v] !== R[v] && p >= (clauseFirst ? comma : 0)) {
    if (v === 0) return question ? { hint: 'Which word starts a question without a question word?', why: `This question has no question word, so it starts with the verb: ${q(R[0]!)}.`, tags: ['questions', 'v2'] } : { hint: 'Which word starts an instruction?', why: `An instruction starts with the verb: ${q(R[0]!)}.`, tags: ['imperative'] };
    if (ASK.has(R[0]!) && question) return { hint: `What comes right after ${first}?`, why: `After ${first} the verb comes next: ${q(R[v]!)}.`, tags: ['questions', 'v2'] };
    if (person) return { hint: `The sentence starts with ${first}. What comes next?`, why: `The sentence starts with ${first}, so the verb comes next and then ${q(person)}: ${q(R[v]!, person)}.`, tags: ['inversion', 'v2'] };
    if (p === v) return { hint: 'Look at the verb. Which place does it take?', why: `The verb is the second part of the sentence: ${q(R[v]!)} comes right after ${first}.`, tags: ['v2'] };
  }
  if (person && p === v + 1) return { hint: `Who is it about? Look at what comes right after ${q(R[v]!)}.`, why: `${q(person)} comes right after the verb${question ? ' in a question' : v === 0 ? '' : ` here, because the sentence starts with ${first}`}: ${q(R[v]!, person)}.`, tags: question ? ['questions', 'inversion'] : ['inversion', 'v2'] };

  // The verb at the end of a part with omdat, dat, als …
  const s = R.findIndex((w, i) => SUB.has(w) && !(w === 'sinds' && nouns.has(R[i + 1] ?? '')) && (i === 0 ? clauseFirst : R.slice(i).some((x) => finite.has(x))));
  if (s >= 0 && p > s) {
    const end = clauseFirst ? comma : R.length;
    const last = R[end - 1]!;
    if (p < end && G[end - 1] !== last && (finite.has(last) || closing.has(last))) return { hint: `After ${q(R[s]!)} the verb does not take its usual place.`, why: `In the part with ${q(R[s]!)} the verb waits until the end: ${q(last)}.`, tags: R[s] === 'omdat' ? ['omdatWant', 'verbFinal'] : ['verbFinal', 'subordinators'] };
  }

  const last = R.at(-1)!;
  if (G.at(-1) !== last && s < 0 && p > v) {
    if (R.length > 3 && PREFIX.has(last) && R[0] !== 'waar' && !R.includes('er') && !MODAL.has(R[v] ?? '')) return { hint: `The verb has two parts here. Where does the small one go?`, why: `${q(last)} belongs to the verb and goes to the end.`, tags: ['separable'] };
    const other = MODAL.has(R[v] ?? '');
    if (closing.has(last) && v >= 0) return { hint: 'There are two verbs. Where does the second one go?', why: `${q(R[v]!)} has its own place, and the other verb goes to the end: ${q(last)}.`, tags: other ? ['modalInf'] : HELPER.has(R[v]!) ? ['participle'] : [] };
  }
  const no = R.findIndex((w) => w === 'niet');
  if (no >= 0 && (R[p] === 'niet' || G[p] === 'niet')) return no === R.length - 1 ? { hint: 'Look at “niet”. Which place does it take?', why: '“niet” goes to the end here.', tags: ['negationPosition'] } : { hint: 'Look at “niet”. Which word does it belong to?', why: `“niet” comes right before ${q(R[no + 1]!)}.`, tags: ['negationPosition'] };
  if (p > 0 && SMALL.has(R[p]!)) return { hint: `Look at the small word ${q(R[p]!)}. Does it come early or late?`, why: `A small word like ${q(R[p]!)} comes early: right after ${q(R[p - 1]!)}.`, tags: [] };
  return p === 0 ? { hint: 'It starts with another word. Which one?', why: `It starts with ${q(R[0]!)}.`, tags: [] } : { hint: `It is right up to ${q(...R.slice(Math.max(0, p - 2), p))}. What comes next?`, why: `After ${q(R[p - 1]!)} comes ${q(R[p]!)}.`, tags: [] };
}
