import type { Exercise, Unit } from '../content/schema';
import type { GrammarTag } from '../content/taxonomy';
import type { Skill } from '../core/events';
import type { ProfileState } from '../core/fold';
import { localDay } from '../core/days';
import { lessonKey } from '../learn/planner';
import { tonightOf, type Tonight } from '../learn/evening';
import type { Placing } from '../learn/placement';
import type { OwnWord } from '../learn/ownWords';
import type { CoopMode } from '../learn/coop';
import { PASS_SCORE, readiness, type ReadinessReport } from '../learn/readiness';
import { cardStates, type CardState } from '../learn/srs';
import type { SamenService } from './service';

/** Weak points look back this far: old mistakes that have since been practised right stop counting. */
export const WEAK_WINDOW_DAYS = 30;
const DAY = 86_400_000;

/** XP rules, in one place so the UI can show them. */
export const XP = {
  reviewCorrect: 1,
  attempt: (score: number) => Math.round(2 * score),
  /** Mostly for what went right. Doing a lesson again pays the difference with the best time before, and at least this. */
  lesson: (score: number) => 5 + Math.round(25 * score),
  lessonAgain: 5,
  unitTestPassed: 50,
  coop: 15,
  soloRight: 1,
} as const;

/**
 * Recent errors per tag, minus half a point for each right answer on that tag since. A tag needs three net errors
 * in the window to count as weak (see the planner).
 */
export function weakTagScores(state: ProfileState, now: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [tag, hist] of Object.entries(state.tagHistory)) {
    let score = 0;
    for (const h of hist) if (h.wall >= now - WEAK_WINDOW_DAYS * DAY) score += h.ok ? -0.5 : 1;
    if (score > 0) out[tag] = Math.round(score * 2) / 2;
  }
  return out;
}

/** The learning side of the app: plans, answers, lessons, placement and reports. Every change is an event. */
export class Learning {
  constructor(
    private readonly service: SamenService,
    readonly units: readonly Unit[],
    private readonly now: () => number = Date.now,
    private readonly tzMinutes: () => number = () => -new Date().getTimezoneOffset(),
  ) {}

  unit(unitId: string): Unit {
    const u = this.units.find((x) => x.id === unitId);
    if (!u) throw new Error(`Unknown unit ${unitId}`);
    return u;
  }

  cards(state: ProfileState): Map<string, CardState> {
    return cardStates(state.reviewsByCard, state.settings.targetRetention, this.now());
  }

  /** What there is to practise tonight. */
  async tonight(profileId: string): Promise<Tonight> {
    const st = await this.service.profileState(profileId);
    const now = this.now();
    const tz = this.tzMinutes();
    const dayStart = Date.parse(`${localDay(now, tz)}T00:00:00Z`) - tz * 60_000;
    return tonightOf(this.units, st, now, dayStart, weakTagScores(st, now));
  }

  /** The learner's day now, as yyyy-mm-dd. */
  today(): string {
    return localDay(this.now(), this.tzMinutes());
  }

  async review(profileId: string, cardId: string, rating: 1 | 2 | 3 | 4, durationMs: number): Promise<void> {
    await this.service.store.record((f) => [f.create(profileId, 'review', { cardId, rating, durationMs: Math.min(3_600_000, Math.max(0, Math.round(durationMs))) })]);
  }

  async attempt(
    profileId: string,
    a: { unitId: string; exercise: Pick<Exercise, 'id' | 'skill' | 'tags'>; score: number; errorTags: GrammarTag[]; durationMs: number; evaluator: 'rule' | 'llm' | 'self' | 'exact' },
  ): Promise<void> {
    await this.service.store.record((f) => [
      f.create(profileId, 'attempt', {
        exerciseId: `${a.unitId}/${a.exercise.id}`,
        skill: a.exercise.skill as Skill,
        score: Math.max(0, Math.min(1, a.score)),
        errorTags: a.errorTags,
        durationMs: Math.min(3_600_000, Math.max(0, Math.round(a.durationMs))),
        evaluator: a.evaluator,
        tags: a.exercise.tags,
      }),
    ]);
  }

  /** Finish a lesson (or the unit test, lessonId "test") and award XP in the same write. */
  async completeLesson(profileId: string, unitId: string, lessonId: string, score: number, durationMs: number, /** Straight after the first try, to fix the mistakes: only the improvement pays. */ sameSitting = false): Promise<{ xp: number; passedUnit: boolean; newlyLit: boolean }> {
    const state = await this.service.profileState(profileId);
    const isTest = lessonId === 'test';
    const passedBefore = (state.lessons[lessonKey(unitId, 'test')]?.bestScore ?? 0) >= PASS_SCORE;
    const passedUnit = isTest && score >= PASS_SCORE && !passedBefore;
    const before = state.lessons[lessonKey(unitId, lessonId)];
    const gain = before ? Math.max(sameSitting ? 0 : XP.lessonAgain, XP.lesson(score) - XP.lesson(before.bestScore)) : XP.lesson(score);
    const xp = gain + (passedUnit ? XP.unitTestPassed : 0);
    await this.service.store.record((f) => [
      f.create(profileId, 'lessonCompleted', { lessonId, unitId, score: Math.max(0, Math.min(1, score)), durationMs: Math.min(4 * 3_600_000, Math.max(0, Math.round(durationMs))), ...(!isTest && score < PASS_SCORE && { half: true }) }),
      f.create(profileId, 'xpAwarded', { amount: xp, reason: isTest ? `Unit test ${unitId}` : `Lesson ${unitId}/${lessonId}` }),
    ]);
    return { xp, passedUnit, newlyLit: !isTest && score >= PASS_SCORE && !before?.lit };
  }

  /** Save a word or phrase to the learner's own list, or take it off. */
  async star(profileId: string, item: string, on: boolean): Promise<void> {
    await this.service.store.record((f) => [f.create(profileId, 'starred', { item, on })]);
  }

  /** Hang a note on the fridge for the partner, or take it off with an empty one. */
  async pinNote(profileId: string, text: string): Promise<void> {
    await this.service.store.record((f) => [f.create(profileId, 'note', { text: text.trim() })]);
    this.service.nudge(true);
  }

  async likeNote(profileId: string, noteId: string): Promise<void> {
    await this.service.store.record((f) => [f.create(profileId, 'noteLiked', { noteId })]);
    this.service.nudge(true);
  }

  /** Put in a word from outside the course. */
  async addWord(profileId: string, w: Omit<OwnWord, 'id'>): Promise<string> {
    const id = crypto.randomUUID().slice(0, 13);
    await this.service.store.record((f) => [f.create(profileId, 'ownWord', { ...w, id, on: true })]);
    return id;
  }

  async removeWord(profileId: string, w: OwnWord): Promise<void> {
    await this.service.store.record((f) => [f.create(profileId, 'ownWord', { ...w, on: false })]);
  }

  async awardXp(profileId: string, amount: number, reason: string): Promise<void> {
    if (amount <= 0) return;
    await this.service.store.record((f) => [f.create(profileId, 'xpAwarded', { amount: Math.min(10_000, Math.round(amount)), reason })]);
  }

  /** Minutes of listening along. They count as practice, and pay one point each. */
  async listened(profileId: string, minutes: number): Promise<void> {
    const m = Math.min(240, Math.round(minutes));
    if (m <= 0) return;
    await this.service.store.record((f) => [f.create(profileId, 'xpAwarded', { amount: m, reason: 'Luister mee', listened: m })]);
  }

  /**
   * Save a placement result. If the placement was also changed on the other computer and not yet resolved,
   * this refuses (the conflict centre asks which to keep).
   */
  async savePlacement(profileId: string, r: Placing): Promise<void> {
    const state = await this.service.profileState(profileId);
    if (state.placementHeadId === undefined) throw new Error('The placement was changed on both computers. Choose which result to keep first.');
    await this.service.store.record((f) => [
      f.create(profileId, 'placementTaken', { perSkill: r.perSkill, startUnitId: r.startUnitId, testedOutUnitIds: r.testedOutUnitIds, base: state.placementHeadId ?? null }),
    ]);
  }

  /** Record a finished co-op game for this learner, with XP. */
  async coopResult(profileId: string, r: { sessionId: string; mode: CoopMode; partnerProfileId: string; score: number; partnerScore: number }): Promise<number> {
    const xp = XP.coop + Math.round(r.score / 10);
    await this.service.store.record((f) => [
      f.create(profileId, 'coopResult', { sessionId: r.sessionId, mode: r.mode, partnerProfileId: r.partnerProfileId, score: Math.max(0, r.score), partnerScore: Math.max(0, r.partnerScore) }),
      f.create(profileId, 'xpAwarded', { amount: xp, reason: `Co-op ${r.mode}` }),
    ]);
    return xp;
  }

  /** XP for a game played alone: one for each right answer. */
  async soloResult(profileId: string, mode: CoopMode, right: number): Promise<number> {
    const xp = right * XP.soloRight;
    await this.awardXp(profileId, xp, `Solo ${mode}`);
    return xp;
  }

  async report(profileId: string): Promise<ReadinessReport> {
    const state = await this.service.profileState(profileId);
    return readiness(state, this.units, this.cards(state));
  }
}
