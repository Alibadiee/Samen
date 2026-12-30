import 'fake-indexeddb/auto';
import { Learning } from '../../src/app/learning';
import { SamenService } from '../../src/app/service';
import { UNITS } from '../../src/content/load';
import type { ProfileState } from '../../src/core/fold';
import type { CardState } from '../../src/learn/srs';
import { decorations, houses, tulips, weekEvenings, weekGoal } from '../../src/learn/street';

async function two() {
  const service = await SamenService.start(`street-${Math.random()}`, { autoSyncMs: 0 });
  const learning = new Learning(service, UNITS);
  return { service, learning, ali: await service.createProfile('Ali', 'tulip'), negar: await service.createProfile('Negar', 'tulip') };
}
const withDays = (...days: string[]) => ({ practisedDays: new Set(days) }) as unknown as ProfileState;
const withGames = (...ids: string[]) => ({ coopResults: ids.map((sessionId) => ({ sessionId })) }) as unknown as ProfileState;
const card = (cardId: string, lapses: number, isLeech = false, isDue = false) => ({ cardId, isLeech, isDue, card: { lapses } }) as unknown as CardState;

describe('the street', () => {
  it('every unit is a house with six windows and a door', () => {
    expect(UNITS).toHaveLength(32);
    expect(UNITS.every((u) => u.lessons.length === 7)).toBe(true);
  });

  it('a new learner starts at the first house; the rest are plots', async () => {
    const { service, ali } = await two();
    const h = houses(UNITS, await service.profileState(ali));
    expect(h[0]).toMatchObject({ current: true, built: true, lit: 0, lantern: false, skipped: false });
    expect(h.slice(1).every((x) => !x.built && !x.current)).toBe(true);
  });

  it('lessons light windows, a passed test lights the lantern, and flowers need both learners', async () => {
    const { service, learning, ali, negar } = await two();
    const u = UNITS[0]!;
    for (const l of u.lessons) await learning.completeLesson(ali, u.id, l.id, 0.9, 1000);
    await learning.completeLesson(ali, u.id, 'test', 0.5, 1000);
    let me = await service.profileState(ali);
    let partner = await service.profileState(negar);
    expect(houses(UNITS, me, partner)[0]).toMatchObject({ lit: 7, done: 7, lantern: false, flowers: false });

    await learning.completeLesson(ali, u.id, 'test', 0.8, 1000);
    for (const l of u.lessons) await learning.completeLesson(negar, u.id, l.id, 0.9, 1000);
    me = await service.profileState(ali);
    partner = await service.profileState(negar);
    const h = houses(UNITS, me, partner);
    expect(h[0]).toMatchObject({ lit: 7, lantern: true, flowers: true });
    expect(h[1]).toMatchObject({ current: true, built: true });
  });

  it('houses before a later starting point stand, marked as skipped', async () => {
    const { service, ali } = await two();
    await service.changeSetting(ali, 'startUnitId', 'u05');
    const h = houses(UNITS, await service.profileState(ali));
    expect(h.slice(0, 4).every((x) => x.skipped && x.built)).toBe(true);
    expect(h[4]).toMatchObject({ skipped: false, current: true });
  });
});

describe('the week together', () => {
  it('counts Monday to Sunday for both learners', () => {
    // 2026-12-20 is a Sunday, 2026-12-21 a Monday.
    const a = withDays('2026-12-20', '2026-12-21', '2026-12-22');
    const b = withDays('2026-12-21', '2026-12-19');
    expect(weekEvenings([a, b], '2026-12-22')).toBe(3);
    expect(weekEvenings([a, b], '2026-12-20')).toBe(2);
    expect(weekGoal(2)).toBe(6);
  });
});

describe('tulips and decorations', () => {
  it('only words that were trouble and are known again flower, closed while due', () => {
    expect(tulips([card('b', 7), card('a', 6, false, true), card('c', 8, true), card('d', 2)])).toEqual([
      { cardId: 'a', open: false },
      { cardId: 'b', open: true },
    ]);
  });

  it('games played together add decorations, each game counted once', () => {
    expect(decorations(withGames())).toEqual({ earned: [], next: { name: 'a boat', inGames: 1 } });
    expect(decorations(withGames('1', '1', '2'))).toEqual({ earned: ['boat'], next: { name: 'street lamps', inGames: 1 } });
    expect(decorations(withGames(...'abcdefghij')).next).toBeNull();
  });
});
