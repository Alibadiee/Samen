import type { Exercise, Lesson, Unit } from '../content/schema';
import { PHRASES, phraseId } from '../content/phrases';
import type { GrammarTag } from '../content/taxonomy';
import type { ProfileState } from '../core/fold';
import { currentLesson } from './street';
import { lessonKey, lexemeOf, openedUnits, WEAK_TAG_MIN_ERRORS } from './planner';
import { parseCardId, cardStates, unitWordCards, type CardState } from './srs';
import { strengthOf } from './strength';
import { TALKS, type Talk } from '../content/talks';
import { ladderFor } from './gym';
import { OWN_UNIT, ownId } from './ownWords';
import { earsFor } from './sounds';
import { ownSentences, sentenceWith } from './sentences';
import { LEVELS, TALK_UNIT, talkFor } from './talk';

/**
 * One evening, from the first word to the last. The learner picks how long it lasts; each block ends at a time on that
 * clock, not after a number of tasks, so a block that has little to do gives its time to the next one and the evening
 * always fills the time that was asked for.
 */
export type BlockKind = 'warm' | 'words' | 'lesson' | 'break' | 'more' | 'speak' | 'fix' | 'extra' | 'wrap';

export interface Block {
  kind: BlockKind;
  /** Planned minutes. */
  minutes: number;
}

export const BLOCK_NAMES: Record<BlockKind, string> = {
  warm: 'Warm up',
  words: 'New words',
  lesson: 'Lesson',
  break: 'Short break',
  more: 'Second part',
  speak: 'Speak',
  fix: 'Fix mistakes',
  extra: 'One more part',
  wrap: 'Look back',
};

const LONG: Block[] = [
  { kind: 'warm', minutes: 8 },
  { kind: 'words', minutes: 8 },
  { kind: 'lesson', minutes: 15 },
  { kind: 'break', minutes: 2 },
  { kind: 'more', minutes: 10 },
  { kind: 'speak', minutes: 10 },
  { kind: 'fix', minutes: 5 },
  { kind: 'extra', minutes: 0 },
  { kind: 'wrap', minutes: 2 },
];
const SHORT: Block[] = [
  { kind: 'warm', minutes: 5 },
  { kind: 'words', minutes: 5 },
  { kind: 'lesson', minutes: 12 },
  { kind: 'speak', minutes: 5 },
  { kind: 'fix', minutes: 2 },
  { kind: 'extra', minutes: 0 },
  { kind: 'wrap', minutes: 1 },
];
/** A busy night: the words that are due and a few new ones. No lesson, so nothing is left half done. */
const QUICK: Block[] = [
  { kind: 'warm', minutes: 5 },
  { kind: 'words', minutes: 3 },
  { kind: 'fix', minutes: 1 },
  { kind: 'extra', minutes: 0 },
  { kind: 'wrap', minutes: 1 },
];
/** Length of a quick evening; anything below QUICK_BELOW is one. */
export const QUICK_MINUTES = 10;
const QUICK_BELOW = 15;
/** From this length on there is a break and a second lesson part. */
export const LONG_FROM = 45;

/** The blocks of an evening of this many minutes. The break and the look back keep their length; the rest stretches. */
export function blocksFor(minutes: number): Block[] {
  const base = minutes >= LONG_FROM ? LONG : minutes < QUICK_BELOW ? QUICK : SHORT;
  const fixed = (b: Block) => b.kind === 'break' || b.kind === 'wrap';
  const kept = base.filter(fixed).reduce((n, b) => n + b.minutes, 0);
  const rest = base.reduce((n, b) => n + b.minutes, 0) - kept;
  const scale = Math.max(0, minutes - kept) / rest;
  return base.map((b) => (fixed(b) ? b : { ...b, minutes: b.minutes * scale }));
}

/** An evening in progress. Kept on the device and synced with the places in lessons, so it carries on anywhere. */
export interface Evening {
  v: 1;
  day: string;
  minutes: number;
  /** Minutes added after the look back. */
  more: number;
  /** Position in blocksFor(minutes). */
  block: number;
  /** Time spent practising so far. */
  ms: number;
  answered: number;
  right: number;
  /** New words and phrases met tonight, as card ids without the direction. */
  words: string[];
  /** Exercises answered wrong tonight and not yet put right, as "<unit>/<exercise>". */
  misses: string[];
  /** Lessons finished tonight. */
  lessons: string[];
  startXp: number;
  /** XP earned and not yet written down. */
  owed: number;
  done: boolean;
  at: number;
}

const MIN = 60_000;

export function newEvening(day: string, minutes: number, startXp: number, now: number): Evening {
  return { v: 1, day, minutes, more: 0, block: 0, ms: 0, answered: 0, right: 0, words: [], misses: [], lessons: [], startXp, owed: 0, done: false, at: now };
}

/** Tonight's evening as it was kept. One that runs past midnight is still tonight's. */
export function readEvening(raw: unknown, day: string, now: number): Evening | null {
  const e = raw as Partial<Evening> | null;
  if (!e || e.v !== 1 || [e.minutes, e.more, e.block, e.ms, e.answered, e.right, e.startXp, e.owed, e.at].some((n) => typeof n !== 'number')) return null;
  if (e.day !== day && (e.done || now - e.at! > 3 * 60 * MIN)) return null;
  if (!Array.isArray(e.words) || !Array.isArray(e.misses) || !Array.isArray(e.lessons)) return null;
  return blocksFor(e.minutes!)[e.block!] ? (e as Evening) : null;
}

type Clock = Pick<Evening, 'minutes' | 'more' | 'block'>;

/** The blocks of this evening, with the minutes that were added to it. */
export const blocksOf = (e: Clock): Block[] => blocksFor(e.minutes).map((b) => (b.kind === 'extra' ? { ...b, minutes: b.minutes + e.more } : b));
export const blockOf = (e: Clock): Block => blocksOf(e)[e.block]!;
export const totalMinutes = (e: Clock) => e.minutes + e.more;

/** When a block should be over, on the clock of the evening. */
export function blockEnds(e: Clock, block = e.block): number {
  return blocksOf(e).slice(0, block + 1).reduce((n, b) => n + b.minutes, 0) * MIN;
}

/** When practising stops and the look back begins. */
export const practiceEnds = (e: Clock) => blockEnds(e, blocksFor(e.minutes).length - 2);

/** Ten more minutes after the look back, whenever it was reached. */
export function tenMore(e: Evening): Evening {
  const short = e.ms / MIN + 10 - practiceEnds(e) / MIN;
  return { ...e, more: Math.max(1, Math.round(e.more + short)), block: blocksFor(e.minutes).length - 2, done: false };
}

/** The same evening with another length: it goes on in the same kind of block. */
export function resize(e: Evening, minutes: number): Evening {
  if (minutes === e.minutes) return e;
  const kind = blockOf(e).kind;
  const blocks = blocksFor(minutes);
  const same = blocks.findIndex((b) => b.kind === kind);
  return { ...e, minutes, block: same >= 0 ? same : Math.max(0, blocks.findIndex((b) => b.kind === 'lesson')) };
}

/**
 * Whether to leave the block now. `at` is where the learner stands: between two tasks, or at the end of a lesson part,
 * which is the better place to stop. A lesson may run on for two minutes to get there. `nextMs` is how long the next
 * task usually takes, so a long text is not begun in the last minute.
 */
export function mustLeave(e: Evening, at: 'task' | 'part', nextMs = 0): boolean {
  const { kind } = blockOf(e);
  if (kind === 'wrap') return false;
  if (e.ms + nextMs / 2 >= practiceEnds(e)) return true;
  const end = blockEnds(e);
  if (kind === 'lesson' || kind === 'more') return e.ms >= (at === 'part' ? end - MIN : end + 2 * MIN);
  return e.ms >= end;
}

/** The next block with enough time left on the clock to be worth starting. The look back always comes. */
export function nextBlock(e: Evening): number {
  const blocks = blocksOf(e);
  for (let i = e.block + 1; i < blocks.length - 1; i++) {
    const { kind } = blocks[i]!;
    if (e.ms >= practiceEnds(e)) break;
    // With the words done early, a quick evening is over early too.
    if (kind === 'extra' && !e.more && e.minutes < QUICK_BELOW) break;
    // A break only when there was something to rest from.
    if (kind === 'break' && e.ms < 15 * MIN) continue;
    const least = kind === 'break' || kind === 'fix' ? 1 : kind === 'lesson' || kind === 'more' || kind === 'extra' ? 3 : 2;
    if (blockEnds(e, i) - e.ms >= least * MIN) return i;
  }
  return blocks.length - 1;
}

export interface Work {
  unit: Unit;
  lessonId: string;
  lesson?: Lesson;
  again?: boolean;
}

/** The next lesson, the test of a unit just finished, or, after the last house, the lesson done longest ago. */
export function nextWork(units: readonly Unit[], st: ProfileState): Work | undefined {
  const next = currentLesson(units, st);
  const doneAll = (u: Unit) => u.lessons.every((l) => st.lessons[lessonKey(u.id, l.id)]);
  const before = next ? units.filter((u) => u.number < next.unit.number).at(-1) : units.at(-1);
  if (before && doneAll(before) && !st.lessons[lessonKey(before.id, 'test')]) return { unit: before, lessonId: 'test' };
  if (next) return { unit: next.unit, lessonId: next.lesson.id, lesson: next.lesson };
  const done = units
    .flatMap((unit) => unit.lessons.map((lesson) => ({ unit, lesson, lessonId: lesson.id, again: true, last: st.lessons[lessonKey(unit.id, lesson.id)]?.lastWall ?? 0 })))
    // The exam levels are what needs keeping up.
    .filter((x) => x.unit.level === 'B1')
    .sort((a, b) => a.last - b.last || a.unit.number - b.unit.number);
  return done[0];
}

/**
 * What a lesson block of the evening works on. An hour has room for more lessons than ten new words a night can keep up
 * with. So the first lesson of an evening always comes, and more of them only while the words of the unit keep pace.
 * Otherwise lessons with a half-lit window are done again, and without any there is a mix of practice (undefined).
 * Outside the evening every lesson can be opened at any time.
 */
export function workFor(t: Tonight, doneTonight: number): Work | undefined {
  const next = nextWork(t.units, t.st);
  if (!next || next.again || doneTonight === 0) return next;
  const met = (u: Unit) => {
    const words = unitWordCards(u).filter(({ ref }) => ref.direction === 'r');
    return words.filter(({ ref }) => t.cards.has(ref.cardId)).length / words.length;
  };
  const at = next.unit.lessons.filter((l) => t.st.lessons[lessonKey(next.unit.id, l.id)]).length;
  const before = t.units.filter((u) => u.number < next.unit.number && u.lessons.some((l) => t.st.lessons[lessonKey(u.id, l.id)])).at(-1);
  if (at > 0 ? met(next.unit) >= (at - 1) / 8 : !before || met(before) >= 0.75) return next;
  return opened(t.units, t.st)
    .flatMap((unit) => unit.lessons.map((lesson) => ({ unit, lesson, lessonId: lesson.id, again: true, done: t.st.lessons[lessonKey(unit.id, lesson.id)] })))
    .filter((x) => x.done && !x.done.lit && x.done.lastWall < t.dayStart)
    .sort((a, b) => a.done!.lastWall - b.done!.lastWall)[0];
}

export function opened(units: readonly Unit[], st: ProfileState): Unit[] {
  return openedUnits({
    units,
    completedLessonIds: new Set(Object.keys(st.lessons)),
    startUnitId: st.placement?.startUnitId ?? st.settings.startUnitId ?? units[0]!.id,
    testedOutUnitIds: st.placement?.testedOutUnitIds ?? [],
  });
}

export interface Picked {
  unitId: string;
  exercise: Exercise;
}

/** Exercises of finished lessons that were left out to keep the lesson short, in course order. */
function leftOver(units: readonly Unit[], st: ProfileState): Set<string> {
  const out = new Set<string>();
  for (const u of units)
    for (const l of u.lessons)
      if (st.lessons[lessonKey(u.id, l.id)]) for (const id of l.steps) if (st.exerciseLastWall[`${u.id}/${id}`] === undefined) out.add(`${u.id}/${id}`);
  return out;
}

/**
 * Exercises from the units reached, not answered since `since`. First what finished lessons left out and what was done
 * longest ago, in turn, then the ones of lessons still to come and of units that were skipped, the latest unit first.
 */
export function pickExercises(units: readonly Unit[], st: ProfileState, since: number, want: (e: Exercise) => boolean, max: number): Picked[] {
  const last = (p: Picked) => st.exerciseLastWall[`${p.unitId}/${p.exercise.id}`] ?? Infinity;
  const all = opened(units, st)
    .flatMap((u) => u.exercises.filter(want).map((exercise) => ({ unitId: u.id, exercise })))
    .filter((p) => !(last(p) >= since && last(p) !== Infinity))
    .map((p, i) => ({ p, i, last: last(p) }))
    .sort((a, b) => (a.last === b.last ? a.i - b.i : a.last - b.last))
    .map((x) => x.p);
  const left = leftOver(units, st);
  const isLeft = (p: Picked) => left.has(`${p.unitId}/${p.exercise.id}`);
  const fresh = all.filter(isLeft);
  const rest = all.filter((p) => !isLeft(p));
  const done = rest.filter((p) => last(p) !== Infinity);
  const turns = Array.from({ length: Math.max(fresh.length, done.length) }, (_, i) => [fresh[i], done[i]]).flat().filter((p): p is Picked => !!p);
  // Of houses that were skipped at the start, the nearest first: the first ones are far too easy by then.
  const number = new Map(units.map((u) => [u.id, u.number]));
  const never = rest.filter((p) => last(p) === Infinity).sort((a, b) => number.get(b.unitId)! - number.get(a.unitId)!);
  return [...turns, ...never].slice(0, max);
}

export const isSpeaking = (e: Exercise) => e.kind === 'shadowing' || e.kind === 'speakAnswer' || (e.kind === 'dialogueComplete' && e.skill === 'speaking');
/** Listening that is about understanding; writing down what was said stays inside the lessons. */
export const isListening = (e: Exercise) => e.kind === 'listenChoose' || e.kind === 'minimalPair';

/** For each mistake of tonight, another question on the same point; the same question only when there is no other. */
export function fixesFor(units: readonly Unit[], st: ProfileState, misses: readonly string[], since: number, max = 10): (Picked & { fixes: string })[] {
  const used = new Set<string>();
  const out: (Picked & { fixes: string })[] = [];
  for (const id of misses.slice(-max)) {
    const [unitId, exId] = id.split('/') as [string, string];
    const missed = units.find((u) => u.id === unitId)?.exercises.find((e) => e.id === exId);
    if (!missed) continue;
    const tag = missed.tags[0];
    const other = pickExercises(units, st, since, (e) => e.kind !== 'shadowing' && !!tag && e.tags.includes(tag), 40).find((p) => !used.has(`${p.unitId}/${p.exercise.id}`));
    const pick = other ?? { unitId, exercise: missed };
    used.add(`${pick.unitId}/${pick.exercise.id}`);
    out.push({ ...pick, fixes: id });
  }
  return out;
}

const DAY = 86_400_000;

/**
 * Grammar points due for a refresh, longest overdue first. Like the words, a point that goes well comes back later:
 * after two weeks, one week or two days, by how the last answers on it went.
 */
export function grammarDue(st: ProfileState, now: number): GrammarTag[] {
  return Object.entries(st.tagHistory)
    .flatMap(([tag, all]) => {
      if (all.length < 3 || SMALL.has(tag)) return [];
      const recent = all.slice(-8);
      const ok = recent.filter((h) => h.ok).length / recent.length;
      const over = now - all.at(-1)!.wall - (ok >= 0.85 ? 14 : ok >= 0.65 ? 7 : 2) * DAY;
      return over >= 0 ? [{ tag: tag as GrammarTag, over }] : [];
    })
    .sort((a, b) => b.over - a.over || (a.tag < b.tag ? -1 : 1))
    .map((x) => x.tag);
}

/** Words learnt together in one group. */
export const WORD_GROUP = 5;
/** New words a day. Each is learnt in both directions. */
export const NEW_WORDS_PER_DAY = 10;

/** Everyday phrases a day, on top of the words. */
export const NEW_PHRASES_PER_DAY = 3;

const without = (cardId: string) => cardId.slice(0, -2);

/** Words of the opened units not met yet, in teaching order, as card ids without a direction. */
export function newWords(units: readonly Unit[], st: ProfileState, cards: ReadonlyMap<string, CardState>, max: number): string[] {
  // Units the placement test skipped come last: most of their words are known.
  const tested = new Set(st.placement?.testedOutUnitIds ?? []);
  const all = opened(units, st);
  return [...all.filter((x) => !tested.has(x.id)), ...all.filter((x) => tested.has(x.id))]
    .flatMap((u) => unitWordCards(u).filter(({ ref }) => ref.direction === 'r' && !cards.has(ref.cardId)))
    .slice(0, max)
    .map(({ ref }) => without(ref.cardId));
}

/** New words the learner asked for: their own ones, and words of any house saved with the star. They come first. */
function wanted(units: readonly Unit[], st: ProfileState, cards: ReadonlyMap<string, CardState>): string[] {
  const starred = Object.entries(st.starred)
    .sort((a, b) => a[1] - b[1])
    .map(([id]) => id)
    .filter((id) => units.some((u) => id.startsWith(`w:${u.id}:`)) && lexemeOf(units, id));
  return [...Object.keys(st.ownWords).map(ownId), ...starred].filter((id) => !cards.has(`${id}:r`));
}

/** Words met on an earlier evening and not yet asked the other way round, from English to Dutch. The night in between is what makes it stick. */
function toRecall(st: ProfileState, dayStart: number): string[] {
  return Object.entries(st.reviewsByCard)
    .filter(([id, logs]) => id.endsWith(':r') && logs.length > 0 && !st.reviewsByCard[`${without(id)}:p`]?.length)
    .map(([id, logs]) => ({ id: without(id), met: Math.min(...logs.map((l) => l.wall)) }))
    .filter((x) => x.met < dayStart)
    .sort((a, b) => a.met - b.met || (a.id < b.id ? -1 : 1))
    .map((x) => x.id);
}

/** How long this learner takes for one review, from the last ones; twelve seconds until there are enough. */
export function reviewSeconds(st: ProfileState): number {
  const all = Object.values(st.reviewsByCard).flat();
  if (all.length < 30) return 12;
  const recent = all.sort((a, b) => a.wall - b.wall).slice(-200).map((r) => r.durationMs / 1000).sort((a, b) => a - b);
  // A little for reading the answer and moving on.
  return Math.min(30, Math.max(5, recent[Math.floor(recent.length / 2)]! + 3));
}

/** Everything the evening chooses from, worked out from the learner's progress so far. */
export interface Tonight {
  units: readonly Unit[];
  st: ProfileState;
  now: number;
  /** Start of the learner's day. */
  dayStart: number;
  cards: Map<string, CardState>;
  /** Words to review, the ones closest to being forgotten first. Trouble words have their own practice. */
  due: string[];
  /** Those that were waiting before tonight. */
  waiting: number;
  leeches: string[];
  /** Trouble words whose time has come, as card ids without a direction, the weakest first. */
  slipping: string[];
  /** New words for tonight, as card ids without a direction. */
  fresh: string[];
  /** New everyday phrases for tonight. */
  phrases: string[];
  /** Words and phrases met before tonight, to be said in Dutch for the first time. */
  recall: string[];
  /** Weak grammar points, weakest first. */
  weak: GrammarTag[];
}

/** De or het and spelling come with the words. Slips there are shown where they happen and get no drills of their own. */
const SMALL = new Set<string>(['article', 'spelling']);

/**
 * How much of tonight's new words there is room for. All of them while the words that are waiting fit in the warm up, half
 * up to one and a half times as many, and none above that: after a break the evenings catch up first. A fixed number stopped the new words
 * for weeks at a time in a long evening that had room for both.
 */
export function roomForNew(t: Pick<Tonight, 'waiting' | 'st'>, minutes: number): 0 | 0.5 | 1 {
  const warm = (blocksFor(minutes).find((b) => b.kind === 'warm')!.minutes * 60) / reviewSeconds(t.st);
  return t.waiting <= warm ? 1 : t.waiting <= 1.5 * warm ? 0.5 : 0;
}
/** The new words and phrases of tonight, as far as there is room. */
export function freshFor(t: Pick<Tonight, 'waiting' | 'st' | 'fresh' | 'phrases'>, minutes: number): Pick<Tonight, 'fresh' | 'phrases'> {
  const room = roomForNew(t, minutes);
  return room === 1 ? { fresh: t.fresh, phrases: t.phrases } : { fresh: room ? t.fresh.slice(0, Math.max(0, t.fresh.length - WORD_GROUP)) : [], phrases: [] };
}

export function tonightOf(units: readonly Unit[], st: ProfileState, now: number, dayStart: number, weakScores: Readonly<Record<string, number>>): Tonight {
  const cards = cardStates(st.reviewsByCard, st.settings.targetRetention, now);
  // A word of their own that was taken away does not come back.
  for (const id of cards.keys()) {
    const ref = parseCardId(id);
    if (ref?.unitId === OWN_UNIT && !st.ownWords[ref.lexemeId]) cards.delete(id);
  }
  const all = [...cards.values()];
  const due = all
    .filter((c) => c.isDue && !c.isLeech)
    .sort((a, b) => a.retrievability - b.retrievability || a.card.due.getTime() - b.card.due.getTime() || (a.cardId < b.cardId ? -1 : 1))
    .map((c) => c.cardId);
  const today = new Set<string>();
  for (const [id, logs] of Object.entries(st.reviewsByCard)) if (id.endsWith(':r') && logs.length && Math.min(...logs.map((l) => l.wall)) >= dayStart) today.add(without(id));
  const phrasesToday = PHRASES.filter((l) => today.has(phraseId(l))).length;
  const room = Math.max(0, NEW_WORDS_PER_DAY - (today.size - phrasesToday));
  const asked = wanted(units, st, cards).slice(0, Math.min(room, WORD_GROUP));
  return {
    units,
    st,
    now,
    dayStart,
    cards,
    due,
    waiting: due.filter((id) => (cards.get(id)!.card.last_review?.getTime() ?? 0) < dayStart).length,
    leeches: all.filter((c) => c.isLeech).map((c) => c.cardId).sort(),
    slipping: [...new Set(all.filter((c) => c.isLeech && c.isDue && (c.card.last_review?.getTime() ?? 0) < dayStart).sort((a, b) => a.retrievability - b.retrievability || (a.cardId < b.cardId ? -1 : 1)).map((c) => without(c.cardId)))],
    fresh: [...asked, ...newWords(units, st, cards, NEW_WORDS_PER_DAY + asked.length).filter((id) => !asked.includes(id))].slice(0, room),
    phrases: PHRASES.map(phraseId).filter((id) => !cards.has(`${id}:r`)).slice(0, Math.max(0, NEW_PHRASES_PER_DAY - phrasesToday)),
    recall: toRecall(st, dayStart).slice(0, NEW_WORDS_PER_DAY + NEW_PHRASES_PER_DAY),
    weak: Object.entries(weakScores)
      .filter(([tag, n]) => n >= WEAK_TAG_MIN_ERRORS && !SMALL.has(tag))
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, 2)
      .map(([tag]) => tag as GrammarTag),
  };
}

export type Item =
  /** `reviews`: how often it was asked before, which decides how it is asked now. */
  | { kind: 'card'; cardId: string; again?: boolean; reviews?: number; /** Asked without choices: it is a trouble word. */ trouble?: boolean }
  /** New words or phrases as flashcards, passed one after another. */
  | { kind: 'deck'; words: string[]; /** Words that keep slipping away, to look at again. Nothing is learned new here. */ trouble?: boolean }
  /** The new words of a deck once more, to put with their meaning. */
  | { kind: 'match'; words: string[] }
  /** A word met before, from English to Dutch for the first time. */
  | { kind: 'recall'; word: string }
  | { kind: 'exercise'; unitId: string; exercise: Exercise; /** The mistake of tonight this puts right. */ fixes?: string; tag?: GrammarTag }
  | { kind: 'role'; unitId: string }
  /** The roleplay of a lesson done some time ago, once more. */
  | { kind: 'play'; unitId: string }
  /** A conversation with one of the characters, in your own words. */
  | { kind: 'talk'; talkId: string }
  /** One sentence built up step by step. */
  | { kind: 'gym'; ladderId: string }
  /** For the ears: a hard sound, or Dutch as people really say it. */
  | { kind: 'sound'; soundId: string };

/** Usual time with one new flashcard: read it, hear it, turn it over, look at the examples. */
export const CARD_SECONDS = 20;

/** Usual time for one task, for planning only. */
export const itemSeconds = (i: Item, review = 12) => (i.kind === 'card' ? review : i.kind === 'deck' ? CARD_SECONDS * i.words.length : i.kind === 'recall' ? 10 : i.kind === 'match' ? 30 : i.kind === 'gym' ? 150 : i.kind === 'sound' ? 90 : i.kind === 'role' || i.kind === 'play' || i.kind === 'talk' ? 200 : 35);

/** Whether a long task can still be finished in the evening: a conversation or a ladder is not begun in the last minutes. */
export const fits = (i: Item, e: Evening) => itemSeconds(i) <= 60 || e.ms + itemSeconds(i) * 1000 <= practiceEnds(e);

/** Id of "say a part" of a unit's conversation, as it is recorded. */
export const roleId = (unit: Unit) => `${unit.dialogue.id}-role`;

/** The conversation to act out: one that was heard in its lesson, the newest not yet acted, else the one acted longest ago. */
function roleFor(t: Tonight, before: number): Unit | undefined {
  const at = (u: Unit, id: string) => t.st.exerciseLastWall[`${u.id}/${id}`];
  return opened(t.units, t.st)
    .filter((u) => at(u, u.dialogue.id) !== undefined && (at(u, roleId(u)) ?? 0) < before)
    .sort((a, b) => (at(a, roleId(a)) ?? 0) - (at(b, roleId(b)) ?? 0) || b.number - a.number)[0];
}

/** A conversation rests this long before the same one comes again. */
const TALK_REST = 14 * DAY;
const playId = (u: Unit) => `${u.id}/${u.roleplay.id}`;

/** The roleplay that was done longest ago, when that is two weeks. */
function playFor(t: Tonight): Unit | undefined {
  const at = (u: Unit) => t.st.exerciseLastWall[playId(u)];
  return t.units.filter((u) => (at(u) ?? Infinity) < t.dayStart - TALK_REST).sort((a, b) => at(a)! - at(b)!)[0];
}

/** One conversation an evening: in your own words, a part you know from a lesson, or its roleplay, whichever was longest ago. */
function conversationFor(t: Tonight): Item | undefined {
  const level = (opened(t.units, t.st).at(-1)?.level ?? 'A1.2') as Talk['level'];
  const above = LEVELS[LEVELS.indexOf(level) + 1];
  // When all of this level were had lately, a new one of the next level is better than the same one again.
  const talk = talkFor(t.st, level, t.dayStart - TALK_REST) ?? (above && talkFor(t.st, above, 1));
  const role = roleFor(t, t.dayStart - TALK_REST);
  const play = playFor(t);
  const last = (want: (id: string) => boolean) => Math.max(0, ...Object.entries(t.st.exerciseLastWall).flatMap(([id, at]) => (want(id) ? [at] : [])));
  const talked = last((id) => id.startsWith(`${TALK_UNIT}/`));
  const acted = last((id) => id.endsWith('-role'));
  // The one of a lesson counts too: after that there is room for something else.
  const plays = new Set(t.units.map(playId));
  const played = last((id) => plays.has(id));
  if (Math.max(talked, acted) >= t.dayStart) return undefined;
  const turns: { at: number; item: Item }[] = [
    ...(talk ? [{ at: talked, item: { kind: 'talk', talkId: talk.id } as Item }] : []),
    ...(role ? [{ at: acted, item: { kind: 'role', unitId: role.id } as Item }] : []),
    ...(play && played < t.dayStart ? [{ at: played, item: { kind: 'play', unitId: play.id } as Item }] : []),
  ];
  return turns.sort((a, b) => a.at - b.at)[0]?.item;
}

/** Five words, the phrases of tonight, the other words, and then the words of earlier evenings from English to Dutch. */
export function learnItems(t: Pick<Tonight, 'fresh' | 'phrases' | 'recall'>): Item[] {
  // Counted from the end, so an evening that was left after the first five carries on with the phrases.
  const first = Math.max(0, t.fresh.length - WORD_GROUP);
  const decks = [t.fresh.slice(0, first), t.phrases, t.fresh.slice(first)].filter((words) => words.length > 0);
  return [...decks.flatMap((words): Item[] => (words === t.phrases || words.length < 3 ? [{ kind: 'deck', words }] : [{ kind: 'deck', words }, { kind: 'match', words }])), ...t.recall.map((word): Item => ({ kind: 'recall', word }))];
}

/**
 * Words forgotten six times leave the normal reviews. Without a place of their own they were only seen again by who pressed
 * "Practise trouble words". A few each evening: look at them well, use them in a sentence, and say them some minutes later.
 */
function rescue(t: Pick<Tonight, 'slipping' | 'leeches' | 'units'>, minutes: number): { look: Item[]; ask: Item[] } {
  const words = t.slipping.slice(0, minutes >= LONG_FROM ? 3 : minutes < QUICK_BELOW ? 1 : 2);
  if (!words.length) return { look: [], ask: [] };
  const sentences = words.flatMap((id): Item[] => {
    const found = lexemeOf(t.units, id);
    const exercise = found?.unit && sentenceWith(found.lexeme);
    return exercise ? [{ kind: 'exercise', unitId: found.unit!.id, exercise }] : [];
  });
  return {
    look: [{ kind: 'deck', words, trouble: true }, ...sentences],
    ask: words.flatMap((id) => ['r', 'p'].map((d) => `${id}:${d}`).filter((c) => t.leeches.includes(c)).map((cardId): Item => ({ kind: 'card', cardId, trouble: true }))),
  };
}

/** What a block has to do. More than fits: the clock ends the block. Lessons, the break and the look back have no list. */
export function itemsFor(kind: BlockKind, t: Tonight, e: Pick<Evening, 'misses'> & { minutes?: number }): Item[] {
  const cardItem = (cardId: string): Item => ({ kind: 'card', cardId, reviews: t.st.reviewsByCard[cardId]?.length ?? 0 });
  const minutes = e.minutes ?? LONG_FROM;
  const asItem = (p: Picked): Item => ({ kind: 'exercise', ...p });
  /** Exercises of the course that had a week's rest, in turn with sentences of the learner's own words; then whatever is left. */
  const mixed = (want: (x: Exercise) => boolean, own: Picked[], max: number): Item[] => {
    const all = pickExercises(t.units, t.st, t.dayStart, want, 400);
    const late = (p: Picked) => (t.st.exerciseLastWall[`${p.unitId}/${p.exercise.id}`] ?? 0) >= t.dayStart - 6 * DAY;
    const rested = all.filter((p) => !late(p)).slice(0, max);
    const turns = Array.from({ length: Math.max(rested.length, own.length) }, (_, i) => [rested[i], own[i]]).flat().filter((p): p is Picked => !!p);
    return [...turns, ...all.filter(late)].slice(0, max).map(asItem);
  };
  switch (kind) {
    case 'warm': {
      const grammar = grammarDue(t.st, t.now)
        .slice(0, 4)
        .flatMap((tag) => pickExercises(t.units, t.st, t.dayStart, (x) => x.skill === 'grammar' && x.tags.includes(tag), 1).map((p): Item => ({ kind: 'exercise', ...p, tag })));
      // One grammar question after every six words, so both get their turn however long the list is.
      const out: Item[] = [];
      t.due.forEach((id, i) => {
        out.push(cardItem(id));
        if (i % 6 === 5 && grammar.length) out.push(grammar.shift()!);
      });
      return [...out, ...grammar];
    }
    case 'words': {
      const room = roomForNew(t, minutes);
      const { look, ask } = rescue(t, minutes);
      return [...look, ...(room === 0 ? t.due.slice(0, 5).map(cardItem) : learnItems({ ...t, ...freshFor(t, minutes) })), ...ask, ...(room === 0 ? t.due.slice(5) : t.due).map(cardItem)];
    }
    case 'speak': {
      const first = conversationFor(t);
      const sound = (e.minutes ?? LONG_FROM) >= LONG_FROM ? earsFor(t.st, opened(t.units, t.st).at(-1)?.level ?? 'A1.2', t.dayStart) : undefined;
      const of = (want: (x: Exercise) => boolean, max: number) => pickExercises(t.units, t.st, t.dayStart, want, max).map((p): Item => ({ kind: 'exercise', ...p }));
      return [...(sound ? [{ kind: 'sound', soundId: sound.id } as Item] : []), ...(first ? [first] : []), ...mixed(isSpeaking, ownSentences(t, 'say', 8), 14), ...of(isListening, 12)];
    }
    case 'fix': {
      const fixes = fixesFor(t.units, t.st, e.misses, t.dayStart).map((p): Item => ({ kind: 'exercise', ...p }));
      const ladder = (e.minutes ?? LONG_FROM) >= QUICK_BELOW ? ladderFor(t.st, opened(t.units, t.st).at(-1)?.level ?? 'A1.2', t.weak, t.dayStart, 10) : undefined;
      const gym: Item[] = ladder ? [{ kind: 'gym', ladderId: ladder.id }] : [];
      // First in a long evening, while there is time for it. A short one has two minutes here: those are for tonight's mistakes.
      return [
        ...((e.minutes ?? LONG_FROM) >= LONG_FROM ? [...gym, ...fixes] : [...fixes, ...gym]),
        ...t.weak.flatMap((tag) => pickExercises(t.units, t.st, t.dayStart, (x) => x.kind !== 'shadowing' && x.tags.includes(tag), 4).map((p): Item => ({ kind: 'exercise', ...p, tag }))),
      ];
    }
    case 'lesson':
    case 'more':
    case 'extra':
      // Between two units: what was practised longest ago.
      return mixed((x) => x.kind !== 'shadowing', ownSentences(t, 'make', 20), 40);
    default:
      return [];
  }
}

export interface Outline {
  minutes: number;
  reviews: number;
  words: number;
  phrases: number;
  weak: GrammarTag[];
  work: Work | undefined;
  role: boolean;
  /** The conversation in your own words, when it is one of those tonight. */
  talk: Talk | undefined;
  /** Estimated minutes for each part, adding up to the evening. */
  parts: { warm: number; words: number; lesson: number; speak: number; fix: number };
}

/** The evening ahead, for the first screen. A part with little to do leaves its time to the lesson. */
export function outline(t: Tonight, minutes: number): Outline {
  const blocks = blocksFor(minutes);
  const planned = (k: BlockKind) => blocks.find((b) => b.kind === k)?.minutes ?? 0;
  const pace = reviewSeconds(t.st);
  const need = (k: BlockKind) => itemsFor(k, t, { misses: [], minutes }).reduce((n, i) => n + itemSeconds(i, pace), 0) / 60;
  const warm = Math.round(Math.min(planned('warm'), need('warm')));
  const words = Math.round(Math.min(planned('words'), need('words')));
  const speak = Math.round(Math.min(planned('speak'), need('speak')));
  const fix = Math.round(planned('fix'));
  const quick = minutes < QUICK_BELOW;
  const first = itemsFor('speak', t, { misses: [], minutes }).find((i) => i.kind !== 'sound');
  return {
    minutes,
    reviews: t.due.length,
    words: freshFor(t, minutes).fresh.length,
    phrases: freshFor(t, minutes).phrases.length,
    weak: t.weak,
    work: workFor(t, 0),
    role: first?.kind === 'role' || first?.kind === 'play',
    talk: first?.kind === 'talk' ? TALKS.find((x) => x.id === first.talkId) : undefined,
    parts: { warm, words, speak, fix, lesson: quick ? 0 : minutes - warm - words - speak - fix },
  };
}

/** Words that got stronger since the start of the day: from learning to known, or from known to strong. */
export function grownTonight({ st, now, dayStart }: Pick<Tonight, 'st' | 'now' | 'dayStart'>): { id: string; to: 'known' | 'strong' }[] {
  const ids = [...new Set(Object.entries(st.reviewsByCard).flatMap(([id, logs]) => (logs.some((l) => l.wall >= dayStart) ? [without(id)] : [])))];
  const strength = (until: number) => {
    const logs = ids.flatMap((id) => [`${id}:r`, `${id}:p`]).map((id) => [id, (st.reviewsByCard[id] ?? []).filter((l) => l.wall < until)] as const);
    const cards = cardStates(Object.fromEntries(logs), st.settings.targetRetention, now);
    return (id: string) => strengthOf(cards.get(`${id}:r`), cards.get(`${id}:p`));
  };
  const [before, after] = [strength(dayStart), strength(Infinity)];
  const rank = { new: 0, trouble: 0, learning: 0, known: 1, strong: 2 };
  return ids.flatMap((id) => {
    const to = after(id);
    return (to === 'known' || to === 'strong') && rank[to] > rank[before(id)] ? [{ id, to }] : [];
  });
}
