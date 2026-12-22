import 'fake-indexeddb/auto';
import { Learning, weakTagScores, XP } from '../../src/app/learning';
import { SamenService } from '../../src/app/service';
import { UNITS } from '../../src/content/load';
import { PlacementSession } from '../../src/learn/placement';
import { lessonKey } from '../../src/learn/planner';
import { FakeRelay } from '../../src/sync/fakeRelay';

async function setup() {
  const svc = await SamenService.start(`learn-${Math.random()}`, { autoSyncMs: 0 });
  const learning = new Learning(svc, UNITS);
  const p = await svc.createProfile('Negar', 'tulip');
  return { svc, learning, p };
}

describe('Learning', () => {
  it('a first plan introduces words and the first lesson', async () => {
    const { learning, p } = await setup();
    const { plan } = await learning.plan(p, 45);
    expect(plan.newCards.length).toBeGreaterThan(5);
    expect(plan.reviews).toEqual([]);
    expect(plan.nextLesson?.unit.id).toBe('u01');
  });

  it('reviews become cards that are not new any more and count towards the daily limit', async () => {
    const { learning, p } = await setup();
    const { plan } = await learning.plan(p, 45);
    for (const id of plan.newCards) await learning.review(p, id, 3, 4000);
    const again = await learning.plan(p, 45);
    for (const id of plan.newCards) expect(again.plan.newCards).not.toContain(id);
    // Produce cards of the words just seen become available.
    expect(again.plan.newCards.some((c) => c.endsWith(':p'))).toBe(true);
  });

  it('completing lessons moves the plan on and awards XP; passing the unit test adds a bonus once', async () => {
    const { learning, svc, p } = await setup();
    const u1 = UNITS[0]!;
    for (const l of u1.lessons) await learning.completeLesson(p, 'u01', l.id, 0.9, 600_000);
    expect((await learning.plan(p)).plan.nextLesson?.unit.id).toBe('u02');
    const first = await learning.completeLesson(p, 'u01', 'test', 0.8, 900_000);
    expect(first).toEqual({ xp: XP.lesson(0.8) + XP.unitTestPassed, passedUnit: true });
    const second = await learning.completeLesson(p, 'u01', 'test', 0.9, 900_000);
    expect(second.passedUnit).toBe(false);
    const st = await svc.profileState(p);
    expect(st.lessons[lessonKey('u01', 'les-1')]?.completions).toBe(1);
    expect(st.xpTotal).toBe(u1.lessons.length * XP.lesson(0.9) + first.xp + second.xp);
    expect((await learning.report(p)).unitsPassed).toEqual(['u01']);
  });

  it('weak points come from recent errors and fade with right answers', async () => {
    const { learning, svc, p } = await setup();
    const ex = UNITS[0]!.exercises.find((e) => e.tags.includes('v2'))!;
    for (let i = 0; i < 4; i++) await learning.attempt(p, { unitId: 'u01', exercise: ex, score: 0, errorTags: ['v2'], durationMs: 20_000, evaluator: 'rule' });
    let st = await svc.profileState(p);
    expect(weakTagScores(st, Date.now()).v2).toBe(4);
    expect((await learning.plan(p)).plan.weak[0]?.tag).toBe('v2');
    for (let i = 0; i < 4; i++) await learning.attempt(p, { unitId: 'u01', exercise: ex, score: 1, errorTags: [], durationMs: 10_000, evaluator: 'exact' });
    st = await svc.profileState(p);
    expect(weakTagScores(st, Date.now()).v2).toBe(2);
    expect(weakTagScores(st, Date.now() + 40 * 86_400_000)).toEqual({});
    // Just-practised exercises are not picked again for weak-point practice.
    expect(st.exerciseLastWall[`u01/${ex.id}`]).toBeGreaterThan(0);
  });

  it('saves a placement, which sets the start unit', async () => {
    const { learning, p } = await setup();
    const s = new PlacementSession(UNITS, 'p');
    for (let i = s.next(); i; i = s.next()) s.answer(i.position <= 10);
    await learning.savePlacement(p, s);
    const { plan, state } = await learning.plan(p);
    expect(state.placement?.startUnitId).toBe(s.result().startUnitId);
    expect(plan.nextLesson?.unit.id).toBe(s.result().startUnitId);
    const r = await learning.report(p);
    expect(r.skills.every((x) => x.basis !== 'none')).toBe(true);
  });

  it('a placement taken on both computers is a conflict to resolve first', async () => {
    const relay = new FakeRelay();
    const opts = { relayFactory: () => relay, autoSyncMs: 0 };
    const a = await SamenService.start(`pa-${Math.random()}`, opts);
    const b = await SamenService.start(`pb-${Math.random()}`, opts);
    await a.pair({ url: 'https://test.supabase.co', key: 'k', code: 'c' });
    await b.pair({ url: 'https://test.supabase.co', key: 'k', code: 'c' });
    const p = await a.createProfile('Ali', 'bike');
    await a.syncNow();
    await b.syncNow();
    const la = new Learning(a, UNITS);
    const lb = new Learning(b, UNITS);
    const take = (seed: string, cut: number) => {
      const s = new PlacementSession(UNITS, seed);
      for (let i = s.next(); i; i = s.next()) s.answer(i.position <= cut);
      return s;
    };
    await la.savePlacement(p, take('a', 6));
    await lb.savePlacement(p, take('b', 20));
    await a.syncNow();
    await b.syncNow();
    await a.syncNow();
    const st = await a.profileState(p);
    expect(st.conflicts.map((c) => c.field)).toEqual(['placement']);
    await expect(la.savePlacement(p, take('c', 10))).rejects.toThrow(/both computers/);
  });
});
