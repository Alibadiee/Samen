import { PHRASE_UNIT, PHRASES } from '../content/phrases';
import type { Dialogue, LexemeEntry, Unit } from '../content/schema';
import { lemmaLabel } from '../content/spoken';
import { STORIES, type Story } from '../content/stories';
import type { ProfileState } from '../core/fold';
import { opened } from './evening';
import { seededShuffle } from './coop';
import { lexemeOf } from './planner';
import type { CardState } from './srs';

/**
 * Luister mee: Dutch for the ears only, for cooking, walking or the train. Nothing has to be read or pressed. Words the
 * learner has met are said with their meaning and time to think and to repeat, and come back once the other way round.
 * In between is a conversation: first as it is, then line by line with the English.
 */
export type Track =
  | { kind: 'word'; id: string; l: LexemeEntry; /** Which side is said first. */ ask: 'nl' | 'en' }
  | { kind: 'talk'; talk: Dialogue; /** Where it is acted out. */ story?: Story; unit?: number };

/** One moment: something that is said, or a silence. */
export type Beat =
  | { say: 'nl' | 'en'; text: string; speaker?: string; voice?: 'female' | 'male'; /** The line of the conversation. */ line?: number; shows?: 'answer' }
  | { pause: number; /** What the silence is for. */ why?: 'think' | 'repeat' };

export const LISTEN_MINUTES = [5, 10, 20];
/** Words before each conversation. */
export const GROUP = 5;

const THINK = 2500;
/** Time to say a line aloud, unhurried. */
export const repeatMs = (text: string) => 1200 + text.length * 90;
/** A rough time for a line, at a calm speed. */
const sayMs = (text: string) => 400 + text.length * 75;

/** English as it is said: "(male) neighbour; man" has no brackets or semicolons aloud. */
export const aloud = (en: string) => en.replace(/[()“”]/g, '').replace(/\s*[;/]\s*/g, ', ').trim();

export function beatsOf(t: Track, english: boolean): Beat[] {
  if (t.kind === 'word') {
    const nl = lemmaLabel(t.l);
    const en = aloud(t.l.en);
    // Without an English voice, asking in English would be a silence.
    if (t.ask === 'en' && english) return [{ say: 'en', text: en }, { pause: repeatMs(nl) + 1000, why: 'think' }, { say: 'nl', text: nl, shows: 'answer' }, { pause: repeatMs(nl), why: 'repeat' }, { say: 'nl', text: nl, shows: 'answer' }, { pause: 700 }];
    return [
      { say: 'nl', text: nl },
      { pause: THINK, why: 'think' },
      ...(english ? [{ say: 'en', text: en, shows: 'answer' } as const] : []),
      { say: 'nl', text: nl, shows: 'answer' },
      { pause: 500 },
      { say: 'nl', text: t.l.example.nl, shows: 'answer' },
      { pause: repeatMs(t.l.example.nl), why: 'repeat' },
    ];
  }
  const voiceOf = Object.fromEntries(t.talk.speakers.map((s) => [s.name, s.voice]));
  const lines = t.talk.lines.map((l, line) => ({ say: 'nl' as const, text: l.nl, speaker: l.speaker, voice: voiceOf[l.speaker], line }));
  return [
    ...(english ? [{ say: 'en' as const, text: aloud(t.talk.setting) }, { pause: 500 }] : []),
    ...lines.flatMap((b): Beat[] => [b, { pause: 350 }]),
    { pause: 1200 },
    // Without English, the second time is for saying it along.
    ...lines.flatMap((b): Beat[] => [b, ...(english ? [{ pause: 250 }, { say: 'en' as const, text: aloud(t.talk.lines[b.line]!.en), line: b.line, shows: 'answer' as const }, { pause: 500 }] : [{ pause: repeatMs(b.text), why: 'repeat' as const }])]),
    { pause: 800 },
  ];
}

export const trackMs = (t: Track, english: boolean) => beatsOf(t, english).reduce((ms, b) => ms + ('pause' in b ? b.pause : sayMs(b.text)), 0);

/** Words worth hearing, the shakiest first: trouble words, what was met today, then whatever is closest to being forgotten. */
export function wordsToHear(st: ProfileState, cards: ReadonlyMap<string, CardState>, dayStart: number): string[] {
  const met = Object.keys(st.reviewsByCard).filter((id) => id.endsWith(':r') && st.reviewsByCard[id]!.length);
  const rank = (id: string) => {
    const c = cards.get(id);
    if (c?.isLeech) return -2;
    if (Math.min(...st.reviewsByCard[id]!.map((l) => l.wall)) >= dayStart) return -1;
    return c?.retrievability ?? 0;
  };
  return met
    .map((id) => [id, rank(id)] as const)
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    .map(([id]) => id.slice(0, -2));
}

/** Conversations the learner can follow: of the units that are open, and the stories, turn by turn. */
function talks(units: readonly Unit[], st: ProfileState, seed: string): Track[] {
  const open = opened(units, st);
  const ours = seededShuffle(open.slice(-8), `${seed}u`).map((u): Track => ({ kind: 'talk', talk: u.dialogue, unit: u.number }));
  // Harder stories come with the later units.
  const upTo = open.at(-1)?.number ?? 1;
  const fits = STORIES.filter((s) => s.level === 'A1.2' || (s.level === 'A2.1' && upTo > 4) || upTo > 8);
  const stories = seededShuffle(fits, `${seed}s`).map((s): Track => ({ kind: 'talk', talk: s, story: s }));
  return Array.from({ length: Math.max(ours.length, stories.length) }, (_, i) => [stories[i], ours[i]]).flat().filter((t) => t !== undefined);
}

/**
 * What is heard in this many minutes. Groups of words with a conversation after each, and then the same words again from
 * English to Dutch. Someone who has met few words hears everyday phrases too.
 */
export function makeTape(p: { units: readonly Unit[]; st: ProfileState; cards: ReadonlyMap<string, CardState>; dayStart: number; minutes: number; english: boolean; seed: string }): Track[] {
  const known = wordsToHear(p.st, p.cards, p.dayStart);
  const has = new Set(known);
  const pool = [...known, ...PHRASES.map((l) => `w:${PHRASE_UNIT}:${l.id}`).filter((id) => !has.has(id))];
  const conversations = talks(p.units, p.st, p.seed);
  const tape: Track[] = [];
  const end = p.minutes * 60_000;
  let ms = 0;
  /** False once the time is up. The last track is played to its end. */
  const add = (t: Track) => {
    if (ms >= end) return false;
    tape.push(t);
    ms += trackMs(t, p.english);
    return true;
  };
  for (let g = 0; ms < end; g++) {
    const group = pool.slice(g * GROUP, (g + 1) * GROUP).flatMap((id): Track[] => {
      const l = lexemeOf(p.units, id)?.lexeme;
      return l ? [{ kind: 'word', id, l, ask: 'nl' }] : [];
    });
    const talk = conversations[g % Math.max(1, conversations.length)];
    if (!group.length && !talk) break;
    for (const t of seededShuffle(group, `${p.seed}${g}`)) add(t);
    if (talk) add(talk);
    if (p.english) for (const t of seededShuffle(group, `${p.seed}${g}b`)) add({ ...t, ask: 'en' } as Track);
  }
  return tape;
}
