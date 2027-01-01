import 'fake-indexeddb/auto';
import { Learning, weakTagScores, XP } from '../../src/app/learning';
import { SamenService } from '../../src/app/service';
import { UNITS } from '../../src/content/load';
import { nextWork, outline, workFor } from '../../src/learn/evening';
import { PlacementSession } from '../../src/learn/placement';
import { choiceFor } from '../../src/learn/forms';
import { ownId } from '../../src/learn/ownWords';
import { lessonKey, lexemeOf } from '../../src/learn/planner';
import { FakeRelay } from '../../src/sync/fakeRelay';

async function setup() {
  const svc = await SamenService.start(`learn-${Math.random()}`, { autoSyncMs: 0 });
  const learning = new Learning(svc, UNITS);
  const p = await svc.createProfile('Negar', 'tulip');
  return { svc, learning, p };
}

describe('Learning', () => {
  it('a first evening introduces words and the first lesson', async () => {
    const { learning, p } = await setup();
    const t = await learning.tonight(p);
    expect(t.fresh).toHaveLength(10);
    expect(t.due).toEqual([]);
    expect(workFor(t, 0)?.unit.id).toBe('u01');
    expect(outline(t, 60).parts).toMatchObject({ warm: 0 });
  });

  it('words met today count towards the ten a day', async () => {
    const { learning, p } = await setup();
    const t = await learning.tonight(p);
    for (const w of t.fresh.slice(0, 4)) await learning.review(p, `${w}:r`, 3, 4000);
    const again = await learning.tonight(p);
    expect(again.fresh).toHaveLength(6);
    // They are asked from English to Dutch on another evening.
    expect(again.recall).toEqual([]);
    // Phrases have their own count.
    expect(again.phrases).toHaveLength(3);
    await learning.review(p, `${again.phrases[0]}:r`, 3, 4000);
    const third = await learning.tonight(p);
    expect([third.fresh.length, third.phrases.length]).toEqual([6, 2]);
  });

  it('listening along counts as practice today, in minutes', async () => {
    const { learning, svc, p } = await setup();
    await learning.listened(p, 0.3);
    expect((await svc.profileState(p)).practisedDays.size).toBe(0);
    await learning.listened(p, 10);
    const st = await svc.profileState(p);
    expect(st.practisedDays.has(learning.today())).toBe(true);
    expect(st.minutesByDay[learning.today()]).toBe(10);
    expect(st.xpTotal).toBe(10);
    expect(st.attemptsBySkill.listening.count).toBe(0);
  });

  it('a word of their own comes first tonight, with a sentence of the course, and stays away when it is taken away', async () => {
    const { learning, svc, p } = await setup();
    const id = await learning.addWord(p, { nl: 'bezorgd', en: 'worried' });
    const withOwn = await learning.addWord(p, { nl: 'brievenbus', article: 'de', en: 'letter box', example: { nl: 'De brief ligt in de brievenbus.', en: 'The letter is in the letter box.' } });
    await learning.star(p, 'w:u12:l-rooster', true);
    const t = await learning.tonight(p);
    expect(t.fresh).toHaveLength(10);
    expect(t.fresh.slice(0, 4)).toEqual([ownId(id), ownId(withOwn), 'w:u12:l-rooster', 'w:u01:l-naam']);
    expect(lexemeOf(UNITS, ownId(withOwn))!.lexeme).toMatchObject({ lemma: 'brievenbus', article: 'de', pos: 'noun', example: { nl: 'De brief ligt in de brievenbus.' } });
    // It is reviewed like any other word, in every form there is.
    await learning.review(p, `${ownId(withOwn)}:r`, 3, 4000);
    expect((await learning.tonight(p)).fresh).toHaveLength(9);
    const choice = choiceFor(UNITS, `${ownId(withOwn)}:r`, lexemeOf(UNITS, ownId(withOwn))!.lexeme, 1, true)!;
    expect(choice.options).toHaveLength(4);
    const st = await svc.profileState(p);
    await learning.removeWord(p, st.ownWords[withOwn]!);
    expect([...(await learning.tonight(p)).cards.keys()]).toEqual([]);
    expect(Object.keys((await svc.profileState(p)).ownWords)).toEqual([id]);
  });

  it('a star is kept, and the last tap decides', async () => {
    const { learning, svc, p } = await setup();
    const w = 'w:u01:l-naam';
    await learning.star(p, w, true);
    expect(Object.keys((await svc.profileState(p)).starred)).toEqual([w]);
    await learning.star(p, w, false);
    expect((await svc.profileState(p)).starred).toEqual({});
  });

  it('a lesson with too many mistakes half lights its window; doing better later lights it and pays the difference', async () => {
    const { learning, svc, p } = await setup();
    const first = await learning.completeLesson(p, 'u01', 'les-1', 0.2, 60_000);
    expect(first).toEqual({ xp: 10, passedUnit: false, newlyLit: false });
    expect((await svc.profileState(p)).lessons['u01/les-1']?.lit).toBe(false);
    expect(await learning.completeLesson(p, 'u01', 'les-1', 0.2, 1000, true)).toMatchObject({ xp: 0 });
    expect(await learning.completeLesson(p, 'u01', 'les-1', 0.8, 1000, true)).toEqual({ xp: 15, passedUnit: false, newlyLit: true });
    // Once lit, always lit.
    await learning.completeLesson(p, 'u01', 'les-1', 0.1, 1000);
    expect((await svc.profileState(p)).lessons['u01/les-1']?.lit).toBe(true);
  });

  it('time in a lesson is counted once: its answers, and the reading in between', async () => {
    const { learning, svc, p } = await setup();
    const ex = UNITS[0]!.exercises[0]!;
    for (let i = 0; i < 3; i++) await learning.attempt(p, { unitId: 'u01', exercise: ex, score: 1, errorTags: [], durationMs: 60_000, evaluator: 'exact' });
    await learning.completeLesson(p, 'u01', 'les-1', 1, 300_000);
    expect(Object.values((await svc.profileState(p)).minutesByDay)[0]).toBeCloseTo(5);
  });

  it('completing lessons moves the plan on and awards XP; passing the unit test adds a bonus once', async () => {
    const { learning, svc, p } = await setup();
    const u1 = UNITS[0]!;
    for (const l of u1.lessons) await learning.completeLesson(p, 'u01', l.id, 0.9, 600_000);
    expect(nextWork(UNITS, (await learning.tonight(p)).st)).toMatchObject({ unit: { id: 'u01' }, lessonId: 'test' });
    const first = await learning.completeLesson(p, 'u01', 'test', 0.8, 900_000);
    expect(first).toEqual({ xp: XP.lesson(0.8) + XP.unitTestPassed, passedUnit: true, newlyLit: false });
    expect(nextWork(UNITS, (await learning.tonight(p)).st)?.unit.id).toBe('u02');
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
    expect((await learning.tonight(p)).weak[0]).toBe('v2');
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
    await learning.savePlacement(p, s.result());
    const { st } = await learning.tonight(p);
    expect(st.placement?.startUnitId).toBe(s.result().startUnitId);
    expect(nextWork(UNITS, st)?.unit.id).toBe(s.result().startUnitId);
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
    await la.savePlacement(p, take('a', 6).result());
    await lb.savePlacement(p, take('b', 20).result());
    await a.syncNow();
    await b.syncNow();
    await a.syncNow();
    const st = await a.profileState(p);
    expect(st.conflicts.map((c) => c.field)).toEqual(['placement']);
    await expect(la.savePlacement(p, take('c', 10).result())).rejects.toThrow(/both computers/);
  });
});
