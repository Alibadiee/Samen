import { CHAPTERS, NARRATOR, type Chapter } from '../content/book';
import { PHRASE_UNIT, PHRASES } from '../content/phrases';
import type { Dialogue, LexemeEntry, Unit } from '../content/schema';
import { lemmaLabel } from '../content/spoken';
import { STORIES, type Story } from '../content/stories';
import type { ProfileState } from '../core/fold';
import { chapterKey } from './chapters';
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
  | { kind: 'talk'; talk: Dialogue; /** Where it is acted out. */ story?: Story; unit?: number }
  /** A chapter of the book that was read before. */
  | { kind: 'chapter'; chapter: Chapter };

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
  if (t.kind === 'chapter')
    // Once through: whoever hears this has read it already.
    return [
      ...(english ? [{ say: 'en' as const, text: `Chapter ${CHAPTERS.indexOf(t.chapter) + 1}. ${aloud(t.chapter.titleEn)}` }, { pause: 500 }] : []),
      ...t.chapter.text.flat().flatMap((s, line): Beat[] => [{ say: 'nl', text: s.nl, ...NARRATOR, line }, { pause: 400 }, ...(english ? [{ say: 'en' as const, text: aloud(s.en), line, shows: 'answer' as const }, { pause: 400 }] : [])]),
      { pause: 1200 },
    ];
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

/** What is heard at every moment of one long recording. */
export interface Cue {
  from: number;
  track: number;
  beat: Beat;
}
export const cueAt = (cues: readonly Cue[], seconds: number) => Math.max(0, cues.findLastIndex((c) => c.from <= seconds + 0.01));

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

/** What the learner can follow: stories, chapters already read, and conversations of the units that are open, turn by turn. */
function talks(units: readonly Unit[], st: ProfileState, seed: string): Track[] {
  const open = opened(units, st);
  const ours = seededShuffle(open.slice(-8), `${seed}u`).map((u): Track => ({ kind: 'talk', talk: u.dialogue, unit: u.number }));
  // Harder stories come with the later units.
  const upTo = open.at(-1)?.number ?? 1;
  const fits = STORIES.filter((s) => s.level === 'A1.2' || (s.level === 'A2.1' && upTo > 4) || upTo > 8);
  const stories = seededShuffle(fits, `${seed}s`).map((s): Track => ({ kind: 'talk', talk: s, story: s }));
  const read = seededShuffle(chaptersRead(st), `${seed}c`).map((chapter): Track => ({ kind: 'chapter', chapter }));
  return Array.from({ length: Math.max(ours.length, stories.length, read.length) }, (_, i) => [stories[i], read[i], ours[i]]).flat().filter((t) => t !== undefined);
}

export const chaptersRead = (st: Pick<ProfileState, 'exerciseLastWall'>): Chapter[] => CHAPTERS.filter((c) => st.exerciseLastWall[chapterKey(c.id)] !== undefined);

/** The book as far as it was read: the last chapters that fit in this many minutes, in the order of the story. */
export function bookTape(st: Pick<ProfileState, 'exerciseLastWall'>, minutes: number, english: boolean): Track[] {
  const tape: Track[] = [];
  let ms = 0;
  for (const chapter of chaptersRead(st).reverse()) {
    if (ms >= minutes * 60_000) break;
    const t: Track = { kind: 'chapter', chapter };
    tape.unshift(t);
    ms += trackMs(t, english);
  }
  return tape;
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
