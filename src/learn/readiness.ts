import type { Unit } from '../content/schema';
import { SKILLS, type CefrLevel, type Skill } from '../core/events';
import type { ProfileState } from '../core/fold';
import { lessonKey } from './planner';
import { levelOfPosition } from './placement';
import type { CardState } from './srs';

/** Where each level starts and ends, in unit positions (see levelOfPosition). */
const LEVEL_SPAN: Record<CefrLevel, [number, number]> = {
  'A1.1': [0, 1],
  'A1.2': [1, 7],
  'A2.1': [7, 15],
  'A2.2': [15, 23],
  'B1.1': [23, 28],
  'B1.2': [28, 33],
};
const NEXT: Record<CefrLevel, CefrLevel | undefined> = { 'A1.1': 'A1.2', 'A1.2': 'A2.1', 'A2.1': 'A2.2', 'A2.2': 'B1.1', 'B1.1': 'B1.2', 'B1.2': undefined };

/** A unit counts as passed with its unit test at 70% or more. */
export const PASS_SCORE = 0.7;
/** A word counts as known when its recognise card would still be remembered three weeks from now. */
export const KNOWN_STABILITY_DAYS = 21;

export interface SkillReport {
  skill: Skill;
  position: number;
  level: CefrLevel;
  /** 0 to 1 through the current level. */
  withinLevel: number;
  next: CefrLevel | undefined;
  /** Share of answers right in this skill, when there are at least 10. */
  accuracy: number | undefined;
  attempts: number;
  basis: 'placement' | 'progress' | 'none';
}

export interface ReadinessReport {
  skills: SkillReport[];
  knownWords: number;
  totalWords: number;
  unitsPassed: string[];
  /** 0 to 100: how close to the B1 target (all units passed, all words known, all skills at B1.2). */
  b1Readiness: number;
  /** Only set when at least two skills are measured and they differ; otherwise there is nothing honest to say. */
  weakest: Skill | undefined;
  strongest: Skill | undefined;
}

function midOf(level: CefrLevel): number {
  const [a, b] = LEVEL_SPAN[level];
  return (a + b) / 2;
}

export function readiness(state: ProfileState, units: readonly Unit[], cards: ReadonlyMap<string, CardState>): ReadinessReport {
  const unitsPassed = units.filter((u) => (state.lessons[lessonKey(u.id, 'test')]?.bestScore ?? 0) >= PASS_SCORE).map((u) => u.id);
  const passedTop = Math.max(0, ...units.filter((u) => unitsPassed.includes(u.id)).map((u) => u.number));
  const tested = new Set(state.placement?.testedOutUnitIds ?? []);

  const skills: SkillReport[] = SKILLS.map((skill) => {
    const placed = state.placement?.perSkill[skill];
    const placementPos = placed ? midOf(placed.level) : 0;
    // Progress: units passed, plus lessons done in units whose lessons practise this skill.
    let progressPos = passedTop;
    for (const u of units) {
      if (tested.has(u.id)) continue;
      const done = u.lessons.filter((l) => state.lessons[lessonKey(u.id, l.id)]);
      if (done.length === u.lessons.length) progressPos = Math.max(progressPos, u.number);
      else if (done.length > 0) progressPos = Math.max(progressPos, u.number - 1 + done.length / u.lessons.length);
    }
    const a = state.attemptsBySkill[skill];
    const accuracy = a.count >= 10 ? a.scoreSum / a.count : undefined;
    let position = Math.max(placementPos, progressPos);
    // Struggling in a skill holds its level back.
    if (accuracy !== undefined && accuracy < 0.6) position = Math.max(placementPos, position - 2);
    const level = levelOfPosition(position);
    const [lo, hi] = LEVEL_SPAN[level];
    return {
      skill,
      position: Math.round(position * 10) / 10,
      level,
      withinLevel: Math.max(0, Math.min(1, (position - lo) / (hi - lo))),
      next: NEXT[level],
      accuracy,
      attempts: a.count,
      basis: progressPos > placementPos ? 'progress' : placed ? 'placement' : 'none',
    };
  });

  const totalWords = units.reduce((n, u) => n + u.lexicon.length, 0);
  let knownWords = 0;
  for (const c of cards.values()) if (c.cardId.endsWith(':r') && c.card.stability >= KNOWN_STABILITY_DAYS && !c.isLeech) knownWords++;
  // Tested-out units' words are assumed known until reviews show otherwise.
  const assumed = units.filter((u) => tested.has(u.id)).reduce((n, u) => n + u.lexicon.length, 0);
  knownWords = Math.min(totalWords, knownWords + assumed);

  const skillShare = skills.reduce((n, s) => n + Math.min(1, s.position / 32), 0) / skills.length;
  const unitShare = (unitsPassed.length + tested.size) / units.length;
  const b1Readiness = Math.round(100 * (0.5 * skillShare + 0.3 * (knownWords / totalWords) + 0.2 * Math.min(1, unitShare)));
  const measured = skills.filter((s) => s.basis !== 'none');
  const byPos = [...measured].sort((x, y) => x.position - y.position || (x.skill < y.skill ? -1 : 1));
  const spread = byPos.length >= 2 && byPos[0]!.position !== byPos.at(-1)!.position;
  return { skills, knownWords, totalWords, unitsPassed, b1Readiness, weakest: spread ? byPos[0]!.skill : undefined, strongest: spread ? byPos.at(-1)!.skill : undefined };
}

/** One line per skill for the "where am I?" screen. */
export function describeSkill(s: SkillReport): string {
  const name = s.skill[0]!.toUpperCase() + s.skill.slice(1);
  if (s.basis === 'none') return `${name}: not measured yet. Take the placement test or finish a unit.`;
  if (!s.next) return `${name}: ${s.level}, the top of the course.`;
  const pct = Math.round(s.withinLevel * 100);
  const part = pct < 25 ? 'just started' : pct < 60 ? 'about halfway' : 'well on the way';
  return `${name}: ${s.level}, ${part} to ${s.next}.`;
}
