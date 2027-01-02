import { CORE_GLOSSES } from '../content/coreGlosses';
import { CORE_WORDS } from '../content/coreWords';
import type { LexemeEntry, Unit } from '../content/schema';
import type { GrammarTag } from '../content/taxonomy';
import { inflectedAdjective, verbStem } from './glossary';
import { unknownWords } from './notes';

/**
 * Finds mistakes in a text of the learner's own, without a model and without a connection. It knows a handful of rules, the
 * ones English and Persian speakers break most, and it only speaks when it is nearly sure: a wrong correction does more harm
 * than a missed mistake. So "nothing found" never means "no mistakes". tests/learn/proofread.test.ts holds it to silence on
 * every Dutch sentence of the course.
 */
export interface Edit {
  from: number;
  to: number;
  /** What stands there, with enough around it to read. */
  original: string;
  corrected: string;
  tag: GrammarTag;
  explanation: string;
  /** Only a question: a word that may be misspelled. It is shown, but not put in the corrected text. */
  maybe?: true;
}

interface Verb {
  ik: string;
  hij: string;
  pl: string;
}
interface Words {
  /** Every finite form, with the verbs it can belong to. */
  finite: Map<string, Verb[]>;
  /** Infinitives and participles, which can close a clause after another verb. */
  closing: Set<string>;
  /** Past participles that go with zijn only. */
  moved: Set<string>;
  article: Map<string, 'de' | 'het'>;
  /** groot, by its form with -e, and the other way round. */
  adj: Map<string, string>;
  spelled: Set<string>;
  plural: Set<string>;
  nouns: Set<string>;
  /** As `article`, with the words that can be a verb too: het werk. */
  gender: Map<string, 'de' | 'het'>;
  /** speelde: speelden. */
  past: Map<string, string>;
  /** invullen: in + vullen; and its joined forms opsta, opstaat: sta + op. */
  split: Map<string, [string, string]>;
}

const IRREGULAR: Record<string, Verb> = {
  zijn: { ik: 'ben', hij: 'is', pl: 'zijn' },
  hebben: { ik: 'heb', hij: 'heeft', pl: 'hebben' },
  kunnen: { ik: 'kan', hij: 'kan', pl: 'kunnen' },
  willen: { ik: 'wil', hij: 'wil', pl: 'willen' },
  mogen: { ik: 'mag', hij: 'mag', pl: 'mogen' },
  zullen: { ik: 'zal', hij: 'zal', pl: 'zullen' },
  moeten: { ik: 'moet', hij: 'moet', pl: 'moeten' },
};
const PAST = ['was', 'waren', 'had', 'hadden', 'kon', 'konden', 'wilde', 'wilden', 'wou', 'mocht', 'mochten', 'zou', 'zouden', 'moest', 'moesten', 'ging', 'gingen', 'kwam', 'kwamen'];

const WORD = /'s(?![\p{L}])|[\p{L}\d]+(?:['’-][\p{L}\d]+)*/gu;
/** The fields of a unit that hold right Dutch. */
const DUTCH = new Set(['nl', 'answers', 'modelAnswer', 'bodyNl', 'partner', 'expected', 'audioText', 'promptNl']);

/** Nouns that every learner starts with, so that they are in no unit's list. */
const CORE_NOUNS = [
  ...'auto boer boot brief broer computer dag dokter familie fout groente hand hulp kamer koffie maand maandag man moeder muziek persoon school stad stap straat tekst thee tijd vader vrouw website week zorg'.split(' ').map((w) => [w, 'de'] as const),
  ...'boek brood centrum gras huis internet jaar kind land meisje nummer probleem uur water werk woord'.split(' ').map((w) => [w, 'het'] as const),
];

const cache = new WeakMap<object, Words>();
function wordsOf(units: readonly Unit[]): Words {
  const kept = cache.get(units);
  if (kept) return kept;
  const w: Words = { finite: new Map(), closing: new Set(), moved: new Set(), article: new Map(), adj: new Map(), plural: new Set(), nouns: new Set(), gender: new Map(), past: new Map([['was', 'waren'], ['had', 'hadden'], ['kon', 'konden'], ['zou', 'zouden'], ['moest', 'moesten'], ['mocht', 'mochten'], ['ging', 'gingen'], ['kwam', 'kwamen']]), split: new Map(), spelled: new Set([...CORE_WORDS, ...Object.keys(CORE_GLOSSES)]) };
  const finite = (form: string, v?: Verb) => w.finite.set(form, [...(w.finite.get(form) ?? []), ...(v ? [v] : [])]);
  const verb = (v: Verb) => new Set([v.ik, v.hij, v.pl]).forEach((f) => finite(f, v));
  Object.values(IRREGULAR).forEach(verb);
  PAST.forEach((f) => finite(f));
  ['kunt', 'bent', 'hebt', 'zult'].forEach((f) => finite(f));
  // Every word of the Dutch the course itself is written in is a word.
  const read = (o: unknown, dutch: boolean) => {
    if (typeof o === 'string') {
      if (dutch) for (const m of o.toLowerCase().matchAll(WORD)) w.spelled.add(m[0].replace('’', "'"));
    } else if (Array.isArray(o)) o.forEach((x) => read(x, dutch));
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) read(v, DUTCH.has(k));
  };
  read(units, false);
  const lexicon = units.flatMap((u) => u.lexicon);
  const both = new Set<string>();
  for (const l of lexicon as LexemeEntry[]) {
    const lemma = l.lemma.toLowerCase();
    for (const s of [lemma, l.plural, l.verb?.participle, l.verb?.present3, l.verb?.pastSg, l.verb?.pastPl]) s?.toLowerCase().split(' ').forEach((x) => w.spelled.add(x));
    if (l.pos === 'noun') for (const x of [lemma, l.plural?.toLowerCase()]) if (x && !x.includes(' ')) w.nouns.add(x);
    if (l.pos === 'noun' && l.article && !lemma.includes(' ')) {
      const a = w.article.get(lemma);
      const own = l.article === 'de' || l.article === 'het' ? l.article : undefined;
      if (!own || (a && a !== own)) both.add(lemma);
      else w.article.set(lemma, own);
    }
    if (l.pos === 'adj' && inflectedAdjective(lemma) !== lemma && !lemma.includes(' ')) w.adj.set(inflectedAdjective(lemma), lemma);
    if (l.verb && !lemma.includes(' ')) {
      const prefix = l.verb.separablePrefix ?? '';
      const base = prefix && lemma.startsWith(prefix) ? lemma.slice(prefix.length) : lemma;
      w.closing.add(lemma).add(l.verb.participle).add(base);
      if (l.verb.aux === 'zijn') w.moved.add(l.verb.participle);
      const [sg, pl] = [l.verb.pastSg.split(' ')[0]!, l.verb.pastPl.split(' ')[0]!];
      finite(sg);
      finite(pl);
      if (sg !== pl) w.past.set(sg, pl);
      if (IRREGULAR[base]) continue;
      const hij = l.verb.present3.split(' ')[0]!;
      const stem = verbStem(base);
      const ik = /aan$/.test(base) ? base.slice(0, -2) : /ten$/.test(base) || stem === hij || !hij.endsWith('t') ? hij : hij.slice(0, -1);
      verb({ ik, hij, pl: base });
      if (prefix) for (const f of [ik, hij, base]) w.split.set(prefix + f, [prefix, f]);
    }
  }
  // A plural that looks like another word's singular, or a word with two articles, says nothing.
  for (const l of lexicon) if (l.plural && l.pos === 'noun') w.plural.add(l.plural.toLowerCase());
  w.article.set('meisje', 'het');
  w.plural.forEach((x) => both.add(x));
  both.forEach((x) => w.article.delete(x));
  w.moved.delete('afgelopen');
  for (const x of ['gegaan', 'gekomen', 'gebleven', 'geweest', 'geworden', 'gevallen', 'vertrokken', 'aangekomen']) w.moved.add(x);
  w.gender = new Map([...CORE_NOUNS, ...w.article]);
  for (const f of w.finite.keys()) {
    w.article.delete(f);
    w.spelled.add(f);
  }
  cache.set(units, w);
  return w;
}

/** What an explanation needs to know of the words: which can be the verb, which can close a sentence, de or het, and so on. */
export function verbForms(units: readonly Unit[]) {
  const w = wordsOf(units);
  return { finite: w.finite, closing: w.closing, nouns: w.nouns, gender: w.gender, plural: w.plural, adj: w.adj, spelled: w.spelled };
}

interface Token {
  /** In lower case. */
  t: string;
  raw: string;
  at: number;
  /** What stands between this word and the one before. */
  gap: string;
}

function sentences(text: string): Token[][] {
  const out: Token[][] = [];
  let end = 0;
  let now: Token[] = [];
  for (const m of text.matchAll(WORD)) {
    const gap = text.slice(end, m.index);
    if (now.length && /[.!?;:\n"“”„()]/.test(gap)) {
      out.push(now);
      now = [];
    }
    now.push({ t: m[0].toLowerCase().replace('’', "'"), raw: m[0], at: m.index, gap });
    end = m.index + m[0].length;
  }
  if (now.length) out.push(now);
  return out;
}

const set = (s: string) => new Set(s.split(' '));
const SUBJECT = set('ik jij je hij zij ze wij we jullie u');
const CONJ = set('omdat dat als terwijl hoewel zodat wanneer nadat voordat toen doordat zodra');
const JOIN = set('en maar want dus of om dan');
export const WHEN = set('vandaag morgen gisteren nu dan daarna eerst soms meestal vaak altijd vanavond vanmorgen vanochtend vanmiddag overmorgen straks later daarom misschien vroeger bovendien eigenlijk natuurlijk normaal maandag dinsdag woensdag donderdag vrijdag zaterdag zondag hier daar helaas gelukkig');
const THING = new Set([...SUBJECT, 'het', 'dit', 'er']);
const LEAD = set('in op om na elke iedere volgende volgend vorige vorig deze tijdens sinds bij met');
const DAYS = set('maandag dinsdag woensdag donderdag vrijdag zaterdag zondag januari februari maart april juni juli augustus september oktober november december');
const NAMES: Record<string, string> = { nederlands: 'Nederlands', nederlandse: 'Nederlandse', nederland: 'Nederland', engels: 'Engels', engelse: 'Engelse', perzisch: 'Perzisch', perzische: 'Perzische', iran: 'Iran', iraans: 'Iraans', iraanse: 'Iraanse', utrecht: 'Utrecht', amsterdam: 'Amsterdam', duits: 'Duits', duitsland: 'Duitsland', rotterdam: 'Rotterdam' };
const MODAL = /^(kan|kun|kunt|kunnen|kon|konden|wil|willen|wilde|wilden|mag|mogen|mocht|mochten|moet|moeten|moest|moesten|zal|zult|zullen|zou|zouden|ga|gaat|gaan|ging|gingen|laat|laten|blijf|blijft|blijven)$/;
const PERSON = (v: Verb, who: string): string => (who === 'ik' ? v.ik : /^(wij|we|jullie)$/.test(who) ? v.pl : v.hij);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function proofread(units: readonly Unit[], text: string, register: 'formal' | 'informal' | 'neutral' = 'neutral'): Edit[] {
  const w = wordsOf(units);
  const edits: Edit[] = [];
  const end = (k: Token) => k.at + k.raw.length;
  /** Put `to` in place of the words from a up to and including b. */
  const put = (a: Token, b: Token, to: string, tag: GrammarTag, explanation: string) => {
    if (edits.some((e) => a.at < e.to && end(b) > e.from)) return;
    const original = text.slice(a.at, end(b));
    const corrected = /^\p{Lu}/u.test(original) ? cap(to) : to;
    if (corrected !== original) edits.push({ from: a.at, to: end(b), original, corrected, tag, explanation });
  };
  const close = (k: Token | undefined): k is Token => !!k && /^\s*$/.test(k.gap);
  const isFinite = (k: Token | undefined) => !!k && w.finite.has(k.t);

  for (const s of sentences(text)) {
    /** The verb as it stands right after or before this person, when it is one the rules know and it is wrong. */
    const wrongForm = (who: string, form: string, before: boolean): { right: string; v: Verb } | undefined => {
      const vs = w.finite.get(form);
      // A past form, or one that fits another verb too, is left alone.
      if (!vs?.length || PAST.includes(form)) return undefined;
      const fits = vs.map((v) => ({ v, right: before && who === 'jij' ? v.ik : who === 'jij' && v.pl === 'zijn' ? 'bent' : who === 'jij' && v.pl === 'hebben' ? 'hebt' : PERSON(v, who) }));
      return fits.some((f) => f.right === form) || new Set(fits.map((f) => f.right)).size > 1 ? undefined : fits[0];
    };

    s.forEach((k, i) => {
      const prev = s[i - 1];
      const next = s[i + 1];
      const opens = i === 0 || /,/.test(k.gap) || JOIN.has(prev!.t) || (i === 1 && /^(ja|nee|hoi|hallo)$/.test(prev!.t));

      // ik werkt, hij werken, wij woont
      if (/^(ik|hij|jij|wij|we|jullie)$/.test(k.t) && close(next) && (opens || CONJ.has(prev!.t))) {
        const bad = opens && !CONJ.has(prev?.t ?? '') && !/^(en|of)$/.test(prev?.t ?? '') ? wrongForm(k.t, next.t, false) : undefined;
        if (bad && !(k.t === 'jij' && /^(kan|kun|wil|zal)$/.test(next.t))) put(next, next, bad.right, bad.v.pl === 'zijn' || bad.v.pl === 'hebben' ? 'zijnHebben' : 'presentTense', `With “${k.t}” it is “${bad.right}”.`);
      }
      // woont jij, werk hij: only at the start, where nothing else can be the subject
      if (i === 0 && close(next) && /^(ik|hij|jij|wij|we|jullie)$/.test(next.t) && isFinite(k)) {
        const bad = wrongForm(next.t, k.t, true);
        if (bad && !(next.t === 'jij' && /^(kun|wil|zul)$/.test(k.t))) put(k, k, bad.right, 'presentTense', next.t === 'jij' ? 'When jij comes after the verb, the verb has no -t.' : `With “${next.t}” it is “${bad.right}”.`);
      }

      // de huis, het tafel, deze boek
      if (/^(de|het|die|deze|dit|onze)$/.test(k.t) && close(next)) {
        const adj = w.adj.has(next.t) && !w.article.has(next.t) && close(s[i + 2]);
        const noun = adj ? s[i + 2]! : next;
        const after = s[s.indexOf(noun) + 1];
        const small = /[a-z]{2}[tpk]je$/.test(noun.t) && !/^(oranje|meisje)$/.test(noun.t);
        const a = small ? 'het' : w.article.get(noun.t);
        const isHet = /^(het|dit)$/.test(k.t);
        // "Ik vind het koffie" and "is het kaas": there het stands alone.
        const alone = k.t !== 'de' && (isHet ? (prev && (w.finite.has(prev.t) || CONJ.has(prev.t))) : k.t === 'die' || k.t === 'deze' ? isFinite(after) && i > 0 && !opens : false);
        if (a && !alone && !(after && /^-/.test(after.gap)) && (a === 'het') !== isHet && !/\d/.test(noun.t)) {
          const to = ({ de: 'het', het: 'de', die: 'dat', deze: 'dit', dit: 'deze', onze: 'ons' } as Record<string, string>)[k.t]!;
          put(k, k, to, k.t === 'de' || k.t === 'het' ? 'article' : k.t === 'onze' ? 'possessive' : 'demonstrative', small ? `Small things with -je always take het: “${to} ${noun.t}”.` : `It is “${a} ${noun.t}”${to === a ? '' : `, so “${to} ${noun.t}”`}.`);
        }
      }
      // een mooie huis, een mooi tafel
      if (k.t === 'een' && close(next) && close(s[i + 2]) && !/^(half|halve|heel|hele|goed|paar|beetje)$/.test(next.t)) {
        const noun = s[i + 2]!;
        const a = /[a-z]{2}[tpk]je$/.test(noun.t) && noun.t !== 'oranje' ? 'het' : w.article.get(noun.t);
        const base = w.adj.get(next.t);
        if (a === 'het' && base && !(s[i + 3] && w.article.has(s[i + 3]!.t))) put(next, next, base, 'adjEnding', `“Het ${noun.t}”, so after een the adjective has no -e: “een ${base} ${noun.t}”.`);
        else if (a === 'de') for (const [e, b] of w.adj) if (b === next.t && !w.article.has(b)) put(next, next, e, 'adjEnding', `“De ${noun.t}”, so the adjective gets an -e: “een ${e} ${noun.t}”.`);
      }

      // Morgen ik ga
      const turn = (who: Token, verb: Token, why: string, last = who) => {
        const v = w.finite.get(verb.t)!.find((x) => x.hij === verb.t);
        const form = /^(jij|je)$/.test(who.t) && v && v.pl !== 'zijn' ? v.ik : verb.t === 'bent' ? 'ben' : verb.t;
        const near = text.slice(end(last), verb.at);
        put(who, verb, `${form}${near}${who.raw === 'Ik' ? 'ik' : text.slice(who.at, end(last))}`, 'inversion', why);
      };
      if (i === 0) {
        let j = 0;
        if (k.t === "'s" && next) j = 2;
        else if (k.t === 'volgens' && /^(mij|hem|haar)$/.test(next?.t ?? '')) j = 2;
        else if (WHEN.has(k.t)) j = WHEN.has(next?.t ?? '') ? 2 : 1;
        else if (LEAD.has(k.t)) {
          j = 2;
          if (!/^(mijn|onze|ons)$/.test(s[2]?.t ?? '')) while (j < 5 && s[j] && !SUBJECT.has(s[j]!.t)) j++;
        }
        const owner = (WHEN.has(k.t) || j === 2) && /^(mijn|onze|ons|de|het)$/.test(s[j]?.t ?? '') && (w.article.has(s[j + 1]?.t ?? '') || w.plural.has(s[j + 1]?.t ?? ''));
        const who = s[j];
        const last = owner ? s[j + 1]! : who;
        const verb = s[owner ? j + 2 : j + 1];
        const between = s.slice(1, j);
        if (j && close(who) && (owner || (LEAD.has(k.t) ? SUBJECT : THING).has(who.t)) && close(last) && close(verb) && isFinite(verb) && !isFinite(s[s.indexOf(verb) + 1]) && between.every((x) => close(x) && !CONJ.has(x.t) && !JOIN.has(x.t) && !/^(die|waar|wat|wie|welke)$/.test(x.t) && !(isFinite(x) && !w.article.has(x.t))))
          turn(who, verb, 'The verb is the second part of the sentence, so after a word of time or place it comes before the person.', last);
        // Als ik tijd heb, ik ga
        if (CONJ.has(k.t) && k.t !== 'dat') {
          const c = s.findIndex((x) => x.gap.includes(','));
          if (c > 2 && SUBJECT.has(s[c]!.t) && close(s[c + 1]) && isFinite(s[c + 1]) && isFinite(s[c - 1]) && !CONJ.has(s[c - 1]!.t)) turn(s[c]!, s[c + 1]!, `The part with “${k.t}” is the first part of the sentence, so the verb comes next.`);
        }
      }

      // omdat ik ben ziek
      if (CONJ.has(k.t) && close(next) && SUBJECT.has(next.t) && close(s[i + 2]) && isFinite(s[i + 2])) {
        const verb = s[i + 2]!;
        let j = i + 3;
        while (s[j] && close(s[j]) && !JOIN.has(s[j]!.t) && !CONJ.has(s[j]!.t)) j++;
        const rest = s.slice(i + 3, j);
        const plain = (x: Token) => !isFinite(x) && !w.closing.has(x.t) && !/^(te|aan|op|uit|in|mee|af|van|voor|naar|met|bij|over|tot|door)$/.test(x.t) && !/^ge.{3,}([td]|en)$/.test(x.t);
        if (rest.length && rest.length <= 4 && rest.every(plain) && !(MODAL.test(verb.t) && /en$/.test(rest.at(-1)!.t)) && !(k.t === 'toen' && i > 0)) {
          const last = rest.at(-1)!;
          put(verb, last, `${text.slice(rest[0]!.at, end(last))} ${verb.t}`, k.t === 'omdat' ? 'omdatWant' : 'verbFinal', `After “${k.t}” the verb goes to the end.`);
        }
      }

      // ik heb gegaan
      if (/^(heb|hebt|heeft|hebben|had|hadden)$/.test(k.t)) {
        const p = s.slice(i + 1).find((x) => w.moved.has(x.t));
        const inside = p ? s.slice(i + 1, s.indexOf(p) + 1) : [];
        if (p && inside.length < 9 && inside.every((x) => !/[,]/.test(x.gap) && !JOIN.has(x.t) && !CONJ.has(x.t) && (x === p || !/^ge.{3,}([td]|en)$/.test(x.t))) && !isFinite(s[s.indexOf(p) + 1]))
          put(k, k, ({ heb: 'ben', hebt: 'bent', heeft: 'is', hebben: 'zijn', had: 'was', hadden: 'waren' } as Record<string, string>)[k.t]!, 'perfectZijn', `“${cap(p.t)}” goes with zijn, not with hebben.`);
      }

      // Everything up to the next comma or joining word.
      const clause = () => {
        let j = i + 1;
        while (s[j] && close(s[j]) && !JOIN.has(s[j]!.t) && !CONJ.has(s[j]!.t)) j++;
        return s.slice(i + 1, j);
      };
      const starts = opens && !CONJ.has(prev?.t ?? '');
      if (next && close(next)) {
        // want ik ziek ben
        if (/^(want|maar)$/.test(k.t) && SUBJECT.has(next.t)) {
          const c = clause().slice(1);
          const verb = c.at(-1);
          if (verb && c.length > 1 && c.length < 6 && c.slice(0, -1).every((x) => !isFinite(x) && !w.closing.has(x.t)) && isFinite(verb) && w.finite.get(verb.t)!.some((v) => PERSON(v, next.t) === verb.t) && !w.closing.has(verb.t))
            put(c[0]!, verb, `${verb.t} ${text.slice(c[0]!.at, end(c.at(-2)!))}`, 'omdatWant', `After “${k.t}” the order is the normal one: the verb comes right after the person.`);
        }
        // Ik opsta om zeven uur
        if (starts && SUBJECT.has(k.t) && k.t !== 'je' && w.split.has(next.t) && !w.closing.has(next.t)) {
          const [prefix, form] = w.split.get(next.t)!;
          const c = clause();
          put(next, c.at(-1)!, `${form}${text.slice(end(next), end(c.at(-1)!))} ${prefix}`, 'separable', `“${cap(next.t)}” comes apart here: ${prefix} goes to the end.`);
        }
        if (k.t === 'te' && w.split.has(next.t) && w.closing.has(next.t)) put(k, next, `${w.split.get(next.t)![0]} te ${w.split.get(next.t)![1]}`, 'separable', `Te goes in the middle of “${next.t}”.`);
        // Werkt je in Amsterdam?
        if (i === 0 && next.t === 'je' && close(s[2]) && /^(in|op|een|ook|dat|graag|vaak|hier|nog|al|elke|morgen|vandaag|nu|naar|met|bij)$/.test(s[2]!.t)) {
          const bad = k.t === 'wilt' ? { right: 'wil' } : wrongForm('jij', k.t, true);
          if (bad) put(k, k, bad.right, 'presentTense', 'When je comes after the verb, the verb has no -t.');
        }
        if (k.t === 'wilt' && prev && !/^(u|je|jij|ge)$/.test(prev.t) && !/^(u|je|jij)$/.test(next.t)) put(k, k, 'wil', 'modalInf', 'Willen has no -t here: hij wil, zij wil.');
        // wij was, wij speelde
        if (starts && /^(wij|we)$/.test(k.t) && w.past.has(next.t) && !/^(en|of)$/.test(prev?.t ?? '')) put(next, next, w.past.get(next.t)!, 'imperfect', `With “${k.t}” it is “${w.past.get(next.t)!}”.`);
        // De ouders wordt, mijn man werk
        if (i === 0 && /^(de|mijn|onze|deze|die)$/.test(k.t) && close(s[2]) && !SUBJECT.has(s[3]?.t ?? '')) {
          const many = w.plural.has(next.t);
          const vs = w.finite.get(s[2]!.t) ?? [];
          if (vs.length && !PAST.includes(s[2]!.t) && (many || w.article.has(next.t))) {
            const right = new Set(vs.map((v) => (many ? v.pl : v.hij)));
            if (right.size === 1 && !right.has(s[2]!.t) && (many || vs.every((v) => v.ik === s[2]!.t))) put(s[2]!, s[2]!, [...right][0]!, 'presentTense', `“${cap(next.t)}” ${many ? 'is more than one' : 'is one person or thing'}, so it is “${[...right][0]!}”.`);
          }
        }
        if (k.t === 'er' && next.t === 'zijn' && s[i + 2]?.t === 'een' && !/^(paar|aantal|heleboel|hoop|beetje|stuk)$/.test(s[i + 3]?.t ?? '')) put(next, next, 'is', 'erUses', 'One thing: “er is een …”.');
        // op acht uur, op half tien, in dinsdag
        if (k.t === 'op' && (next.t === 'half' || s[i + 2]?.t === 'uur') && !s.some((x) => /^(zet|zetten|zette|staat|wekker)$/.test(x.t))) put(k, k, 'om', 'numbersTime', 'With the time of the clock it is om.');
        if (k.t === 'in' && /^(maan|dins|woens|donder|vrij|zater|zon)dag$/.test(next.t)) put(k, k, 'op', 'numbersTime', 'With a day it is op.');
        if (k.t === 'weet' && (next.t === 'als' || (/^(niet|je|u|jij|jullie)$/.test(next.t) && s[i + 2]?.t === 'als'))) {
          const als = next.t === 'als' ? next : s[i + 2]!;
          put(als, als, 'of', 'subordinators', 'When you do not know whether it is so, it is of.');
        }
        // groter als ik
        if (next.t === 'als' && /[a-z]{3}er$/.test(k.t) && [...w.adj.keys()].some((e) => `${e}r` === k.t) && s[i + 2] && clauseEnds(s, i + 3)) put(next, next, 'dan', 'comparative', `“${cap(k.t)} dan”, and “even … als”.`);
        // U moet te rusten, U hoeft niet komen
        if (/^(kan|kun|kunt|kunnen|wil|willen|mag|mogen|moet|moeten)$/.test(k.t)) {
          const c = clause();
          const [te, inf] = [c.at(-2), c.at(-1)];
          if (te?.t === 'te' && w.closing.has(inf!.t) && !inf!.t.startsWith('ge') && c.slice(0, -2).every((x) => !w.closing.has(x.t) && !isFinite(x) && x.t !== 'te' && !/en$/.test(x.t))) put(te, inf!, inf!.raw, 'modalInf', `After “${k.t}” there is no te.`);
        }
        if (/^(hoef|hoeft|hoeven)$/.test(k.t)) {
          const c = clause();
          const inf = c.at(-1);
          if (inf && w.closing.has(inf.t) && /n$/.test(inf.t) && !inf.t.startsWith('ge') && !w.split.has(inf.t) && c.every((x) => x.t !== 'te') && c.some((x) => /^(niet|geen)$/.test(x.t))) put(inf, inf, `te ${inf.raw}`, 'teInfinitive', 'After hoeven comes te.');
        }
        // ik heb zich vergist
        if (starts && /^(ik|wij|we)$/.test(k.t) && isFinite(next)) {
          const zich = clause().find((x) => x.t === 'zich');
          if (zich) put(zich, zich, k.t === 'ik' ? 'me' : 'ons', 'reflexive', `With “${k.t}” it is “${k.t === 'ik' ? 'me' : 'ons'}”.`);
        }
        // het huis die ik
        if (k.t === 'die' && SUBJECT.has(next.t) && prev && w.article.get(prev.t) === 'het' && /^(het|een|dit|dat|ons)$/.test(s[i - 2]?.t ?? '') ) put(k, k, 'dat', 'relativeClause', `“Het ${prev.t}”, so “dat”.`);
        if (/^(\d+|twee|drie|vier|vijf|tien)$/.test(k.t) && next.t === 'kilos') put(next, next, 'kilo', 'numbersTime', 'After a number, kilo stays the same.');
      }

      const pair = `${k.t} ${next?.t ?? ''}`;
      if (next && close(next)) {
        if (/^ben (honger|dorst|haast|zin)$/.test(pair)) put(k, k, 'heb', 'zijnHebben', `In Dutch you have ${next.t}: “ik heb ${next.t}”.`);
        if (pair === 'naar thuis') put(k, next, 'naar huis', 'prepositions', 'Going home is “naar huis”. Being home is “thuis”.');
        if (pair === 'naam heet') put(next, next, 'is', 'wordChoice', '“Mijn naam is …” or “Ik heet …”.');
        if (/^\d+ jaren$/.test(pair) || /^\d+ uren$/.test(pair)) put(next, next, next.t === 'jaren' ? 'jaar' : 'uur', 'numbersTime', `After a number, ${next.t === 'jaren' ? 'jaar' : 'uur'} stays the same: “${k.t} ${next.t === 'jaren' ? 'jaar' : 'uur'}”.`);
        if (/^luister(en|t|de|den)? (muziek|radio|podcasts)$/.test(pair)) put(next, next, `naar ${next.raw}`, 'prepositions', 'You listen to something: “luisteren naar”.');
        if (pair === 'niet een' && s[i + 2] && !/^(beetje|keer|van|paar|enkele|enkel|maar)$/.test(s[i + 2]!.t) && w.article.has(s[i + 2]!.t)) put(k, next, 'geen', 'nietGeen', '“Niet een” becomes “geen”.');
      }

      if (i === 0 && s.length > 3 && /^,\s*\n\s*$/.test(k.gap) && /^\p{Ll}/u.test(k.raw) && !/^(maar|en|of|want)$/.test(k.t)) put(k, k, cap(k.raw), 'spelling', 'After the greeting a new sentence starts, with a capital letter.');
      if (NAMES[k.raw]) put(k, k, NAMES[k.raw]!, 'spelling', 'Languages and places have a capital letter.');
      if (i > 0 && close(k)) {
        if (k.raw === 'Ik') put(k, k, 'ik', 'spelling', 'Inside a sentence ik has no capital letter.');
        if (DAYS.has(k.t) && /^\p{Lu}/u.test(k.raw)) edits.push({ from: k.at, to: end(k), original: k.raw, corrected: k.t, tag: 'spelling', explanation: 'Days and months have no capital letter.' });
      }
      if (register === 'formal' && /^(je|jij|jou|jouw)$/.test(k.t)) put(k, k, k.t === 'jouw' || (k.t === 'je' && next && w.article.has(next.t)) ? 'uw' : 'u', 'politeRegister', 'This text is for someone you do not know well, so use u.');
    });
  }

  // A word nobody knows, one letter away from exactly one that is known.
  for (const x of unknownWords(units, text)) {
    const t = x.toLowerCase();
    if (t.length < 6 || x !== t || w.spelled.has(t)) continue;
    const near = [...w.spelled].filter((y) => y[0] === t[0] && soundsLike(t, y) && !ending(t, y) && !ending(y, t));
    const at = text.search(new RegExp(`(?<!\\p{L})${x.replace(/[-'’]/g, '.')}(?!\\p{L})`, 'u'));
    if (near.length !== 1 || at < 0) continue;
    if (edits.some((e) => at < e.to && at + x.length > e.from)) continue;
    edits.push({ from: at, to: at + x.length, original: x, corrected: near[0]!, tag: 'spelling', explanation: 'Is this the word you meant?', maybe: true });
  }

  const first = /\p{L}/u.exec(text);
  if (first && !/\d/.test(text.slice(0, first.index)) && sentences(text).some((s) => s.length > 3) && first[0] !== first[0].toUpperCase() && !/^['’]/.test(text.trim())) {
    const k = { t: '', raw: /^[\p{L}'’-]+/u.exec(text.slice(first.index))![0], at: first.index, gap: '' };
    put(k, k, cap(k.raw), 'spelling', 'A text starts with a capital letter.');
  }
  return edits.sort((a, b) => a.from - b.from);
}

/** Whether the clause is over at this place. */
const clauseEnds = (s: readonly Token[], i: number) => !s[i] || !/^\s*$/.test(s[i].gap);

/** Two forms of one word: blikje and blikjes, luister and luistert. */
const ending = (a: string, b: string) => a.startsWith(b) && /^(e|s|t|d|n|en)$/.test(a.slice(b.length));

/** What is mixed up in Dutch spelling, each written one way: aa and a, ll and l, ei and ij, d and t, and so on. */
const sound = (s: string) => s.replace(/(.)\1+/g, '$1').replace(/ij/g, 'ei').replace(/au/g, 'ou').replace(/d/g, 't').replace(/v/g, 'f').replace(/z/g, 's').replace(/ch/g, 'g').replace(/ie/g, 'i').replace(/c|ck/g, 'k').replace(/oe/g, 'u');
/** The same word to the ear, or with two letters that changed places. */
export function soundsLike(a: string, b: string): boolean {
  if (a === b) return false;
  if (sound(a) === sound(b)) return true;
  const i = [...a].findIndex((x, n) => x !== b[n]);
  return a.length === b.length && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

export function withEdits(text: string, edits: readonly Edit[]): string {
  let out = '';
  let at = 0;
  for (const e of edits) {
    if (e.from < at || e.maybe) continue;
    out += text.slice(at, e.from) + e.corrected;
    at = e.to;
  }
  return out + text.slice(at);
}
