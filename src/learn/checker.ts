import { matchAnswer, normalizeAnswer } from '../content/text';
import type { GrammarTag } from '../content/taxonomy';

/**
 * Rule-based Dutch answer checker. It compares a typed answer with the accepted answers, finds what differs,
 * and names the kind of mistake with grammar tags, so weak-point practice and progress reports work without any AI key.
 * It is not a parser: it explains differences from a known right answer. Open writing goes to the AI evaluator.
 */

export type CheckVerdict = 'correct' | 'accentOnly' | 'wrong';

export interface CheckIssue {
  kind: 'wordOrder' | 'form' | 'missing' | 'extra';
  /** The learner's word(s) and the expected word(s), when there is a single pair. */
  given?: string;
  expected?: string;
  tags: GrammarTag[];
  /** One plain-English line for the learner. */
  message: string;
}

export interface CheckResult {
  verdict: CheckVerdict;
  /** The accepted answer closest to what was typed; show this after a mistake. */
  closest: string;
  issues: CheckIssue[];
  /** All tags found, most specific first. */
  tags: GrammarTag[];
  /** The answer is wrong only by a small slip, such as one letter or de for het: shown, but not held against the learner. */
  slip: boolean;
}

/**
 * What the task is testing, because the same letter can be a slip in one task and the whole point in another:
 * nothing about form (dictation, words), the exercise's own tags, or any word form (grammar exercises).
 */
export type Testing = 'nothing' | 'tags' | 'forms';

const ARTICLES = new Set(['de', 'het', 'een']);
const ZIJN_AUX = new Set(['ben', 'bent', 'is', 'zijn', 'was', 'waren', 'zijt']);
const HEBBEN_AUX = new Set(['heb', 'hebt', 'heeft', 'hebben', 'had', 'hadden']);
const WORDEN = new Set(['word', 'wordt', 'worden', 'werd', 'werden']);
const ZULLEN = new Set(['zal', 'zul', 'zult', 'zullen']);
const ZOU = new Set(['zou', 'zouden']);
const MODALS = new Set(['wil', 'wilt', 'willen', 'kan', 'kunt', 'kunnen', 'moet', 'moeten', 'mag', 'mogen', 'hoef', 'hoeft', 'hoeven', 'wou', 'wilde', 'kon', 'moest', 'mocht']);
const POSSESSIVES = new Set(['mijn', 'm\'n', 'jouw', 'je', 'zijn', 'z\'n', 'haar', 'ons', 'onze', 'jullie', 'hun', 'uw']);
const SUBJECT_PRONOUNS = new Set(['ik', 'je', 'jij', 'u', 'hij', 'zij', 'ze', 'het', 'wij', 'we', 'jullie', 'men']);
const OBJECT_PRONOUNS = new Set(['mij', 'me', 'jou', 'je', 'u', 'hem', 'haar', 'het', 'ons', 'jullie', 'hen', 'hun', 'ze']);
const REFLEXIVE = new Set(['me', 'mij', 'je', 'zich', 'ons', 'jullie', 'u', 'mezelf', 'jezelf', 'zichzelf']);
const RELATIVES = new Set(['die', 'dat', 'wie', 'wat', 'waar', 'waarin', 'waarmee', 'waarover', 'waarop', 'waarvan', 'waarnaar']);
const DEMONSTRATIVES = new Set(['deze', 'die', 'dit', 'dat']);
const PREPOSITIONS = new Set([
  'aan', 'achter', 'bij', 'binnen', 'boven', 'buiten', 'door', 'in', 'langs', 'met', 'na', 'naar', 'naast', 'om', 'onder', 'op',
  'over', 'sinds', 'tegen', 'tegenover', 'tot', 'tussen', 'uit', 'van', 'vanaf', 'vanuit', 'voor', 'zonder', 'per', 'rond',
]);
const SUBORDINATORS = new Set([
  'dat', 'of', 'als', 'omdat', 'toen', 'wanneer', 'hoewel', 'terwijl', 'voordat', 'nadat', 'zodat', 'sinds', 'totdat', 'tot', 'zodra', 'indien', 'doordat', 'aangezien', 'mits', 'tenzij', 'alsof',
]);
const COORDINATORS = new Set(['en', 'maar', 'of', 'want', 'dus', 'noch']);
const TIME_SUBORD = new Set(['als', 'wanneer', 'toen']);
const POLITE = new Set(['u', 'uw']);
const INFORMAL = new Set(['je', 'jij', 'jou', 'jouw']);
const NEGATION = new Set(['niet', 'geen']);
const COMPARE = new Set(['als', 'dan']);
const PRONOUNS = new Set([...SUBJECT_PRONOUNS, ...OBJECT_PRONOUNS]);
const PARTICLES = new Set(['even', 'maar', 'toch', 'wel', 'hoor', 'eens', 'nou', 'gewoon', 'ook', 'al']);
export const SEPARABLE_PREFIXES = ['terug', 'samen', 'mee', 'op', 'aan', 'af', 'uit', 'in', 'om', 'over', 'door', 'na', 'toe', 'weg', 'bij', 'thuis', 'binnen', 'buiten', 'voor', 'vast', 'los', 'neer', 'langs', 'tegen', 'schoon', 'klaar'];
const NUMBERS = new Set(['een', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen', 'tien', 'elf', 'twaalf', 'half', 'kwart', 'uur', 'euro', 'cent', 'kilo', 'gram', 'liter', 'meter']);

const WORD_ORDER_TAGS: GrammarTag[] = [
  'v2', 'inversion', 'questions', 'verbFinal', 'separable', 'negationPosition', 'modalInf', 'omdatWant', 'subordinators',
  'relativeClause', 'indirectSpeech', 'conditional', 'timeClauses', 'discourse', 'imperative', 'perfectHebben', 'perfectZijn',
  'teInfinitive', 'omTe', 'gaanFuture', 'pluperfect', 'passive', 'reflexive', 'erPreposition', 'coordinators', 'modalParticles',
];
const VERB_FORM_TAGS: GrammarTag[] = [
  'presentTense', 'zijnHebben', 'perfectHebben', 'perfectZijn', 'participle', 'imperfect', 'pluperfect', 'passive', 'modalInf',
  'gaanFuture', 'zullen', 'conditional', 'imperative', 'separable', 'reflexive', 'teInfinitive', 'omTe', 'politeRegister', 'numbersTime',
];

function tokens(s: string): string[] {
  return normalizeAnswer(s)
    .replace(/[()]/g, ' ')
    .split(' ')
    .filter(Boolean);
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

function tokenDistance(a: string[], b: string[]): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/** Multiset difference: what is in a and not in b. */
function minus(a: string[], b: string[]): string[] {
  const left = new Map<string, number>();
  for (const t of b) left.set(t, (left.get(t) ?? 0) + 1);
  const out: string[] = [];
  for (const t of a) {
    const n = left.get(t) ?? 0;
    if (n > 0) left.set(t, n - 1);
    else out.push(t);
  }
  return out;
}

function stripLast(s: string, ends: string[]): string {
  for (const e of ends) if (s.endsWith(e) && s.length > e.length + 1) return s.slice(0, -e.length);
  return s;
}

/** Loose stem: removes common verb, noun and adjective endings and undoes vowel/consonant doubling. */
function stem(w: string): string {
  let s = w.replace(/^ge/, '');
  s = stripLast(s, ['den', 'ten', 'de', 'te', 'en', 'es', "'s", 's', 'e', 't', 'd', 'n']);
  return s.replace(/([bcdfghjklmnpqrstvwxz])\1$/, '$1').replace(/(aa|ee|oo|uu)([^aeiou]?)$/, (_, v: string, c: string) => v[0] + c).replace(/v$/, 'f').replace(/z$/, 's');
}

function hasPrefix(w: string, prefixes: string[]): string | undefined {
  return prefixes.find((p) => w.startsWith(p) && w.length > p.length + 2);
}

function looksParticiple(w: string): boolean {
  const p = hasPrefix(w, SEPARABLE_PREFIXES);
  const core = p && w.slice(p.length).startsWith('ge') ? w.slice(p.length) : w;
  return /^ge.{2,}(d|t|en)$/.test(core) || /^(be|ver|her|ont|er)[a-z]{2,}(d|t)$/.test(w);
}

/** A long vowel before a consonant that closes the word: woon, maakt. */
const LONG_IN_CLOSED = /(aa|ee|oo|uu)[bcdfghjklmnpqrstvwxz]+$/;

/** Who gets which ending. The regular pattern is named where the word follows it. */
function presentMessage(wrong: string, right: string): string {
  const bare = wrong === `${right}t` || (wrong.endsWith('en') && !/(t|en)$/.test(right));
  if (/en$/.test(right) && right.length > 3) return `With wij, jullie and zij (they) the verb ends in -en: "${right}".`;
  if (right === `${wrong}t` || (wrong.endsWith('en') && /[^aeiou]t$/.test(right) && !MODALS.has(right) && !HEBBEN_AUX.has(right))) return `With jij, u, hij and zij (she) the verb gets a -t: "${right}".`;
  if (bare && !MODALS.has(right) && !HEBBEN_AUX.has(right)) return `With ik there is only the stem, without -t or -en: "${right}".`;
  return `Verb form: "${right}" agrees with the subject.`;
}

/** Classify one wrong word against the expected word. */
function classifyPair(wrong: string, right: string, ctx: Ctx): { tags: GrammarTag[]; message: string } {
  const both = (set: Set<string>) => set.has(wrong) && set.has(right);
  const t = (tags: GrammarTag[], message: string) => ({ tags, message });

  const nominal = ctx.prev !== undefined && NOMINAL_BEFORE.has(ctx.prev) && !(SUBJECT_PRONOUNS.has(ctx.prev) && /(en|t)$/.test(right));
  if (OBJECT_PRONOUNS.has(wrong) && POSSESSIVES.has(right) && !OBJECT_PRONOUNS.has(right)) return t(['possessive'], `Possessive: "${right}", not "${wrong}".`);
  if ((wrong === 'die' || wrong === 'dat') && (right === 'die' || right === 'dat') && ctx.nextRight !== undefined && (SUBJECT_PRONOUNS.has(ctx.nextRight) || ARTICLES.has(ctx.nextRight) || /^[A-Z]/.test(ctx.nextRight))) {
    return t(['relativeClause'], `Relative pronoun: "die" for de-words and plurals, "dat" for het-words: "${right}".`);
  }
  if (/(de|te)$/.test(wrong) && !nominal && right.length < wrong.length && right[0] === wrong[0] && !/(de|te|en|e)$/.test(right) && levenshtein(wrong, right) <= 3) {
    return t(['imperfect'], `Irregular simple past: "${right}".`);
  }
  if (/\d/.test(wrong) && /\d/.test(right)) return t(['numbersTime'], `Check the number or time: "${right}".`);
  if ((NUMBERS.has(wrong) || /^(twintig|dertig|veertig|vijftig|zestig|zeventig|tachtig|negentig|honderd)$/.test(wrong)) && /en(twintig|dertig|veertig|vijftig|zestig|zeventig|tachtig|negentig)$/.test(right)) {
    return t(['numbersTime'], `Dutch says the units first, as one word: "${right}".`);
  }
  const sorted = (w: string) => [...w].sort().join('');
  if (sorted(wrong) === sorted(right) && (looksParticiple(right) || looksParticiple(wrong))) {
    return t(['participle', 'separable'], `Separable verb participle: the ge- goes after the prefix: "${right}".`);
  }
  if (wrong.startsWith('ge') && looksParticiple(right) && !looksParticiple(wrong.slice(2))) return t(['participle'], `Irregular participle: "${right}".`);
  if ((wrong === 'als' || wrong === 'dan') && (right === 'dan' || right === 'als') && ctx.right.some((w) => /er$/.test(w) || w === 'meer' || w === 'minder' || w === 'even' || w === 'zo')) {
    return t(['comparative'], right === 'dan' ? 'After a comparative use "dan": groter dan ik.' : 'Use "als" after even/zo: even groot als ik.');
  }
  if (right === 'of' && (wrong === 'als' || wrong === 'dat' || wrong === 'wanneer')) return t(['indirectSpeech', 'subordinators'], 'A yes/no question inside a sentence starts with "of": Weet je of Daan komt?');
  if (right === 'om' && wrong === 'voor' && ctx.right.includes('te')) return t(['omTe'], 'Purpose is "om … te": om te werken.');
  if (SUBORDINATORS.has(right) && right.startsWith(wrong) && right !== wrong) return t(['subordinators'], `The conjunction is "${right}".`);
  if (REFLEXIVE.has(right) && (right === 'zich' || ctx.has('reflexive')) && (OBJECT_PRONOUNS.has(wrong) || POSSESSIVES.has(wrong) || REFLEXIVE.has(wrong))) {
    return t(['reflexive'], `The reflexive pronoun must match the subject: "${right}".`);
  }
  if ((wrong.startsWith('waar') && right.startsWith('waar')) || (wrong.startsWith('er') && right.startsWith('er') && wrong.length > 3 && right.length > 3)) {
    return t([wrong.startsWith('waar') ? 'relativeClause' : 'erPreposition', 'erPreposition'], `"${right}": met becomes mee, tot becomes toe in these words.`);
  }
  if (wrong === right + 't' && (ctx.nextGiven === 'je' || ctx.nextGiven === 'jij')) {
    return t(['presentTense', 'questions', 'inversion'], `When je/jij comes after the verb, the -t drops: "${right} je".`);
  }
  if (wrong === right + 'de' || wrong === right + 'te') return t(['imperfect'], `"${right}" is irregular: no -de/-te in the simple past.`);
  if (wrong.replace(/d(e|en)$/, 't$1') === right || wrong.replace(/t(e|en)$/, 'd$1') === right) {
    return t(['imperfect'], `Simple past: "${right}". Stems ending in a 't kofschip sound (t, k, f, s, ch, p) take -te, the rest -de.`);
  }
  if (both(ZIJN_AUX)) {
    const past = (w: string) => w === 'was' || w === 'waren';
    if (ctx.right.includes('er')) return t(['erUses', 'presentTense'], `With "er is/er zijn" the verb agrees with what comes after: "${right}".`);
    return t([past(right) || past(wrong) ? 'imperfect' : 'presentTense'], `"${right}" agrees with the subject.`);
  }
  if (OPEN_SYLLABLE.test(wrong) && wrong.replace(/(aa|ee|oo|uu)/, (m) => m[0]!) === right) {
    const tags: GrammarTag[] = ['spelling'];
    if (right.endsWith('en') && (nominal || !ctx.verbContext)) tags.unshift('plural');
    else if (right.endsWith('e') && nominal) tags.unshift('adjEnding');
    return t(tags, `In an open syllable one vowel letter is enough: "${right}".`);
  }
  if (both(ARTICLES)) return t(['article'], `"${right}", not "${wrong}": ${right === 'het' || wrong === 'het' ? 'check whether the noun is a de-word or a het-word' : 'check the article'}.`);
  if (both(NEGATION)) return t(['nietGeen'], `Use "${right}" here: geen goes with a noun without article (or with een), niet with everything else.`);
  if ((ZIJN_AUX.has(wrong) && HEBBEN_AUX.has(right)) || (HEBBEN_AUX.has(wrong) && ZIJN_AUX.has(right))) {
    const tag: GrammarTag = ZIJN_AUX.has(right) ? 'perfectZijn' : 'perfectHebben';
    return t([tag, 'zijnHebben'], ZIJN_AUX.has(right) ? `This verb takes zijn: "${right}", not "${wrong}".` : `This verb takes hebben: "${right}", not "${wrong}".`);
  }
  if ((WORDEN.has(wrong) || WORDEN.has(right)) && (WORDEN.has(wrong) || ZIJN_AUX.has(wrong)) && (WORDEN.has(right) || ZIJN_AUX.has(right))) {
    return t(['passive'], `Passive: "${right}", not "${wrong}".`);
  }
  if ((ZULLEN.has(wrong) && ZULLEN.has(right)) || (ZOU.has(wrong) && ZOU.has(right))) {
    return t([ZOU.has(right) ? 'conditional' : 'zullen', 'presentTense'], `"${right}" agrees with the subject.`);
  }
  if ((ZULLEN.has(wrong) || ZOU.has(wrong)) !== (ZULLEN.has(right) || ZOU.has(right)) && (ZOU.has(wrong) || ZOU.has(right))) {
    return t(['conditional'], `Use "${right}" here.`);
  }
  if ((POLITE.has(wrong) && INFORMAL.has(right)) || (INFORMAL.has(wrong) && POLITE.has(right))) {
    return t(['politeRegister'], POLITE.has(right) ? `Use the polite form "${right}" here.` : `Use the informal "${right}" here.`);
  }
  if (wrong === 'wilt' && right === 'wil') return t(['politeRegister', 'presentTense'], 'With "je" after the verb the t drops: "wil je", but "wilt u".');
  if (both(REFLEXIVE) && (wrong === 'zich' || right === 'zich' || ctx.has('reflexive'))) {
    return t(['reflexive'], `The reflexive pronoun must match the subject: "${right}".`);
  }
  if (both(POSSESSIVES) && !(SUBJECT_PRONOUNS.has(right) && !POSSESSIVES.has(wrong))) {
    if ((wrong === 'ons' && right === 'onze') || (wrong === 'onze' && right === 'ons')) {
      return t(['possessive'], `"onze" for de-words and plurals, "ons" for het-words: "${right}".`);
    }
    if (!(SUBJECT_PRONOUNS.has(wrong) && SUBJECT_PRONOUNS.has(right))) return t(['possessive'], `Possessive: "${right}", not "${wrong}".`);
  }
  if (both(RELATIVES) && (ctx.has('relativeClause') || wrong === 'wie' || right === 'wie' || wrong === 'wat' || right === 'wat' || right.startsWith('waar'))) {
    return t(['relativeClause'], `Relative pronoun: "${right}", not "${wrong}".`);
  }
  if (both(DEMONSTRATIVES)) return t(['demonstrative'], `"${right}": deze/die for de-words, dit/dat for het-words.`);
  if ((wrong === 'omdat' && right === 'want') || (wrong === 'want' && right === 'omdat')) return t(['omdatWant'], `"${right}" here; remember omdat sends the verb to the end, want doesn't.`);
  if (both(SUBORDINATORS) && !both(PREPOSITIONS)) return t([TIME_SUBORD.has(right) && TIME_SUBORD.has(wrong) ? 'timeClauses' : 'subordinators'], `Use "${right}" here.`);
  if (both(COORDINATORS)) return t(['coordinators'], `Use "${right}" here.`);
  if ((wrong.startsWith('er') && wrong.length > 3 && PREPOSITIONS.has(wrong.slice(2))) || (right.startsWith('er') && right.length > 3 && PREPOSITIONS.has(right.slice(2)))) {
    return t(['erPreposition'], `Use "${right}": er plus preposition replaces "it" after a preposition.`);
  }
  if (both(PREPOSITIONS)) return t(['prepositions'], `Preposition: "${right}", not "${wrong}".`);
  if ((SUBJECT_PRONOUNS.has(wrong) || OBJECT_PRONOUNS.has(wrong)) && (SUBJECT_PRONOUNS.has(right) || OBJECT_PRONOUNS.has(right))) {
    return t(['pronouns'], `Pronoun: "${right}", not "${wrong}".`);
  }
  // Only the -t is missing or too many: the present, unless a helper verb asks for a participle.
  const helped = ctx.right.some((w) => HEBBEN_AUX.has(w) || ZIJN_AUX.has(w) || WORDEN.has(w));
  const finite = SUBJECT_PRONOUNS.has(ctx.prev ?? '') || (['presentTense', 'separable', 'inversion', 'v2', 'questions'] as const).some((x) => ctx.has(x));
  if (finite && !helped && !nominal && !ctx.has('participle') && !ctx.has('comparative') && wrong.length > 2 && !NEGATION.has(right) && !PREPOSITIONS.has(right) && (right === `${wrong}t` || wrong === `${right}t`)) {
    return t(['presentTense'], presentMessage(wrong, right));
  }
  if ((wrong === 'meer' || wrong === 'meest' || right === 'meer' || right === 'meest' || /(er|st|ste)$/.test(right) || /(er|st|ste)$/.test(wrong)) && stem(stripLast(wrong, ['ste', 'st', 'er', 'r'])) === stem(stripLast(right, ['ste', 'st', 'er', 'r'])) && wrong !== right && (ctx.has('comparative') || /(st|ste)$/.test(right) || /er$/.test(right))) {
    if (!looksParticiple(right) && !MODALS.has(right)) return t(['comparative'], `Comparative/superlative form: "${right}".`);
  }
  if (/(je|tje|pje|etje)$/.test(right) !== /(je|tje|pje|etje)$/.test(wrong) && (right.startsWith(wrong.slice(0, 3)) || ctx.has('diminutive'))) {
    if (ctx.has('diminutive') || right.endsWith('tje') || wrong.endsWith('tje')) return t(['diminutive'], `Diminutive: "${right}".`);
  }

  const sameStem = stem(wrong) === stem(right) || levenshtein(stem(wrong), stem(right)) <= 1;

  // Participles: ge- missing or extra, wrong ending, or an infinitive where a participle belongs.
  if (looksParticiple(right) || looksParticiple(wrong) || (ctx.verbContext && /^ge/.test(right))) {
    if (sameStem || levenshtein(wrong, right) <= 3 || (wrong.endsWith('en') && hasPrefix(wrong, SEPARABLE_PREFIXES) && hasPrefix(right, SEPARABLE_PREFIXES))) {
      const pre = hasPrefix(right, SEPARABLE_PREFIXES);
      if (pre && right.slice(pre.length).startsWith('ge')) return t(['participle', 'separable'], `Separable verb participle: the ge- goes after the prefix: "${right}".`);
      return t(['participle'], `Past participle: "${right}", not "${wrong}".`);
    }
  }
  // Simple past: -te/-de and -ten/-den depend on the last sound of the stem ('t kofschip).
  if (/(te|de|ten|den)$/.test(right) && /(te|de|ten|den)$/.test(wrong) && sameStem) {
    return t(['imperfect'], `Simple past: "${right}". Stems ending in a 't kofschip sound (t, k, f, s, ch, p) take -te, the rest -de.`);
  }
  // Plural nouns.
  if (sameStem && (/(en|s|'s)$/.test(right) || /(en|s|'s)$/.test(wrong)) && (nominal || wrong.endsWith("'s") || right.endsWith("'s") || /(s|'s)$/.test(wrong) && !/t$/.test(right))) {
    return t(['plural'], `Plural: "${right}".`);
  }
  // Adjective -e.
  if (sameStem && (right === wrong + 'e' || wrong === right + 'e' || /e$/.test(right) !== /e$/.test(wrong)) && !/(en|t)$/.test(right) && !/(en|t)$/.test(wrong) || (sameStem && /e$/.test(right) !== /e$/.test(wrong) && (nominal || ctx.prev === 'te' || ctx.prev === 'is' || ctx.prev === 'zijn'))) {
    return t(['adjEnding'], right.endsWith('e') ? `"${right}" with -e: de-word, plural, or after de/het/deze/mijn….` : `"${right}" without -e: het-word after een, geen or nothing.`);
  }
  // Verb agreement and present tense.
  if (sameStem && (MODALS.has(right) || /(t|en)$/.test(right) || /(t|en)$/.test(wrong))) {
    if (ctx.has('modalInf') && MODALS.has(right)) return t(['modalInf', 'presentTense'], `"${right}" agrees with the subject.`);
    return t(['presentTense'], presentMessage(wrong, right));
  }
  // One of the two spelling rules that come up with every verb and plural.
  if (/[zv]$/.test(wrong) && right === wrong.slice(0, -1) + (wrong.endsWith('z') ? 's' : 'f')) return t(['spelling'], `A Dutch word never ends in z or v: "${right}".`);
  if (LONG_IN_CLOSED.test(right) && right.replace(/(aa|ee|oo|uu)/, (m) => m[0]!) === wrong) return t(['spelling'], `The long sound takes two letters here: "${right}". With one letter it is short.`);
  if (levenshtein(wrong, right) <= Math.max(1, Math.floor(right.length / 4))) return t(['spelling'], `Spelling: "${right}".`);
  return t(['wordChoice'], `"${right}" instead of "${wrong}".`);
}

interface Ctx {
  tags: ReadonlySet<GrammarTag>;
  has(tag: GrammarTag): boolean;
  verbContext: boolean;
  /** Word before the expected word in the right answer, and word after the learner's word. */
  prev?: string;
  nextGiven?: string;
  nextRight?: string;
  right: string[];
}

const NOMINAL_BEFORE = new Set([...ARTICLES, ...POSSESSIVES, ...DEMONSTRATIVES, 'geen', 'veel', 'weinig', 'alle', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen', 'tien', 'twintig', 'honderd', 'paar', 'welke', 'welk', 'sommige', 'andere']);
const OPEN_SYLLABLE = /(aa|ee|oo|uu)[bcdfghjklmnpqrstvwxz](e|en|er)$/;

/** Families of related tags: in an exercise about one tag, a mistake of the same family counts for that tag too. */
const FAMILIES: GrammarTag[][] = [
  WORD_ORDER_TAGS,
  ['perfectZijn', 'perfectHebben', 'zijnHebben', 'pluperfect', 'passive', 'participle'],
  [...VERB_FORM_TAGS, 'imperfect'],
  ['article', 'plural', 'adjEnding', 'demonstrative', 'possessive', 'diminutive', 'comparative', 'numbersTime'],
  ['prepositions', 'numbersTime', 'erUses', 'erPreposition', 'omTe', 'teInfinitive', 'subordinators', 'coordinators', 'indirectSpeech', 'relativeClause', 'timeClauses', 'discourse', 'omdatWant', 'comparative'],
  ['nietGeen', 'negationPosition'],
  ['pronouns', 'possessive', 'reflexive', 'politeRegister', 'imperative'],
];

function orderIssue(given: string[], right: string[], ctx: Ctx, rawRight: string): CheckIssue {
  // Which word moved: the one whose position changed most.
  let moved = '';
  let best = -1;
  for (const w of new Set(right)) {
    const d = Math.abs(given.indexOf(w) - right.indexOf(w));
    if (given.includes(w) && d > best) {
      best = d;
      moved = w;
    }
  }
  const tags: GrammarTag[] = [];
  const add = (...t: GrammarTag[]) => {
    for (const x of t) if (!tags.includes(x)) tags.push(x);
  };
  let message = `Word order: look at where "${moved}" goes.`;
  const sub = right.findIndex((w) => SUBORDINATORS.has(w) && w !== 'of');
  const isQuestion = rawRight.trim().endsWith('?') && (/^(wat|waar|wanneer|wie|hoe|hoeveel|waarom|welke|welk)$/.test(right[0] ?? '') || !SUBJECT_PRONOUNS.has(right[0] ?? ''));
  const clauseFirst = rawRight.includes(',') && SUBORDINATORS.has(right[0] ?? '');
  if (NEGATION.has(moved) || moved === 'niet') {
    add('negationPosition');
    message = '"niet" is in the wrong place: it goes before the word it negates, or at the end.';
  } else if (right.includes('omdat') && ctx.has('omdatWant')) {
    add('omdatWant', 'verbFinal');
    message = 'After omdat the verb goes to the end.';
  } else if (isQuestion && right.indexOf(moved) <= 2) {
    add('questions', 'v2');
    message = 'In a question the verb comes before the subject.';
  } else if (clauseFirst && right.indexOf(moved) < right.length - 2) {
    add('inversion', 'subordinators');
    message = 'When a sentence starts with a whole clause, the main verb comes right after it, before the subject.';
  } else if (sub >= 0 && right.indexOf(moved) > sub && right.indexOf(moved) >= right.length - 3 && sub < right.length - 2) {
    add('verbFinal', 'subordinators');
    message = `In a clause with "${right[sub]}" the verb goes to the end.`;
  } else if (sub === 0 || (right.indexOf(moved) > 0 && right[0] && SUBORDINATORS.has(right[0]))) {
    add('inversion', 'subordinators');
    message = 'When a sentence starts with a whole clause, the main verb comes right after it, before the subject.';
  } else if (isQuestion) {
    add('questions', 'v2');
    message = 'In a question the verb comes before the subject.';
  } else if (SEPARABLE_PREFIXES.includes(moved) && right.indexOf(moved) === right.length - 1) {
    add('separable');
    message = `The prefix "${moved}" splits off and goes to the end.`;
  } else if (right.indexOf(moved) >= right.length - 2 && (right.some((w) => MODALS.has(w)) || ctx.has('modalInf')) && !looksParticiple(moved)) {
    add('modalInf');
    message = 'With a modal verb the infinitive goes to the end.';
  } else if (looksParticiple(moved) && right.indexOf(moved) >= right.length - 2) {
    add(right.some((w) => ZIJN_AUX.has(w)) ? 'perfectZijn' : 'perfectHebben', 'participle');
    message = 'The past participle goes to the end.';
  } else if (SUBJECT_PRONOUNS.has(right[2] ?? '') || SUBJECT_PRONOUNS.has(moved) || right.indexOf(moved) === 1 || right.indexOf(moved) === 2) {
    add('inversion', 'v2');
    message = 'The verb comes second: if the sentence starts with something other than the subject, the subject goes after the verb.';
  } else {
    add('v2');
  }
  // In context, word-order tags the exercise is about count too.
  for (const t of WORD_ORDER_TAGS) if (ctx.has(t)) add(t);
  return { kind: 'wordOrder', given: moved, tags, message };
}

function missingOrExtra(word: string, kind: 'missing' | 'extra', ctx: Ctx, right: string[]): CheckIssue {
  void right;
  const verb = kind === 'missing' ? 'is missing' : 'is not needed';
  const tags: GrammarTag[] = [];
  let message = `"${word}" ${verb}.`;
  if (kind === 'extra' && SUBJECT_PRONOUNS.has(word) && ctx.right.length > 0 && !ctx.right.some((w) => SUBJECT_PRONOUNS.has(w)) && ctx.has('imperative')) {
    tags.push('imperative');
    message = 'An instruction has no subject: start with the verb.';
  } else if (word === 'te') {
    tags.push(ctx.has('gaanFuture') || right.some((w) => /^(ga|gaat|gaan)$/.test(w)) ? 'gaanFuture' : right.includes('om') ? 'omTe' : 'teInfinitive');
    if (ctx.has('modalInf')) tags.push('modalInf');
    message = kind === 'extra' ? 'No "te" after gaan or a modal verb.' : '"te" is needed before this infinitive.';
  } else if (word === 'geworden' || (word === 'worden' && kind === 'extra' && ctx.right.some((w) => looksParticiple(w)))) {
    tags.push('passive');
    if (kind === 'extra') message = 'The perfect passive is "is + participle", without "geworden".';
  } else if (word === 'om') tags.push('omTe');
  else if (word === 'er') tags.push('erUses');
  else if (word === 'zich' || REFLEXIVE.has(word) && ctx.has('reflexive')) tags.push('reflexive');
  else if (ARTICLES.has(word)) tags.push('article');
  else if (word === 'niet' || word === 'geen') tags.push('nietGeen');
  else if (ZIJN_AUX.has(word)) tags.push('perfectZijn');
  else if (HEBBEN_AUX.has(word)) tags.push('perfectHebben');
  else if (WORDEN.has(word)) tags.push('passive');
  else if (ZOU.has(word)) tags.push('conditional');
  else if (ZULLEN.has(word)) tags.push('zullen');
  else if (PREPOSITIONS.has(word) || word === 'van') tags.push(NUMBERS.has(ctx.right.find((w) => NUMBERS.has(w)) ?? '') && word === 'van' ? 'numbersTime' : 'prepositions');
  else if (PARTICLES.has(word)) tags.push('modalParticles');
  else if (SUBJECT_PRONOUNS.has(word) || OBJECT_PRONOUNS.has(word)) tags.push('pronouns');
  else if (POSSESSIVES.has(word)) tags.push('possessive');
  else if (SUBORDINATORS.has(word)) tags.push('subordinators');
  else if (COORDINATORS.has(word)) tags.push('coordinators');
  else if (SEPARABLE_PREFIXES.includes(word)) tags.push('separable');
  else if (MODALS.has(word)) tags.push('modalInf');
  else tags.push('wordChoice');
  return { kind, [kind === 'missing' ? 'expected' : 'given']: word, tags, message };
}

/** Pair up wrong and expected words that are most alike. */
function pairUp(extra: string[], missing: string[]): { pairs: [string, string][]; extra: string[]; missing: string[] } {
  const ex = [...extra];
  const mi = [...missing];
  const pairs: [string, string][] = [];
  const score = (a: string, b: string) => {
    const groups = [ARTICLES, NEGATION, POSSESSIVES, PREPOSITIONS, RELATIVES, DEMONSTRATIVES, SUBORDINATORS, REFLEXIVE, ZULLEN, ZOU, COMPARE, PRONOUNS];
    if (groups.some((g) => g.has(a) && g.has(b))) return 0.2;
    const auxA = ZIJN_AUX.has(a) || HEBBEN_AUX.has(a) || WORDEN.has(a);
    const auxB = ZIJN_AUX.has(b) || HEBBEN_AUX.has(b) || WORDEN.has(b);
    if (auxA && auxB) return 0.2;
    if ((POLITE.has(a) && INFORMAL.has(b)) || (INFORMAL.has(a) && POLITE.has(b))) return 0.2;
    if (stem(a) === stem(b)) return 0.1;
    return levenshtein(a, b) / Math.max(a.length, b.length);
  };
  for (;;) {
    let best: [number, number, number] | undefined;
    for (let i = 0; i < ex.length; i++) for (let j = 0; j < mi.length; j++) {
      const s = score(ex[i]!, mi[j]!);
      if (s <= 0.6 && (!best || s < best[2])) best = [i, j, s];
    }
    if (!best && ex.length === 1 && mi.length === 1) best = [0, 0, 1];
    if (!best) break;
    pairs.push([ex[best[0]]!, mi[best[1]]!]);
    ex.splice(best[0], 1);
    mi.splice(best[1], 1);
  }
  return { pairs, extra: ex, missing: mi };
}

/** Is the order of the shared words different? */
function orderDiffers(given: string[], right: string[]): boolean {
  const shared = minus(given, minus(given, right));
  const g = given.filter((w) => shared.includes(w));
  const r = right.filter((w) => shared.includes(w));
  // Compare as sequences of the shared multiset.
  const gSeq: string[] = [];
  const rSeq: string[] = [];
  const pool = [...shared];
  for (const w of g) {
    const i = pool.indexOf(w);
    if (i >= 0) {
      gSeq.push(w);
      pool.splice(i, 1);
    }
  }
  const pool2 = [...shared];
  for (const w of r) {
    const i = pool2.indexOf(w);
    if (i >= 0) {
      rSeq.push(w);
      pool2.splice(i, 1);
    }
  }
  return gSeq.join(' ') !== rSeq.join(' ');
}

/** Words whose mix-up is never a typing slip: one letter makes "maar" into "naar". */
const FUNCTION_WORDS = [ARTICLES, ZIJN_AUX, HEBBEN_AUX, WORDEN, ZULLEN, ZOU, MODALS, POSSESSIVES, PRONOUNS, REFLEXIVE, RELATIVES, DEMONSTRATIVES, PREPOSITIONS, SUBORDINATORS, COORDINATORS, NEGATION];

/** One letter too many, too few, different, or two that changed places. */
function oneLetterOff(a: string, b: string): boolean {
  if (levenshtein(a, b) === 1) return true;
  if (a.length !== b.length) return false;
  const at = [...a].flatMap((c, i) => (c === b[i] ? [] : [i]));
  return at.length === 2 && at[1] === at[0]! + 1 && a[at[0]!] === b[at[1]!] && a[at[1]!] === b[at[0]!];
}

/** The difference is in the ending, where Dutch puts its grammar: werk and werkt, mooi and mooie. */
const onlyEnding = (a: string, b: string) => stripLast(a, ['en', 'e', 't', 'd', 'n', 's']) === stripLast(b, ['en', 'e', 't', 'd', 'n', 's']);

function isSlip(g: string[], r: string[], issues: readonly CheckIssue[], tags: readonly GrammarTag[], testing: Testing): boolean {
  const tested = (t: GrammarTag) => testing !== 'nothing' && tags.includes(t);
  const joined = r.join('');
  // Written as two words or as one.
  if (g.length !== r.length && g.join('') === joined && joined.length >= 4) return !tested('separable') && testing !== 'forms';
  // The article left out.
  if (g.length === r.length - 1 && !tested('article')) {
    const at = r.findIndex((w, i) => g[i] !== w);
    return (r[at] === 'de' || r[at] === 'het') && r.filter((_, i) => i !== at).join(' ') === g.join(' ');
  }
  if (g.length !== r.length) return false;
  const off = r.flatMap((w, i) => (g[i] === w ? [] : [[g[i]!, w] as const]));
  if (off.length > (r.length >= 8 ? 2 : 1)) return false;
  return off.every(([a, b]) => {
    if ((a === 'de' && b === 'het') || (a === 'het' && b === 'de')) return !tested('article');
    if (b.length < 4 || !oneLetterOff(a, b) || FUNCTION_WORDS.some((s) => s.has(a))) return false;
    if (testing === 'forms' && onlyEnding(a, b)) return false;
    const found = issues.find((i) => i.given === a && i.expected === b)?.tags ?? [];
    return !found.some((t) => t !== 'spelling' && tested(t));
  });
}

export function checkAnswer(given: string, accepted: readonly string[], exerciseTags: readonly GrammarTag[] = [], testing: Testing = 'tags'): CheckResult {
  const verdict = matchAnswer(given, [...accepted]);
  const g = tokens(given);
  let closest = accepted[0] ?? '';
  let bestD = Infinity;
  for (const a of accepted) {
    const ta = tokens(a);
    // Ties go to the answer with more words in the same place.
    const d = tokenDistance(g, ta) - ta.filter((w, i) => g[i] === w).length / 100;
    if (d < bestD) {
      bestD = d;
      closest = a;
    }
  }
  if (verdict !== 'wrong') return { verdict, closest, issues: [], tags: [], slip: false };

  const r = tokens(closest);
  const tagSet = new Set(exerciseTags);
  const ctx: Ctx = {
    tags: tagSet,
    has: (t) => tagSet.has(t),
    verbContext: r.some((w) => ZIJN_AUX.has(w) || HEBBEN_AUX.has(w) || WORDEN.has(w) || MODALS.has(w)),
    right: r,
  };
  const issues: CheckIssue[] = [];
  const extra = minus(g, r);
  const missing = minus(r, g);
  // Separable verbs written as one word, or split where they should be one word.
  for (const w of [...extra]) {
    const pre = hasPrefix(w, SEPARABLE_PREFIXES);
    const restIdx = pre ? missing.findIndex((m) => m !== pre && (m === w.slice(pre.length) || stem(m) === stem(w.slice(pre.length)) || levenshtein(m, w.slice(pre.length)) <= 2)) : -1;
    if (pre && missing.includes(pre) && restIdx >= 0) {
      const teSplit = r.some((x, i) => x === 'te' && r[i - 1] === pre);
    issues.push(
      teSplit
        ? { kind: 'form', given: w, expected: `${pre} te ${missing[restIdx]}`, tags: ['separable', 'teInfinitive'], message: `With a separable verb "te" goes between the prefix and the verb: "${pre} te ${missing[restIdx]}".` }
        : { kind: 'form', given: w, expected: `${missing[restIdx]} … ${pre}`, tags: ['separable'], message: `"${w}" is a separable verb: in a main clause the prefix "${pre}" goes to the end.` },
    );
      extra.splice(extra.indexOf(w), 1);
      missing.splice(missing.indexOf(pre), 1);
      missing.splice(missing.findIndex((m) => m !== pre && (m === w.slice(pre.length) || stem(m) === stem(w.slice(pre.length)) || levenshtein(m, w.slice(pre.length)) <= 2)), 1);
    }
  }
  for (const m of [...missing]) {
    const pre = hasPrefix(m, SEPARABLE_PREFIXES);
    if (!pre || !extra.includes(pre)) continue;
    const restIdx = extra.findIndex((w) => w !== pre && (stem(w) === stem(m.slice(pre.length)) || levenshtein(w, m.slice(pre.length)) <= 3));
    if (restIdx < 0) continue;
    const sub = r.slice(0, r.indexOf(m)).some((w) => SUBORDINATORS.has(w));
    issues.push({ kind: 'form', given: `${extra[restIdx]} ${pre}`, expected: m, tags: sub ? ['separable', 'verbFinal', 'subordinators'] : ['separable'], message: sub ? `At the end of a clause the separable verb is one word again: "${m}".` : `Here the verb stays one word: "${m}".` });
    const restWord = extra[restIdx]!;
    extra.splice(extra.indexOf(pre), 1);
    extra.splice(extra.indexOf(restWord), 1);
    missing.splice(missing.indexOf(m), 1);
  }
  // "over het" where Dutch says "er … over".
  if (missing.includes('er') && (extra.includes('het') || extra.includes('dat'))) {
    const w = extra.includes('het') ? 'het' : 'dat';
    issues.push({ kind: 'form', given: w, expected: 'er', tags: ['erPreposition', 'erUses'], message: 'After a preposition "het" becomes "er": er … over, er … mee.' });
    extra.splice(extra.indexOf(w), 1);
    missing.splice(missing.indexOf('er'), 1);
  }
  const paired = pairUp(extra, missing);
  for (const [wrong, right] of paired.pairs) {
    // A separable verb written as one word: "oversteek" for "steek … over".
    const ri = r.indexOf(right);
    const gi = g.indexOf(wrong);
    const c = classifyPair(wrong, right, { ...ctx, prev: ri > 0 ? r[ri - 1] : undefined, nextGiven: g[gi + 1], nextRight: r[ri + 1] });
    issues.push({ kind: 'form', given: wrong, expected: right, tags: c.tags, message: c.message });
  }
  // A separable verb glued together or split wrongly shows up as one extra and two missing words.
  for (const w of paired.extra) {
    const pre = hasPrefix(w, SEPARABLE_PREFIXES);
    if (pre && paired.missing.includes(pre)) {
      issues.push({ kind: 'form', given: w, expected: pre, tags: ['separable'], message: `"${w}" is a separable verb: the prefix "${pre}" goes to the end.` });
      paired.missing.splice(paired.missing.indexOf(pre), 1);
      continue;
    }
    issues.push(missingOrExtra(w, 'extra', ctx, r));
  }
  for (const w of paired.missing) issues.push(missingOrExtra(w, 'missing', ctx, r));
  // Word order on top of word changes: compare with the wrong words swapped for the right ones.
  let swapped = [...g];
  for (const [wrong, right] of paired.pairs) {
    // Replace the occurrence of the wrong word that brings the sentence closest to the answer.
    let best: string[] | undefined;
    let bestD = Infinity;
    swapped.forEach((w, i) => {
      if (w !== wrong) return;
      const trial = [...swapped];
      trial[i] = right;
      const d = tokenDistance(trial, r);
      if (d < bestD) {
        bestD = d;
        best = trial;
      }
    });
    if (best) swapped = best;
  }
  if (orderDiffers(swapped, r)) issues.unshift(orderIssue(swapped, r, ctx, closest));

  const slip = isSlip(g, r, issues, exerciseTags, testing);

  // Exercise context: a mistake counts towards the exercise's own tags of the same family
  // (an "op/om acht uur" preposition slip in a time exercise is a time mistake).
  if (exerciseTags.length) {
    for (const issue of issues) {
      for (const fam of FAMILIES) {
        if (!issue.tags.some((t) => fam.includes(t))) continue;
        for (const t of exerciseTags) if (fam.includes(t) && !issue.tags.includes(t)) issue.tags.push(t);
      }
    }
  }
  if (issues.length === 0) issues.push({ kind: 'form', tags: ['spelling'], message: `Compare with: ${closest}` });

  const tags: GrammarTag[] = [];
  for (const i of issues) for (const t of i.tags) if (!tags.includes(t)) tags.push(t);
  return { verdict, closest, issues, tags, slip };
}

/** Right, or wrong only by a small slip. */
export const goodEnough = (r: CheckResult) => r.verdict !== 'wrong' || r.slip;

/** A push in the right direction after a first wrong answer. It says where to look and never gives the answer. */
export function retryHint(given: string, r: CheckResult): string {
  const g = tokens(given);
  const want = tokens(r.closest);
  const start = `It starts with “${r.closest.trim().slice(0, want[0]!.length > 3 ? 2 : want[0]!.length)}…”`;
  if (!g.some((w) => want.includes(w)) && want.length > 1) return `${start} and has ${want.length} words.`;
  if (want.length === 1) return `${start} and has ${want[0]!.length} letters.`;
  const off = minus(g, want);
  const missing = minus(want, g);
  if (!off.length && !missing.length) return 'All the words are right. The order is not there yet.';
  const shown = (w: string) => r.closest.replace(/[.,?!]/g, '').split(/\s+/).find((x) => x.toLowerCase() === w) ?? w;
  if (!off.length) {
    const i = want.findIndex((w, k) => w !== g[k]);
    const n = missing.length;
    if (i === g.length) return `Right so far. ${n === 1 ? 'One more word' : `${n} more words`}.`;
    const after = i === 0 ? 'at the start' : `after “${shown(want[i - 1]!)}”`;
    return n === 1 ? `One word is missing ${after}.` : `${n} words are missing, the first one ${after}.`;
  }
  if (off.length === 1 && missing.length === 1) {
    const [w, m] = [off[0]!, missing[0]!];
    const closed = (x: string) => PRONOUNS.has(x) || POSSESSIVES.has(x) || PREPOSITIONS.has(x) || ARTICLES.has(x) || DEMONSTRATIVES.has(x);
    if (!(closed(w) && closed(m)) && levenshtein(w, m) <= Math.max(1, Math.floor(m.length / 4))) {
      const d = m.length - w.length;
      return `“${w}” is almost right: ${d === 1 ? 'one letter is missing' : d === -1 ? 'there is one letter too many' : 'look at the letters again'}.`;
    }
  }
  const look = off.slice(0, 3).map((w) => `“${w}”`).join(', ');
  return missing.length ? `Look again at ${look}.` : `${look} ${off.length === 1 ? 'does' : 'do'} not belong here.`;
}

