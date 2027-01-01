import type { Exercise, Unit } from '../content/schema';
import type { CefrLevel, Skill } from '../core/events';
import { SKILLS } from '../core/events';

/**
 * Placement test: an adaptive staircase per skill over the course's own exercises.
 * Each item comes from a unit; a right answer moves the next item later in the course, a wrong one earlier,
 * with steps that shrink at each reversal (6, 4, 2, 1). The estimate is the average position from the first reversal on.
 * About 30 items, 15 to 20 minutes. The quick check has one staircase for all skills together and 12 items. It is deterministic for a given seed so a test can be resumed or re-checked.
 */

export const ITEMS_PER_SKILL: Record<Skill, number> = { grammar: 8, reading: 6, listening: 6, writing: 5, speaking: 5 };
const STEPS = [6, 4, 2, 1];
export const START_POSITION = 8;
/** The quick check: what can be answered in a few taps or words. */
const QUICK_ORDER: Skill[] = ['grammar', 'reading', 'listening', 'writing', 'grammar', 'reading', 'grammar', 'listening', 'writing', 'reading', 'grammar', 'listening'];
/** One measure for five skills says less about each of them. */
const QUICK_CONFIDENCE = 0.6;

/** Exercise kinds that can be marked automatically, per skill. */
const KINDS: Record<Skill, Exercise['kind'][]> = {
  grammar: ['gapFill', 'conjugate', 'errorSpot', 'wordOrder', 'transform'],
  reading: ['multipleChoice'],
  listening: ['listenChoose', 'dictation'],
  writing: ['translate'],
  // Spoken answers are typed in the placement test (the "what would you say?" exercises); it says so on screen.
  speaking: ['dialogueComplete', 'speakAnswer'],
};

/** Unit number to CEFR level. Units 1–6 A1.2, 7–14 A2.1, 15–22 A2.2, 23–27 B1.1, 28–32 B1.2. */
export function levelOfPosition(position: number): CefrLevel {
  if (position < 1) return 'A1.1';
  if (position < 7) return 'A1.2';
  if (position < 15) return 'A2.1';
  if (position < 23) return 'A2.2';
  if (position < 28) return 'B1.1';
  return 'B1.2';
}

/** Where someone starts, and how good they are thought to be. */
export interface Placing {
  startUnitId: string;
  testedOutUnitIds: string[];
  perSkill: Record<Skill, { level: CefrLevel; confidence: number }>;
}

/** The same, starting at another house: one the learner picked, in place of or after a test. */
export function placedAt(units: readonly Unit[], number: number, tested?: Placing): Placing {
  const level = levelOfPosition(number);
  return {
    startUnitId: units.find((u) => u.number === number)!.id,
    testedOutUnitIds: units.filter((u) => u.number < number).map((u) => u.id),
    perSkill: tested?.perSkill ?? (Object.fromEntries(SKILLS.map((s) => [s, { level, confidence: 0.3 }])) as Placing['perSkill']),
  };
}

export interface PlacementItem {
  skill: Skill;
  unitId: string;
  position: number;
  exercise: Exercise;
}

interface SkillTrack {
  position: number;
  asked: number;
  /** Index into STEPS; moves on at each reversal (right after wrong or wrong after right). */
  stepIdx: number;
  /** Index into positions of the first reversal. */
  firstReversal: number | undefined;
  positions: number[];
  results: boolean[];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export class PlacementSession {
  private readonly tracks: Record<Skill, SkillTrack>;
  private readonly used = new Set<string>();
  private order: Skill[];
  private current: PlacementItem | undefined;

  constructor(
    private readonly units: readonly Unit[],
    private readonly seed: string,
    private readonly quick = false,
  ) {
    this.tracks = Object.fromEntries(SKILLS.map((s): [Skill, SkillTrack] => [s, { position: START_POSITION, asked: 0, stepIdx: 0, firstReversal: undefined, positions: [], results: [] }])) as Record<Skill, SkillTrack>;
    if (quick) {
      for (const s of SKILLS) this.tracks[s] = this.tracks.grammar;
      this.order = QUICK_ORDER;
      return;
    }
    // Interleave skills so the test doesn't feel like five separate tests.
    this.order = [];
    const max = Math.max(...Object.values(ITEMS_PER_SKILL));
    for (let i = 0; i < max; i++) for (const s of SKILLS) if (i < ITEMS_PER_SKILL[s]) this.order.push(s);
  }

  get total(): number {
    return this.order.length;
  }

  get answered(): number {
    if (this.quick) return this.tracks.grammar.asked;
    return SKILLS.reduce((n, s) => n + this.tracks[s].asked, 0);
  }

  get done(): boolean {
    return this.answered >= this.total;
  }

  /** The item to show now. Stable until answered. */
  next(): PlacementItem | undefined {
    if (this.done) return undefined;
    if (this.current) return this.current;
    const skill = this.order[this.answered]!;
    const t = this.tracks[skill];
    this.current = this.pick(skill, t.position);
    return this.current;
  }

  answer(correct: boolean): void {
    const item = this.current;
    if (!item) throw new Error('No placement item to answer');
    this.current = undefined;
    const t = this.tracks[item.skill];
    const prev = t.results.at(-1);
    if (prev !== undefined && prev !== correct) {
      t.stepIdx = Math.min(t.stepIdx + 1, STEPS.length - 1);
      t.firstReversal ??= t.positions.length;
    }
    t.positions.push(item.position);
    t.results.push(correct);
    const step = STEPS[t.stepIdx]!;
    t.asked++;
    t.position = Math.max(1, Math.min(32, t.position + (correct ? step : -step)));
  }

  /** Skip an item that can't be done now (no microphone, no audio). It counts as unanswered, not wrong. */
  skip(): void {
    const item = this.current;
    if (!item) return;
    this.current = undefined;
    this.tracks[item.skill].asked++;
  }

  private pick(skill: Skill, position: number): PlacementItem {
    // Nearest unit to the target position that still has an unused item of the right kind.
    const sorted = [...this.units].sort((a, b) => Math.abs(a.number - position) - Math.abs(b.number - position) || a.number - b.number);
    for (const unit of sorted) {
      const pool = unit.exercises.filter((e) => e.skill === skill && KINDS[skill].includes(e.kind) && !this.used.has(`${unit.id}/${e.id}`));
      if (!pool.length) continue;
      const exercise = pool[hash(`${this.seed}:${skill}:${this.answered}`) % pool.length]!;
      this.used.add(`${unit.id}/${exercise.id}`);
      return { skill, unitId: unit.id, position: unit.number, exercise };
    }
    throw new Error(`No placement items for ${skill}`);
  }

  /** Per-skill estimate: unit position, CEFR level and how sure the test is. */
  estimates(): Record<Skill, { position: number; level: CefrLevel; confidence: number }> {
    const out = {} as Record<Skill, { position: number; level: CefrLevel; confidence: number }>;
    for (const s of SKILLS) {
      const t = this.tracks[s];
      // Average the positions from the first reversal on, plus where the staircase would go next.
      // Without a reversal the learner got everything right (or wrong): the next position is the best guess.
      const pts = t.firstReversal === undefined ? [t.position] : [...t.positions.slice(t.firstReversal), t.position];
      const position = pts.reduce((a, b) => a + b, 0) / pts.length;
      const spread = Math.sqrt(pts.reduce((a, b) => a + (b - position) ** 2, 0) / pts.length);
      const answered = t.results.length;
      const confidence = Math.max(0, Math.min(1, (answered / (this.quick ? QUICK_ORDER.length : ITEMS_PER_SKILL[s])) * (1 - spread / 12))) * (this.quick ? QUICK_CONFIDENCE : 1);
      // Too few answers (skipped items): fall back to a cautious A1.2 start.
      const pos = answered >= 2 ? position : Math.min(position, 4);
      out[s] = { position: Math.round(pos * 10) / 10, level: levelOfPosition(pos), confidence: Math.round(confidence * 100) / 100 };
    }
    return out;
  }

  /**
   * The suggested start unit and the units the learner can skip. The start follows the weaker skills
   * (the course teaches all five together), so it is the lower of the median and the mean of the skills, minus one unit.
   */
  result(): Placing & { positions: Record<Skill, number> } {
    const est = this.estimates();
    const ps = SKILLS.map((s) => est[s].position).sort((a, b) => a - b);
    const median = ps[2]!;
    const mean = ps.reduce((a, b) => a + b, 0) / ps.length;
    const start = Math.max(1, Math.min(32, Math.floor(Math.min(median, mean)) - 1));
    const byNumber = [...this.units].sort((a, b) => a.number - b.number);
    const startUnit = byNumber.find((u) => u.number >= start) ?? byNumber[0]!;
    return {
      startUnitId: startUnit.id,
      testedOutUnitIds: byNumber.filter((u) => u.number < startUnit.number).map((u) => u.id),
      perSkill: Object.fromEntries(SKILLS.map((s) => [s, { level: est[s].level, confidence: est[s].confidence }])) as Record<Skill, { level: CefrLevel; confidence: number }>,
      positions: Object.fromEntries(SKILLS.map((s) => [s, est[s].position])) as Record<Skill, number>,
    };
  }
}
