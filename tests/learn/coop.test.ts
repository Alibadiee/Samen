import { UNITS } from '../../src/content/load';
import { checkAnswer } from '../../src/learn/checker';
import { compareCards, COOP_GAME_TTL_MS, COOP_MODES, COOP_OPEN_MS, CoopChannel, CoopNotFoundError, lookBack, makeCoopSet, newCoopCode, newSeed, PICK_MODES, pointsFor, scoreCoop, seededShuffle, togetherMode } from '../../src/learn/coop';
import { foldProfile } from '../../src/core/fold';
import { planGame, setOf } from '../../src/learn/gameItems';
import { FakeRelay } from '../../src/sync/fakeRelay';

describe('co-op item sets', () => {
  it('are the same on both laptops for a seed and differ between seeds', () => {
    for (const mode of COOP_MODES) {
      const a = makeCoopSet(mode, UNITS, 8, 'seed-1');
      const b = makeCoopSet(mode, UNITS, 8, 'seed-1');
      expect(b).toEqual(a);
      if (mode === 'roleplay') expect(a.roleplay?.roleplay.script.length).toBeGreaterThan(3);
      else expect(a.items).toHaveLength(10);
    }
    expect(makeCoopSet('wordDuel', UNITS, 8, 'x').items).not.toEqual(makeCoopSet('wordDuel', UNITS, 8, 'y').items);
  });

  it('only use units both have opened', () => {
    const set = makeCoopSet('coopQuiz', UNITS, 3, 's', 30);
    expect(set.items.every((i) => i.kind === 'exercise' && Number(i.unitId.slice(1)) <= 3)).toBe(true);
    const spot = makeCoopSet('spotTheError', UNITS, 32, 's');
    expect(spot.items.every((i) => i.kind === 'exercise' && i.exercise.kind === 'errorSpot')).toBe(true);
  });

  it('a new game asks for what was learned lately in at least half of the questions', () => {
    for (const mode of ['wordDuel', 'flashcards', 'coopQuiz'] as const) {
      const late = makeCoopSet(mode, UNITS, 12, 'n-x', 20).items.filter((i) => ['u10', 'u11', 'u12'].includes(i.id.slice(0, 3)));
      expect(late.length).toBeGreaterThanOrEqual(mode === 'flashcards' ? 7 : 10);
      expect(makeCoopSet(mode, UNITS, 1, 'n-x', 20).items).toHaveLength(20);
    }
    for (const seed of ['n-a', 'n-b', 'n-c']) expect(['u10', 'u11', 'u12']).toContain(makeCoopSet('roleplay', UNITS, 12, seed).roleplay!.unitId);
  });

  it('a duel asks what was learned, and for beginners the first words of the unit', () => {
    const st = foldProfile('p', []);
    const first = UNITS[0]!.lexicon.filter((l) => l.pos !== 'phrase').slice(0, 16).map((l) => `u01/${l.id}`);
    expect(new Set(planGame('wordDuel', UNITS, [st], 1, 16).items)).toEqual(new Set(first));
    for (const l of UNITS[2]!.lexicon) st.reviewsByCard[`w:u03:${l.id}:r`] = [{ rating: 3, wall: 1, durationMs: 1, eventId: l.id }];
    const plan = planGame('wordDuel', UNITS, [st], 5, 16);
    expect(plan.items!.every((id) => id.startsWith('u03/'))).toBe(true);
    // The other device builds the same game from the plan, whatever its version draws by itself.
    expect(setOf(UNITS, JSON.parse(JSON.stringify({ ...plan, seed: 'other' }))).items.map((i) => i.id)).toEqual(plan.items);
    // Both have to know it when both are on this device.
    expect(planGame('wordDuel', UNITS, [st, foldProfile('q', [])], 5, 16).items!.every((id) => id.startsWith('u05/'))).toBe(true);
  });

  it('a quiz asks the lessons that were done, and the plan stays small enough to send', () => {
    const st = foldProfile('p', []);
    for (const l of UNITS[0]!.lessons) st.lessons[`u01/${l.id}`] = { unitId: 'u01', bestScore: 1, completions: 1, lastWall: 1, lit: true };
    const plan = planGame('coopQuiz', UNITS, [st], 2, 20);
    expect(plan.items).toHaveLength(20);
    expect(plan.items!.every((id) => id.startsWith('u01/'))).toBe(true);
    expect(JSON.stringify(plan).length).toBeLessThan(1500);
    expect(setOf(UNITS, plan).items).toHaveLength(20);
  });

  it('looking back gives the right answer and its meaning for everything that went wrong', () => {
    for (const mode of COOP_MODES) {
      const set = makeCoopSet(mode, UNITS, 32, newSeed(), 40);
      const ids = set.roleplay ? set.roleplay.roleplay.script.map((_, i) => `1-${i}`) : set.items.map((i) => i.id);
      const again = lookBack(set, ids.map((itemId, i) => ({ itemId, correct: i === 0, ms: 1 })));
      expect(again).toHaveLength(ids.length - 1);
      expect(again.every((x) => x.line.text && x.en)).toBe(true);
    }
  });

  it('word duel answers include the article and are checkable', () => {
    const set = makeCoopSet('wordDuel', UNITS, 5, 'w', 20);
    for (const item of set.items) {
      if (item.kind !== 'word') continue;
      expect(checkAnswer(item.answers[0]!, item.answers).verdict).toBe('correct');
      if (item.hint === 'with de or het') expect(item.answers[0]).toMatch(/^(de|het) /);
    }
  });

  it('flashcards mix words both have reached with everyday phrases', () => {
    const { items } = makeCoopSet('flashcards', UNITS, 2, 's', 20);
    expect(items.every((i) => i.kind === 'card')).toBe(true);
    const phrases = items.filter((i) => i.id.startsWith('u00/')).length;
    expect(phrases).toBe(6);
    expect(items.filter((i) => /^u0[12]\//.test(i.id))).toHaveLength(20 - phrases);
    expect(new Set(items.map((i) => i.id)).size).toBe(20);
  });

  it('the evening ends with one of the games to choose from, and never with roleplay', () => {
    const modes = Array.from({ length: 10 }, (_, d) => togetherMode(`2027-01-${10 + d}`));
    expect(modes).toContain('flashcards');
    expect(new Set(modes)).toEqual(new Set(PICK_MODES.filter((m) => m !== 'roleplay')));
  });

  it('shuffle keeps all elements', () => {
    expect(seededShuffle([1, 2, 3, 4, 5], 'a').sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('scoring', () => {
  it('rewards speed in duels and both-right in the quiz', () => {
    expect(pointsFor('wordDuel', { itemId: 'a', correct: true, ms: 1000 })).toBe(15);
    expect(pointsFor('wordDuel', { itemId: 'a', correct: true, ms: 20_000 })).toBe(10);
    expect(pointsFor('wordDuel', { itemId: 'a', correct: false, ms: 500 })).toBe(0);
    const mine = [{ itemId: 'a', correct: true, ms: 3000 }, { itemId: 'b', correct: false, ms: 3000 }];
    const partner = [{ itemId: 'a', correct: true, ms: 3000 }, { itemId: 'b', correct: true, ms: 3000 }];
    expect(scoreCoop('coopQuiz', mine, partner)).toEqual({ mine: 10, partner: 20, team: 35, bothRight: 1 });
  });
});

it('comparing cards leaves out what the other has not answered', () => {
  const a = (itemId: string, correct: boolean) => ({ itemId, correct, ms: 1 });
  expect(compareCards([a('x', true), a('y', false), a('z', true)], [a('x', false), a('y', true)])).toEqual({ both: [], onlyMe: ['x'], onlyPartner: ['y'], neither: [] });
});

describe('two-laptop channel', () => {
  it('host and guest share a game through the relay and clean up', async () => {
    const relay = new FakeRelay();
    const host = await CoopChannel.host(relay, { mode: 'wordDuel', seed: 's', upToUnit: 6, count: 10, hostProfileId: 'p1' }, 1000, 'ABCDE');
    const guest = await CoopChannel.join(relay, ' abcde ');
    expect(guest.meta).toEqual(host.meta);
    await host.publish({ profileId: 'p1', displayName: 'Ali', answers: [{ itemId: 'x', correct: true, ms: 900 }], done: false, updatedAt: 1 });
    await guest.publish({ profileId: 'p2', displayName: 'Negar', answers: [], done: true, updatedAt: 2 });
    const seen = await host.progress();
    expect(Object.keys(seen).sort()).toEqual(['p1', 'p2']);
    expect(seen.p2!.done).toBe(true);
    await host.cleanUp();
    await expect(CoopChannel.join(relay, 'ABCDE')).rejects.toBeInstanceOf(CoopNotFoundError);
    await expect(CoopChannel.join(relay, 'bad!')).rejects.toBeInstanceOf(CoopNotFoundError);
    expect(newCoopCode(() => 0)).toBe('AAAAA');
  });

  it('offers a waiting game to the partner only, until someone joins or it gets old', async () => {
    let clock = 1_000_000;
    const relay = new FakeRelay(() => clock);
    const host = await CoopChannel.host(relay, { mode: 'wordDuel', seed: 's', upToUnit: 6, count: 10, hostProfileId: 'p1', hostName: 'Ali' }, clock, 'ABCDE');
    const hello = (profileId: string) => ({ profileId, displayName: profileId, answers: [], done: false, updatedAt: clock });
    await host.publish(hello('p1'));
    expect(await CoopChannel.findOpen(relay, 'p2', clock)).toEqual({ code: 'ABCDE', mode: 'wordDuel', hostName: 'Ali' });
    expect(await CoopChannel.findOpen(relay, 'p1', clock)).toBeNull();
    expect(await CoopChannel.findOpen(relay, 'p2', clock + COOP_OPEN_MS)).toBeNull();
    clock += 1000;
    await (await CoopChannel.join(relay, 'ABCDE')).publish(hello('p2'));
    expect(await CoopChannel.findOpen(relay, 'p2', clock)).toBeNull();
  });

  it('sweeps games idle for more than a day when a new game starts, and keeps recent ones', async () => {
    let clock = 1_700_000_000_000;
    const relay = new FakeRelay(() => clock);
    const meta = { mode: 'wordDuel' as const, seed: 's', upToUnit: 3, count: 10, hostProfileId: 'p1' };
    const old = await CoopChannel.host(relay, meta, clock, 'OLDGM');
    await old.publish({ profileId: 'p1', displayName: 'Ali', answers: [], done: true, updatedAt: clock });
    clock += COOP_GAME_TTL_MS + 60_000;
    // Starting a new game a day later removes the old one (meta + progress) and keeps the new one.
    await CoopChannel.host(relay, meta, clock, 'NEWGM');
    await expect(CoopChannel.join(relay, 'OLDGM')).rejects.toBeInstanceOf(CoopNotFoundError);
    expect((await CoopChannel.join(relay, 'NEWGM')).meta.code).toBe('NEWGM');
    expect(await CoopChannel.sweep(relay, clock)).toBe(0);
  });
});
