import { computeStreak, localDay, type StreakResult } from './days';
import {
  SETTING_FIELDS,
  type ConflictField,
  type PayloadOf,
  type SamenEvent,
  type SettingField,
  type Skill,
} from './events';
import { compareHlc, decodeHlc } from './hlc';
import { sortEvents } from './merge';
import { registerNodes, resolveRegister, type RegisterNode, type RegisterState } from './registers';

export type Settings = {
  displayName: string;
  avatar: string;
  dailyGoalMinutes: number;
  showPersianNotes: boolean;
  startUnitId: string | undefined;
  targetRetention: number;
};

export const DEFAULT_SETTINGS: Omit<Settings, 'displayName' | 'avatar'> = {
  dailyGoalMinutes: 45,
  showPersianNotes: true,
  startUnitId: undefined,
  targetRetention: 0.9,
};

export interface Conflict {
  field: ConflictField;
  candidates: RegisterNode<unknown>[];
}

export interface ReviewLog {
  rating: 1 | 2 | 3 | 4;
  wall: number;
  durationMs: number;
  eventId: string;
}

export interface ProfileState {
  profileId: string;
  exists: boolean;
  createdWall: number | undefined;
  settings: Settings;
  /** Id to pass as `base` when changing a field; undefined while that field is in conflict. */
  settingHeads: Record<SettingField, string | null | undefined>;
  placement: PayloadOf<'placementTaken'> | undefined;
  placementHeadId: string | null | undefined;
  placementHistory: { eventId: string; wall: number; payload: PayloadOf<'placementTaken'> }[];
  conflicts: Conflict[];
  xpTotal: number;
  xpByDay: Record<string, number>;
  practisedDays: Set<string>;
  minutesByDay: Record<string, number>;
  /** Keyed by "<unitId>/<lessonId>": lesson ids repeat across units. */
  lessons: Record<string, { unitId: string; bestScore: number; completions: number; lastWall: number; /** Finished well enough to light its window. */ lit: boolean }>;
  attemptsBySkill: Record<Skill, { count: number; scoreSum: number }>;
  errorTagCounts: Record<string, number>;
  /** Per grammar tag, recent practice outcomes (newest last, at most 60): for weak-point detection that forgets old mistakes. */
  tagHistory: Record<string, { wall: number; ok: boolean }[]>;
  /** When each exercise ("<unit>/<exercise>") was last answered. */
  exerciseLastWall: Record<string, number>;
  reviewsByCard: Record<string, ReviewLog[]>;
  coopResults: PayloadOf<'coopResult'>[];
  /** Words and phrases saved with the star, with the time that was done. */
  starred: Record<string, number>;
  /** Words the learner brought in, by id. */
  ownWords: Record<string, Omit<PayloadOf<'ownWord'>, 'on'>>;
  /** Their note on the fridge, for the partner to read. */
  note?: FridgeNote;
  /** The partner's note they gave a heart. */
  likedNote?: string;
  eventCount: number;
  lastHlc: string | undefined;
}

export interface FridgeNote {
  id: string;
  text: string;
  wall: number;
}

/** Reading explanations and moving between tasks, at most this much per lesson: a screen left open is not practice. */
const MAX_BETWEEN_MS = 15 * 60_000;

const PRACTICE_TYPES = new Set<SamenEvent['type']>(['review', 'attempt', 'lessonCompleted', 'coopResult']);

/** Rebuild one profile's state from its full event log. Pure and deterministic. */
export function foldProfile(profileId: string, allEvents: SamenEvent[], upToHlc?: string): ProfileState {
  let events = sortEvents(allEvents.filter((e) => e.profileId === profileId));
  if (upToHlc) events = events.filter((e) => compareHlc(e.hlc, upToHlc) <= 0);
  events = applyRollbacks(events);

  const created = events.find((e) => e.type === 'profileCreated');
  const state: ProfileState = {
    profileId,
    exists: !!created,
    createdWall: created ? decodeHlc(created.hlc).wall : undefined,
    settings: {
      displayName: created?.type === 'profileCreated' ? created.payload.displayName : 'Learner',
      avatar: created?.type === 'profileCreated' ? created.payload.avatar : 'tulip',
      ...DEFAULT_SETTINGS,
      ...(created?.type === 'profileCreated'
        ? { showPersianNotes: created.payload.showPersianNotes, dailyGoalMinutes: created.payload.dailyGoalMinutes }
        : {}),
    },
    settingHeads: Object.fromEntries(SETTING_FIELDS.map((f) => [f, null])) as ProfileState['settingHeads'],
    placement: undefined,
    placementHeadId: null,
    placementHistory: [],
    conflicts: [],
    xpTotal: 0,
    xpByDay: {},
    practisedDays: new Set(),
    minutesByDay: {},
    lessons: {},
    attemptsBySkill: {
      listening: { count: 0, scoreSum: 0 },
      speaking: { count: 0, scoreSum: 0 },
      reading: { count: 0, scoreSum: 0 },
      writing: { count: 0, scoreSum: 0 },
      grammar: { count: 0, scoreSum: 0 },
    },
    errorTagCounts: {},
    tagHistory: {},
    exerciseLastWall: {},
    reviewsByCard: {},
    coopResults: [],
    starred: {},
    ownWords: {},
    eventCount: events.length,
    lastHlc: events.at(-1)?.hlc,
  };

  for (const field of SETTING_FIELDS) {
    const { nodes, rootId } = registerNodes(events, field, created);
    const r: RegisterState<unknown> = resolveRegister(field, nodes, rootId);
    if (r.value !== undefined) (state.settings as Record<string, unknown>)[field] = r.value;
    state.settingHeads[field] = r.headId;
    if (r.conflict) state.conflicts.push(r.conflict);
  }
  {
    const { nodes } = registerNodes(events, 'placement', undefined);
    const r = resolveRegister('placement', nodes, null);
    state.placement = r.value as PayloadOf<'placementTaken'> | undefined;
    state.placementHeadId = r.headId;
    if (r.conflict) state.conflicts.push(r.conflict);
  }

  /** Answer time per unit since its last finished lesson. */
  const sinceLesson: Record<string, number> = {};
  for (const e of events) {
    const wall = decodeHlc(e.hlc).wall;
    const day = localDay(wall, e.tz);
    if (PRACTICE_TYPES.has(e.type)) state.practisedDays.add(day);
    switch (e.type) {
      case 'xpAwarded':
        state.xpTotal += e.payload.amount;
        state.xpByDay[day] = (state.xpByDay[day] ?? 0) + e.payload.amount;
        if (e.payload.listened) {
          addMinutes(state, day, e.payload.listened * 60_000);
          state.practisedDays.add(day);
        }
        break;
      case 'placementTaken':
        state.placementHistory.push({ eventId: e.id, wall, payload: e.payload });
        break;
      case 'lessonCompleted': {
        // Lesson ids repeat across units (les-1…), so the key includes the unit.
        const key = `${e.payload.unitId}/${e.payload.lessonId}`;
        const prev = state.lessons[key];
        state.lessons[key] = {
          unitId: e.payload.unitId,
          bestScore: Math.max(prev?.bestScore ?? 0, e.payload.score),
          completions: (prev?.completions ?? 0) + 1,
          lastWall: wall,
          lit: !!prev?.lit || !e.payload.half,
        };
        // The answers of this lesson have been counted one by one; only the time between them is added here.
        const counted = sinceLesson[e.payload.unitId] ?? 0;
        sinceLesson[e.payload.unitId] = 0;
        addMinutes(state, day, Math.min(MAX_BETWEEN_MS, Math.max(0, e.payload.durationMs - counted)));
        break;
      }
      case 'attempt': {
        // A mission outside is ticked off by the learner: it says nothing of a score.
        if (!e.payload.exerciseId.startsWith('mission/')) {
          const s = state.attemptsBySkill[e.payload.skill];
          s.count++;
          s.scoreSum += e.payload.score;
        }
        for (const t of e.payload.errorTags) state.errorTagCounts[t] = (state.errorTagCounts[t] ?? 0) + 1;
        state.exerciseLastWall[e.payload.exerciseId] = wall;
        for (const t of new Set([...(e.payload.tags ?? []), ...e.payload.errorTags])) {
          const h = (state.tagHistory[t] ??= []);
          h.push({ wall, ok: !e.payload.errorTags.includes(t) });
          if (h.length > 60) h.shift();
        }
        addMinutes(state, day, e.payload.durationMs);
        const unitId = e.payload.exerciseId.split('/')[0]!;
        sinceLesson[unitId] = (sinceLesson[unitId] ?? 0) + e.payload.durationMs;
        break;
      }
      case 'review':
        (state.reviewsByCard[e.payload.cardId] ??= []).push({
          rating: e.payload.rating,
          wall,
          durationMs: e.payload.durationMs,
          eventId: e.id,
        });
        addMinutes(state, day, e.payload.durationMs);
        break;
      case 'coopResult':
        state.coopResults.push(e.payload);
        break;
      case 'starred':
        if (e.payload.on) state.starred[e.payload.item] = wall;
        else delete state.starred[e.payload.item];
        break;
      case 'ownWord': {
        const { on, ...word } = e.payload;
        if (on) state.ownWords[word.id] = word;
        else delete state.ownWords[word.id];
        break;
      }
      case 'note':
        if (e.payload.text) state.note = { id: e.id, text: e.payload.text, wall };
        else delete state.note;
        break;
      case 'noteLiked':
        state.likedNote = e.payload.noteId;
        break;
      default:
        break;
    }
  }
  return state;
}

/**
 * "Restore to a date" is itself an event, so it syncs like everything else and nothing is deleted.
 * Newest rollback first: it hides events between its target and itself. Older rollbacks that fall
 * inside a hidden range are hidden too. The profile's creation is never hidden.
 */
export function applyRollbacks(sorted: SamenEvent[]): SamenEvent[] {
  const rollbacks = sorted.filter((e) => e.type === 'rolledBack').reverse();
  if (!rollbacks.length) return sorted;
  const hidden: [string, string][] = [];
  const isHidden = (hlc: string) => hidden.some(([from, to]) => compareHlc(hlc, from) > 0 && compareHlc(hlc, to) < 0);
  for (const r of rollbacks) {
    if (r.type !== 'rolledBack' || isHidden(r.hlc)) continue;
    hidden.push([r.payload.toHlc, r.hlc]);
  }
  return sorted.filter((e) => e.type === 'profileCreated' || !isHidden(e.hlc));
}

function addMinutes(state: ProfileState, day: string, ms: number) {
  state.minutesByDay[day] = (state.minutesByDay[day] ?? 0) + ms / 60_000;
}

export function profileStreak(state: ProfileState, today: string): StreakResult {
  return computeStreak(state.practisedDays, today);
}

/** Days on which both partners practised, as a streak. */
export function coupleStreak(a: ProfileState, b: ProfileState, today: string): StreakResult {
  const both = new Set([...a.practisedDays].filter((d) => b.practisedDays.has(d)));
  return computeStreak(both, today);
}

/** All profile ids that have been created in this event log. */
export function listProfiles(events: SamenEvent[]): { profileId: string; displayName: string }[] {
  const ids = [...new Set(events.filter((e) => e.type === 'profileCreated').map((e) => e.profileId))];
  return ids.map((id) => ({ profileId: id, displayName: foldProfile(id, events).settings.displayName }));
}
