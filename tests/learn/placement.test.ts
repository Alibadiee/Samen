import { UNITS } from '../../src/content/load';
import { SKILLS, type Skill } from '../../src/core/events';
import { foldProfile } from '../../src/core/fold';
import type { SamenEvent } from '../../src/core/events';
import { lessonKey } from '../../src/learn/planner';
import { ITEMS_PER_SKILL, levelOfPosition, placedAt, PlacementSession } from '../../src/learn/placement';
import { describeSkill, readiness } from '../../src/learn/readiness';
import { makeDevice, newProfileId } from '../helpers';

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A simulated learner who knows the course up to `ability` in each skill. Multiple choice can be guessed. */
function takeTest(ability: Record<Skill, number>, seed: number, quick = false) {
  const random = rng(seed);
  const s = new PlacementSession(UNITS, `seed-${seed}`, quick);
  for (let item = s.next(); item; item = s.next()) {
    const guess = item.exercise.kind === 'multipleChoice' || item.exercise.kind === 'listenChoose' ? 0.25 : 0.02;
    const p = guess + (1 - guess) / (1 + Math.exp(-(ability[item.skill] - item.position) / 1.5));
    s.answer(random() < p);
  }
  return s;
}

describe('placement', () => {
  it('maps unit positions to levels', () => {
    expect(levelOfPosition(3)).toBe('A1.2');
    expect(levelOfPosition(7)).toBe('A2.1');
    expect(levelOfPosition(22.9)).toBe('A2.2');
    expect(levelOfPosition(25)).toBe('B1.1');
    expect(levelOfPosition(32)).toBe('B1.2');
  });

  it('asks every skill, interleaved, with items it can mark, and no item twice', () => {
    const s = new PlacementSession(UNITS, 'x');
    const seen = new Set<string>();
    const skills: Skill[] = [];
    for (let item = s.next(); item; item = s.next()) {
      expect(s.next()).toBe(item);
      const key = `${item.unitId}/${item.exercise.id}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      skills.push(item.skill);
      expect(item.exercise.skill).toBe(item.skill);
      s.answer(true);
    }
    expect(skills.length).toBe(Object.values(ITEMS_PER_SKILL).reduce((a, b) => a + b, 0));
    expect(skills.slice(0, 5)).toEqual([...SKILLS]);
    expect(() => s.answer(true)).toThrow();
  });

  it('is deterministic for a seed', () => {
    const ids = (seed: string) => {
      const s = new PlacementSession(UNITS, seed);
      const out: string[] = [];
      for (let i = s.next(); i; i = s.next()) {
        out.push(i.exercise.id);
        s.answer(out.length % 3 !== 0);
      }
      return out;
    };
    expect(ids('a')).toEqual(ids('a'));
  });

  it('all right goes to B1, all wrong to the first unit', () => {
    const hi = new PlacementSession(UNITS, 'hi');
    for (let i = hi.next(); i; i = hi.next()) hi.answer(true);
    expect(hi.result().perSkill.grammar.level).toMatch(/^B1/);
    const lo = new PlacementSession(UNITS, 'lo');
    for (let i = lo.next(); i; i = lo.next()) lo.answer(false);
    const r = lo.result();
    expect(r.startUnitId).toBe('u01');
    expect(r.testedOutUnitIds).toEqual([]);
  });

  it('skipped items lower confidence and keep a cautious estimate', () => {
    const s = new PlacementSession(UNITS, 'skip');
    for (let i = s.next(); i; i = s.next()) {
      if (i.skill === 'speaking') s.skip();
      else s.answer(true);
    }
    const e = s.estimates();
    expect(e.speaking.confidence).toBe(0);
    expect(e.speaking.position).toBeLessThanOrEqual(8);
  });

  it('recovers simulated learners within four units in most skills', () => {
    const random = rng(7);
    let within = 0;
    let total = 0;
    let startOk = 0;
    for (let k = 0; k < 60; k++) {
      const base = 2 + random() * 24;
      const ability = Object.fromEntries(SKILLS.map((s) => [s, Math.max(1, Math.min(32, base + (random() - 0.5) * 6))])) as Record<Skill, number>;
      const s = takeTest(ability, k);
      const pos = s.result().positions;
      for (const sk of SKILLS) {
        total++;
        if (Math.abs(pos[sk] - ability[sk]) <= 4) within++;
      }
      const start = UNITS.find((u) => u.id === s.result().startUnitId)!.number;
      const weakest = Math.min(...Object.values(ability));
      // Never start far past what the weakest skill can handle.
      if (start <= weakest + 4) startOk++;
    }
    expect(within / total).toBeGreaterThan(0.7);
    expect(startOk / 60).toBeGreaterThan(0.85);
  });
});

describe('the quick check', () => {
  it('has twelve questions and finds the house nearly as well', () => {
    const random = rng(11);
    let near = 0;
    let far = 0;
    for (let k = 0; k < 200; k++) {
      const base = 1 + random() * 27;
      const s = takeTest(Object.fromEntries(SKILLS.map((x) => [x, base])) as Record<Skill, number>, k, true);
      expect(s.answered).toBe(12);
      const start = UNITS.find((u) => u.id === s.result().startUnitId)!.number;
      if (Math.abs(start - base) <= 4) near++;
      if (start > base + 4) far++;
      expect(s.result().perSkill.grammar.confidence).toBeLessThanOrEqual(0.6);
    }
    expect(near / 200).toBeGreaterThan(0.75);
    // Too far into the course is worse than a little too easy.
    expect(far / 200).toBeLessThan(0.08);
  });

  it('starts at the first house when nothing was right, and where the learner says', () => {
    const s = new PlacementSession(UNITS, 'x', true);
    while (s.next()) s.answer(false);
    expect(s.result().startUnitId).toBe('u01');
    const p = placedAt(UNITS, 9);
    expect(p.startUnitId).toBe('u09');
    expect(p.testedOutUnitIds).toHaveLength(8);
    expect(p.perSkill.reading.level).toBe('A2.1');
    expect(placedAt(UNITS, 3, s.result()).perSkill).toEqual(s.result().perSkill);
  });
});

describe('readiness report', () => {
  it('combines placement, lessons, unit tests and known words', () => {
    const d = makeDevice();
    const p = newProfileId();
    const events: SamenEvent[] = [
      d.factory.create(p, 'profileCreated', { displayName: 'Negar', avatar: 'tulip', showPersianNotes: true, dailyGoalMinutes: 40 }),
      d.factory.create(p, 'placementTaken', {
        perSkill: {
          grammar: { level: 'A2.1', confidence: 0.8 },
          reading: { level: 'A2.1', confidence: 0.8 },
          listening: { level: 'A1.2', confidence: 0.7 },
          writing: { level: 'A1.2', confidence: 0.6 },
          speaking: { level: 'A1.2', confidence: 0.5 },
        },
        startUnitId: 'u05',
        testedOutUnitIds: ['u01', 'u02', 'u03', 'u04'],
        base: null,
      }),
    ];
    const u5 = UNITS.find((u) => u.id === 'u05')!;
    for (const l of u5.lessons) events.push(d.factory.create(p, 'lessonCompleted', { lessonId: l.id, unitId: 'u05', score: 0.9, durationMs: 600_000 }));
    events.push(d.factory.create(p, 'lessonCompleted', { lessonId: 'test', unitId: 'u05', score: 0.8, durationMs: 900_000 }));
    for (let i = 0; i < 12; i++) events.push(d.factory.create(p, 'attempt', { exerciseId: `u05/x0${i}`, skill: 'listening', score: 0.3, errorTags: [], durationMs: 20_000, evaluator: 'exact' }));
    const state = foldProfile(p, events);
    const r = readiness(state, UNITS, new Map());
    expect(r.unitsPassed).toEqual(['u05']);
    const g = r.skills.find((s) => s.skill === 'grammar')!;
    expect(g.level).toBe('A2.1');
    expect(g.basis).toBe('placement');
    const listening = r.skills.find((s) => s.skill === 'listening')!;
    expect(listening.accuracy).toBeCloseTo(0.3);
    expect(listening.position).toBeLessThan(r.skills.find((s) => s.skill === 'writing')!.position);
    expect(r.weakest).toBe('listening');
    // A learner with nothing measured gets no strongest/weakest claim.
    const blank = readiness(foldProfile('nobody', []), UNITS, new Map());
    expect(blank.weakest).toBeUndefined();
    expect(blank.strongest).toBeUndefined();
    const firstFour = UNITS.filter((u) => u.number <= 4).reduce((n, u) => n + u.lexicon.length, 0);
    expect(r.knownWords).toBe(firstFour);
    expect(r.b1Readiness).toBeGreaterThan(5);
    expect(r.b1Readiness).toBeLessThan(40);
    expect(describeSkill(g)).toMatch(/^Grammar: A2\.1, .* to A2\.2\.$/);
  });

  it('a new profile is not measured yet', () => {
    const d = makeDevice();
    const p = newProfileId();
    const state = foldProfile(p, [d.factory.create(p, 'profileCreated', { displayName: 'Ali', avatar: 'bike', showPersianNotes: false, dailyGoalMinutes: 30 })]);
    const r = readiness(state, UNITS, new Map());
    expect(r.skills.every((s) => s.basis === 'none')).toBe(true);
    expect(describeSkill(r.skills[0]!)).toMatch(/not measured yet/);
    expect(r.b1Readiness).toBe(0);
    void lessonKey;
  });
});
