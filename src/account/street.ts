import type { Unit } from '../content/schema';
import { foldProfile, type FridgeNote, type ProfileState } from '../core/fold';
import { lessonKey } from '../learn/planner';
import { PASS_SCORE } from '../learn/readiness';

/** What a partner may see: the shared street, streaks and XP. No answers, mistakes, scores or reports. Their note on the fridge is written to be read. */
export interface StreetCard {
  v: 1;
  name: string;
  /** Lessons finished, as "<unit>/<lesson>". Unit tests are listed only when passed. */
  lessons: string[];
  /** The ones among them whose window is only half lit. */
  half?: string[];
  startUnitId?: string;
  testedOutUnitIds?: string[];
  days: string[];
  xpByDay: Record<string, number>;
  xpTotal: number;
  /** What they wrote for the partner, and the partner's note they liked. */
  note?: FridgeNote;
  likedNote?: string;
}

/** Days are kept long enough for any streak shown; daily XP only for the last month. */
const DAYS_KEPT = 730;
const XP_DAYS_KEPT = 31;

export function streetCard(st: ProfileState): StreetCard {
  const start = st.placement?.startUnitId ?? st.settings.startUnitId;
  const half = Object.entries(st.lessons).filter(([k, l]) => !k.endsWith('/test') && !l.lit).map(([k]) => k).sort();
  return {
    v: 1,
    name: st.settings.displayName,
    lessons: Object.entries(st.lessons)
      .filter(([k, l]) => !k.endsWith('/test') || l.bestScore >= PASS_SCORE)
      .map(([k]) => k)
      .sort(),
    ...(half.length && { half }),
    ...(start && { startUnitId: start }),
    ...(st.placement?.testedOutUnitIds.length && { testedOutUnitIds: st.placement.testedOutUnitIds }),
    days: [...st.practisedDays].sort().slice(-DAYS_KEPT),
    xpByDay: Object.fromEntries(Object.entries(st.xpByDay).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-XP_DAYS_KEPT)),
    xpTotal: st.xpTotal,
    ...(st.note && { note: st.note }),
    ...(st.likedNote && { likedNote: st.likedNote }),
  };
}

/** A partner's card in the shape the street, week and streak screens already read. Everything private stays empty. */
export function cardState(profileId: string, card: StreetCard): ProfileState {
  const st = foldProfile(profileId, []);
  return {
    ...st,
    exists: true,
    settings: { ...st.settings, displayName: card.name, startUnitId: card.startUnitId },
    placement: card.testedOutUnitIds?.length
      ? { perSkill: {} as never, startUnitId: card.startUnitId ?? 'u01', testedOutUnitIds: card.testedOutUnitIds, base: null }
      : undefined,
    lessons: Object.fromEntries(card.lessons.map((k) => [k, { unitId: k.split('/')[0]!, bestScore: 1, completions: 1, lastWall: 0, lit: !card.half?.includes(k) }])),
    practisedDays: new Set(card.days),
    xpByDay: card.xpByDay,
    xpTotal: card.xpTotal,
    ...(card.note && { note: card.note }),
    ...(card.likedNote && { likedNote: card.likedNote }),
  };
}

/** The furthest unit a learner has reached (start unit, lessons done). */
export function reach(st: ProfileState, units: readonly Pick<Unit, 'id' | 'number' | 'lessons'>[]): number {
  let n = units.find((u) => u.id === (st.placement?.startUnitId ?? 'u01'))?.number ?? 1;
  for (const u of units) if (u.lessons.some((l) => st.lessons[lessonKey(u.id, l.id)])) n = Math.max(n, u.number);
  return n;
}
