import type { Roleplay, Unit } from '../content/schema';
import { rolePartner, type SpokenLine } from '../content/spoken';
import type { Place } from '../content/stories';
import { sorryOf, type Talk, type Turn } from '../content/talks';
import { glossaryFor, lookUp } from './glossary';
import { sameMeaning, understand, wordsOf, type Understood } from './talk';

/**
 * The roleplay of a unit as a conversation like the ones in "Just talk": the same screen, the same help, and the other person
 * only goes on when they understood something. Until then a roleplay went on whatever was typed.
 */
export function roleTalk(rp: Roleplay, place: Place, phone: boolean): Talk {
  const { speaker, voice } = rolePartner(rp);
  const turns = rp.script.map((s, i): [string, Turn] => [`t${i}`, { nl: s.partner, en: s.partnerEn, task: s.hintEn, replies: [{ keys: [], say: s.expected, to: i + 1 < rp.script.length ? `t${i + 1}` : '' }] }]);
  return {
    id: 'tk-role',
    title: '',
    titleEn: '',
    level: 'A2.1',
    place,
    phone,
    setting: rp.setting,
    you: 'yourself',
    who: { name: speaker, role: rp.partnerRole, voice },
    formal: rp.script.some((s) => /\b(u|uw)\b/i.test(s.partner)),
    start: 't0',
    turns: Object.fromEntries(turns),
  };
}

/** The other person's name on the screen: "Daan, a friendly colleague." is Daan, "The stall holder." is Stall holder. */
export function partnerLabel({ partnerRole }: Pick<Roleplay, 'partnerRole'>): string {
  const s = partnerRole.split(',')[0]!.replace(/\.$/, '').replace(/^(The|An?|Your neighbour|Your) /, '').split(/ (?:who|that|at|of|looking) /)[0]!;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The same person in the middle of an English sentence about them: Daan, or the stall holder. */
export function partnerInText(rp: Pick<Roleplay, 'partnerRole'>): string {
  const s = partnerLabel(rp);
  return /^(Daan|Marieke|Kees|Mevrouw|Juf)\b/.test(s) ? s : `The ${s.startsWith('GP') ? s : s.charAt(0).toLowerCase() + s.slice(1)}`;
}

const SMALL = new Set('ik je jij u de het een en is in op te van dat die er'.split(' '));

/** Understood when it comes down to an example, shares a word that matters with one, or is a sentence of its own in Dutch. */
export function hearsRole(units: readonly Unit[], turn: Pick<Turn, 'replies'>, heard: readonly string[]): Understood {
  const reply = turn.replies?.[0];
  if (!reply) return null;
  const g = glossaryFor(units);
  const asks = understand({ replies: [{ ...reply, keys: [['\u0000']] }] }, heard) === 'again';
  for (const text of heard) {
    const words = wordsOf(text);
    if (!words.length) continue;
    if (sameMeaning(text, reply.say)) return { reply, text };
    if (asks) continue;
    const shared = reply.say.some((s) => wordsOf(s).some((w) => !SMALL.has(w) && words.includes(w)));
    const dutch = words.filter((w) => lookUp(g, w)).length / words.length;
    if (dutch >= 0.6 && (shared || words.length >= 3)) return { reply, text };
  }
  return asks ? 'again' : null;
}

/** What can be heard besides the partner's own lines: how you could answer, and that they did not get it. */
export function roleLines(u: Pick<Unit, 'roleplay'>): SpokenLine[] {
  const t = roleTalk(u.roleplay, 'office', false);
  return [...u.roleplay.script.flatMap((s) => s.expected.map((text) => ({ text }))), { text: sorryOf(t), speaker: t.who.name, voice: t.who.voice }];
}
