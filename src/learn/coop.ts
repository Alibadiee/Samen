import { PHRASE_UNIT, PHRASES } from '../content/phrases';
import type { Exercise, LexemeEntry, Roleplay, Unit } from '../content/schema';
import { answerLine, lemmaLabel, type SpokenLine } from '../content/spoken';
import type { Relay } from '../sync/relay';
import { produceAnswers } from './srs';

/**
 * Co-op modes. Every mode works on one laptop (taking turns) and on two laptops: both build the same item set
 * from a shared seed, play at the same time, and see each other's progress through small files the relay passes along.
 */
export const COOP_MODES = ['flashcards', 'wordDuel', 'grammarRelay', 'spotTheError', 'coopQuiz', 'dictationSwap', 'roleplay'] as const;
export type CoopMode = (typeof COOP_MODES)[number];

/** The games to choose from. The others are left for games that are already open and for old results: they asked for the same
 *  typing in another order, and seven choices made it hard to begin. */
export const PICK_MODES: readonly CoopMode[] = ['flashcards', 'wordDuel', 'coopQuiz', 'roleplay'];

/** Questions in the ten minutes for two at the end of an evening. */
export const TOGETHER_ITEMS = 20;
/** Questions in a game on one device. Where the players take turns, each gets a question of their own, so it takes more of them. */
export const hereItems = (mode: CoopMode): number => (mode === 'flashcards' ? 10 : 16);
/** Another game each evening, the same one on both devices. Roleplay needs one device, so it is only for who picks it. */
export function togetherMode(day: string): CoopMode {
  const modes = PICK_MODES.filter((m) => m !== 'roleplay');
  return modes[Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % modes.length]!;
}

export const COOP_INFO: Record<CoopMode, { title: string; blurb: string; team: boolean }> = {
  flashcards: { title: 'Flashcards for two', blurb: 'The same cards for both. See what you can teach each other.', team: true },
  wordDuel: { title: 'Word duel', blurb: 'Type the Dutch word. The fastest right answer scores more.', team: false },
  grammarRelay: { title: 'Grammar relay', blurb: 'Take turns: each right answer passes the baton. One team score.', team: true },
  spotTheError: { title: 'Spot the error', blurb: 'Each sentence has one mistake. Find and fix it before your partner.', team: false },
  coopQuiz: { title: 'Co-op quiz', blurb: 'Mixed questions and one score for the team. A bonus when you are both right.', team: true },
  dictationSwap: { title: 'Dictation swap', blurb: 'Listen and type. On one laptop, read the sentence aloud for your partner.', team: true },
  roleplay: { title: 'Roleplay together', blurb: 'One is the shop assistant, doctor or neighbour. Then you swap.', team: true },
};

export interface WordItem {
  kind: 'word';
  id: string;
  en: string;
  answers: string[];
  hint: string;
}
export interface ExerciseItem {
  kind: 'exercise';
  id: string;
  unitId: string;
  exercise: Exercise;
}
/** A flashcard: each player says whether they knew it. */
export interface CardItem {
  kind: 'card';
  /** "<unit>/<lexeme>". */
  id: string;
  lexeme: LexemeEntry;
}
export type CoopItem = WordItem | ExerciseItem | CardItem;

export interface CoopSet {
  mode: CoopMode;
  seed: string;
  items: CoopItem[];
  roleplay?: { unitId: string; roleplay: Roleplay };
}

/** Deterministic shuffle from a seed (mulberry32). */
export function seededShuffle<T>(arr: readonly T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let s = h >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** New games are about what was learned lately. A game that is already open has an older seed and keeps its questions. */
const LATELY = 'n-';
export const newSeed = (): string => `${LATELY}${crypto.randomUUID()}`;

/** Draw from everything both have opened. Half comes from the last three units: that is what needs the practice. */
export function draw<T extends { u: Unit }>(all: readonly T[], upToUnit: number, seed: string, count: number): T[] {
  const mixed = seededShuffle(all, seed);
  if (!seed.startsWith(LATELY)) return mixed.slice(0, count);
  const late = mixed.filter((x) => x.u.number > upToUnit - 3).slice(0, Math.ceil(count / 2));
  return seededShuffle([...late, ...mixed.filter((x) => !late.includes(x)).slice(0, count - late.length)], `${seed}d`);
}

/** What kind of word is asked for, where that helps. */
const HINTS: Partial<Record<LexemeEntry['pos'], string>> = { noun: 'with de or het', verb: 'the whole verb', phrase: 'a few words' };

const KINDS: Record<Exclude<CoopMode, 'wordDuel' | 'roleplay' | 'flashcards'>, Exercise['kind'][]> = {
  grammarRelay: ['gapFill', 'conjugate', 'wordOrder', 'transform'],
  spotTheError: ['errorSpot'],
  coopQuiz: ['multipleChoice', 'listenChoose', 'translate', 'gapFill'],
  dictationSwap: ['dictation'],
};
export const QUIZ_KINDS = KINDS.coopQuiz;

/**
 * Build the item set. Units are the ones both learners have opened (the lower of the two positions),
 * so neither meets material they haven't learnt.
 */
export function makeCoopSet(mode: CoopMode, units: readonly Unit[], upToUnit: number, seed: string, count = 10, /** Ids chosen beforehand (see gameItems.ts). */ chosen?: readonly string[]): CoopSet {
  const byId = <T extends { id: string }>(all: readonly T[], drawn: () => T[]): T[] => {
    const found = chosen?.flatMap((id) => all.find((x) => x.id === id) ?? []) ?? [];
    return found.length ? found : drawn();
  };
  const pool = units.filter((u) => u.number <= Math.max(1, upToUnit));
  if (mode === 'flashcards') {
    const card = (unit: string, lexeme: LexemeEntry): CardItem => ({ kind: 'card', id: `${unit}/${lexeme.id}`, lexeme });
    const phrases = seededShuffle(PHRASES, `${seed}p`).slice(0, Math.round(count * 0.3)).map((l) => card(PHRASE_UNIT, l));
    const words = draw(pool.flatMap((u) => u.lexicon.map((l) => ({ u, l }))), upToUnit, seed, count - phrases.length).map(({ u, l }) => card(u.id, l));
    return { mode, seed, items: seededShuffle([...phrases, ...words], `${seed}m`) };
  }
  if (mode === 'wordDuel') {
    const words = (chosen ? units : pool).flatMap((u) => u.lexicon.map((l) => ({ u, l, id: `${u.id}/${l.id}` })));
    const items: WordItem[] = byId(words, () => draw(words, upToUnit, seed, count)).map(({ u, l }) => ({ kind: 'word', id: `${u.id}/${l.id}`, en: l.en, answers: produceAnswers(l), hint: HINTS[l.pos] ?? '' }));
    return { mode, seed, items };
  }
  if (mode === 'roleplay') {
    const u = draw(pool.map((u) => ({ u })), upToUnit, seed, 1)[0]!.u;
    return { mode, seed, items: [], roleplay: { unitId: u.id, roleplay: u.roleplay } };
  }
  const kinds = KINDS[mode];
  const all = (chosen ? units : pool).flatMap((u) => u.exercises.filter((e) => kinds.includes(e.kind)).map((exercise) => ({ u, exercise, id: `${u.id}/${exercise.id}` })));
  const items: ExerciseItem[] = byId(all, () => draw(all, upToUnit, seed, count)).map(({ u, exercise }) => ({ kind: 'exercise', id: `${u.id}/${exercise.id}`, unitId: u.id, exercise }));
  return { mode, seed, items };
}

export interface CoopAnswer {
  itemId: string;
  correct: boolean;
  ms: number;
}

/** Points for one answer: 10 for right, plus up to 5 for speed in duels. */
export function pointsFor(mode: CoopMode, a: CoopAnswer): number {
  if (!a.correct) return 0;
  if (COOP_INFO[mode].team) return 10;
  return 10 + Math.max(0, Math.round(5 - a.ms / 2000));
}

export interface CoopScore {
  mine: number;
  partner: number;
  team: number;
  bothRight: number;
}

export function scoreCoop(mode: CoopMode, mine: CoopAnswer[], partner: CoopAnswer[]): CoopScore {
  const m = mine.reduce((n, a) => n + pointsFor(mode, a), 0);
  const p = partner.reduce((n, a) => n + pointsFor(mode, a), 0);
  const partnerRight = new Set(partner.filter((a) => a.correct).map((a) => a.itemId));
  const bothRight = mine.filter((a) => a.correct && partnerRight.has(a.itemId)).length;
  const bonus = mode === 'coopQuiz' ? bothRight * 5 : 0;
  return { mine: m, partner: p, team: m + p + bonus, bothRight };
}

/** After a game of flashcards: which cards both knew, which one can explain to the other, and which to look at together. */
export function compareCards(mine: readonly CoopAnswer[], partner: readonly CoopAnswer[]) {
  const theirs = new Map(partner.map((a) => [a.itemId, a.correct]));
  const both = mine.filter((a) => theirs.has(a.itemId));
  const of = (me: boolean, other: boolean) => both.filter((a) => a.correct === me && theirs.get(a.itemId) === other).map((a) => a.itemId);
  return { both: of(true, true), onlyMe: of(true, false), onlyPartner: of(false, true), neither: of(false, false) };
}

/** Something to look at again after a game: the right Dutch and what it means. */
export interface Again {
  id: string;
  line: SpokenLine;
  en: string;
  /** For words: the star to keep it. */
  star?: string;
}

/** What went wrong in a game, with the right answer. A score alone teaches nothing. */
export function lookBack(set: Pick<CoopSet, 'items' | 'roleplay'>, answers: readonly CoopAnswer[]): Again[] {
  const out: Again[] = [];
  for (const { itemId: id, correct } of answers) {
    if (correct) continue;
    if (set.roleplay) {
      const s = set.roleplay.roleplay.script[Number(id.split('-')[1])];
      if (s) out.push({ id, line: { text: s.expected[0]! }, en: s.hintEn });
      continue;
    }
    const item = set.items.find((i) => i.id === id);
    if (!item) continue;
    const star = `w:${id.replace('/', ':')}`;
    if (item.kind === 'word') out.push({ id, line: { text: item.answers[0]! }, en: item.en, star });
    else if (item.kind === 'card') out.push({ id, line: { text: lemmaLabel(item.lexeme) }, en: item.lexeme.en, star });
    else {
      const e = item.exercise;
      const line =
        answerLine(e) ??
        (e.kind === 'listenChoose' || e.kind === 'dictation' ? { text: e.audioText } : e.kind === 'multipleChoice' ? { text: e.options[e.correct]! } : e.kind === 'conjugate' ? { text: `${e.subject} ${e.answers[0]!}` } : null);
      if (line) out.push({ id, line, en: 'en' in e && e.en ? e.en : e.prompt });
    }
  }
  return out;
}

// ---------- two laptops ----------

export interface CoopMeta {
  v: 1;
  code: string;
  mode: CoopMode;
  seed: string;
  upToUnit: number;
  count: number;
  items?: string[];
  hostProfileId: string;
  /** Shown on the partner's computer ("Ali started a game"). */
  hostName?: string;
  createdAt: number;
}

export interface CoopProgress {
  v: 1;
  profileId: string;
  displayName: string;
  answers: CoopAnswer[];
  done: boolean;
  updatedAt: number;
}

export interface OpenGame {
  code: string;
  mode: CoopMode;
  hostName: string;
}

/** A game waiting for a partner is offered on the other computer for this long. */
export const COOP_OPEN_MS = 15 * 60 * 1000;

/** A finished or abandoned game's files are removed a day after its last move. */
export const COOP_GAME_TTL_MS = 24 * 60 * 60 * 1000;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newCoopCode(random: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(random() * CODE_CHARS.length)];
  return s;
}

export class CoopNotFoundError extends Error {
  constructor(code: string) {
    super(`No game with code ${code}. Check the code on the other laptop.`);
  }
}

/**
 * A game shared through the relay: coop/<code>/meta.json written by the host, coop/<code>/<profileId>.json by each player.
 * Each laptop only writes its own file, so there is nothing to conflict.
 */
export class CoopChannel {
  private constructor(
    private readonly relay: Relay,
    readonly meta: CoopMeta,
  ) {}

  static async host(relay: Relay, meta: Omit<CoopMeta, 'v' | 'code' | 'createdAt'>, now = Date.now(), code = newCoopCode()): Promise<CoopChannel> {
    // Old games are tidied when a new one starts, never at the end of a game: the partner may still need to read the result.
    await CoopChannel.sweep(relay, now).catch(() => {});
    const full: CoopMeta = { v: 1, code, createdAt: now, ...meta };
    await relay.write(`coop/${code}/meta.json`, JSON.stringify(full));
    return new CoopChannel(relay, full);
  }

  static async join(relay: Relay, code: string): Promise<CoopChannel> {
    const c = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(c)) throw new CoopNotFoundError(code);
    const r = await relay.readMany([`coop/${c}/meta.json`]);
    const raw = r[`coop/${c}/meta.json`];
    if (!raw) throw new CoopNotFoundError(c);
    return new CoopChannel(relay, JSON.parse(raw) as CoopMeta);
  }

  /** The newest game someone else hosts that nobody has joined yet. */
  static async findOpen(relay: Relay, myProfileId: string, now = Date.now()): Promise<OpenGame | null> {
    const files = await relay.list('coop');
    const recent = files.filter((f) => f.path.endsWith('/meta.json') && now - f.modified < COOP_OPEN_MS).sort((a, b) => b.modified - a.modified);
    if (!recent.length) return null;
    const metas = await relay.readMany(recent.map((f) => f.path));
    for (const f of recent) {
      try {
        const m = JSON.parse(metas[f.path] ?? '') as CoopMeta;
        const joined = files.some((x) => x.path.startsWith(`coop/${m.code}/`) && x.path !== f.path && x.path !== `coop/${m.code}/${m.hostProfileId}.json`);
        if (m.hostProfileId !== myProfileId && !joined) return { code: m.code, mode: m.mode, hostName: m.hostName ?? 'Your partner' };
      } catch {
        // Half-written: look again on the next check.
      }
    }
    return null;
  }

  async publish(p: Omit<CoopProgress, 'v'>): Promise<void> {
    await this.relay.write(`coop/${this.meta.code}/${p.profileId}.json`, JSON.stringify({ v: 1, ...p }));
  }

  /** Everyone's progress, keyed by profile id. */
  async progress(): Promise<Record<string, CoopProgress>> {
    const files = await this.relay.list(`coop/${this.meta.code}`);
    const paths = files.map((f) => f.path).filter((p) => !p.endsWith('/meta.json'));
    if (!paths.length) return {};
    const contents = await this.relay.readMany(paths);
    const out: Record<string, CoopProgress> = {};
    for (const raw of Object.values(contents)) {
      if (!raw) continue;
      try {
        const p = JSON.parse(raw) as CoopProgress;
        out[p.profileId] = p;
      } catch {
        // A half-written file: skip it until the next poll.
      }
    }
    return out;
  }

  /** Trash the files of games last touched more than `maxAgeMs` ago. */
  static async sweep(relay: Relay, now = Date.now(), maxAgeMs = COOP_GAME_TTL_MS): Promise<number> {
    const files = await relay.list('coop');
    const byGame = new Map<string, number>();
    for (const f of files) {
      const game = f.path.split('/')[1];
      if (game) byGame.set(game, Math.max(byGame.get(game) ?? 0, f.modified));
    }
    let n = 0;
    for (const f of files) {
      const last = byGame.get(f.path.split('/')[1] ?? '') ?? now;
      if (now - last > maxAgeMs) {
        await relay.trash(f.path);
        n++;
      }
    }
    return n;
  }

  /** Remove this game's files now (used when the host abandons a game nobody joined). */
  async cleanUp(): Promise<void> {
    const files = await this.relay.list(`coop/${this.meta.code}`);
    for (const f of files) await this.relay.trash(f.path);
  }
}
