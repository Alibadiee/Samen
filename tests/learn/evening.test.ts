import { TALKS } from '../../src/content/talks';
import { UNITS } from '../../src/content/load';
import { foldProfile, type ProfileState } from '../../src/core/fold';
import { weakTagScores } from '../../src/app/learning';
import { PHRASES } from '../../src/content/phrases';
import { fits, freshFor, roomForNew, blockOf, blocksFor, CARD_SECONDS, isSpeaking, itemsFor, mustLeave, newEvening, nextBlock, nextWork, workFor, pickExercises, practiceEnds, readEvening, resize, tenMore, tonightOf, type BlockKind, type Evening, type Item } from '../../src/learn/evening';
import { lessonSteps, partEnds, PART_STEPS, STEP_SECONDS } from '../../src/learn/lesson';
import { lessonKey, lexemeForCard } from '../../src/learn/planner';

const DAY = 86_400_000;
const MIN = 60_000;
const T0 = Date.UTC(2027, 0, 4, 18);

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('the blocks of an evening', () => {
  it.each([10, 20, 30, 45, 60, 90])('%i minutes add up', (m) => {
    expect(blocksFor(m).reduce((n, b) => n + b.minutes, 0)).toBeCloseTo(m);
  });

  it('a block that is over early gives its time to the next', () => {
    // The first evening has nothing to review: the warm-up is left at once and the new words may take its time.
    const e = { ...newEvening('2027-01-04', 60, 0, T0), block: 1, ms: 10 * MIN };
    expect(blockOf(e).kind).toBe('words');
    expect(mustLeave(e, 'task')).toBe(false);
    expect(mustLeave({ ...e, ms: 17 * MIN }, 'task')).toBe(true);
  });

  it('a lesson stops at the end of a part near its time, or a little later between two tasks', () => {
    const e = { ...newEvening('2027-01-04', 60, 0, T0), block: 2 };
    const end = 8 + 8 + 15;
    const wide = (56 / 56) * end; // the long evening is not stretched at sixty minutes
    expect(mustLeave({ ...e, ms: (wide - 0.5) * MIN }, 'part')).toBe(true);
    expect(mustLeave({ ...e, ms: (wide + 1) * MIN }, 'task')).toBe(false);
    expect(mustLeave({ ...e, ms: (wide + 2) * MIN }, 'task')).toBe(true);
  });

  it('ten more minutes are ten minutes from now', () => {
    const e = { ...newEvening('2027-01-04', 60, 0, T0), block: 8, ms: 59 * MIN, done: true };
    const m = tenMore(e);
    expect(blockOf(m).kind).toBe('extra');
    expect(m.done).toBe(false);
    expect(practiceEnds(m) / MIN).toBeCloseTo(69);
    expect(practiceEnds(tenMore({ ...m, ms: 70 * MIN })) / MIN).toBeCloseTo(80);
  });

  it('another length keeps the kind of block', () => {
    const e = { ...newEvening('2027-01-04', 60, 0, T0), block: 5, ms: 40 * MIN };
    expect(blockOf(resize(e, 30)).kind).toBe('speak');
    expect(blockOf(resize({ ...e, block: 3 }, 30)).kind).toBe('lesson');
  });

  it('is read back the same evening, also past midnight, and not when damaged', () => {
    const e = newEvening('2027-01-04', 60, 0, T0);
    expect(readEvening(JSON.parse(JSON.stringify(e)), '2027-01-04', T0 + 5 * 3_600_000)).toEqual(e);
    expect(readEvening(e, '2027-01-05', T0 + 2 * 3_600_000)).toEqual(e);
    expect(readEvening({ ...e, done: true }, '2027-01-05', T0 + 2 * 3_600_000)).toBeNull();
    expect(readEvening(e, '2027-01-05', T0 + 20 * 3_600_000)).toBeNull();
    for (const bad of [null, {}, { ...e, block: 40 }, { ...e, misses: 'x' }, { ...e, ms: '3' }]) expect(readEvening(bad, '2027-01-04', T0)).toBeNull();
  });
});

describe('parts of a lesson', () => {
  it('no part is longer than twelve steps, and none ends on an explanation', () => {
    for (const u of UNITS)
      for (const l of u.lessons) {
        const steps = lessonSteps(u, l.id);
        const ends = partEnds(steps);
        expect(ends.at(-1)).toBe(steps.length);
        ends.forEach((end, i) => {
          const from = ends[i - 1] ?? 0;
          expect(end - from, `${u.id}/${l.id}`).toBeGreaterThan(0);
          expect(end - from, `${u.id}/${l.id}`).toBeLessThanOrEqual(PART_STEPS);
          if (end < steps.length) expect(steps[end - 1]!.kind).not.toBe('grammar');
        });
      }
  });
});

/** Evenings with a simulated learner, driven by the same rules as the screen. */
function simulate(nights: number, minutes: number, skip: (day: number) => boolean = () => false, accuracy = 0.8) {
  const random = rng(7);
  const st: ProfileState = foldProfile('p', []);
  const places = new Map<string, number>();
  const log: { day: number; minutes: number; kinds: BlockKind[]; words: number; due: number; lessons: number; idle: number }[] = [];
  let n = 0;
  for (let day = 0; day < nights; day++) {
    if (skip(day)) continue;
    const dayStart = T0 + day * DAY - 18 * 3_600_000;
    let e: Evening = newEvening(`d${day}`, minutes, 0, T0);
    const now = () => T0 + day * DAY + e.ms;
    const tonight = () => tonightOf(UNITS, st, now(), dayStart, weakTagScores(st, now()));
    const spend = (s: number) => (e = { ...e, ms: e.ms + s * (0.7 + random() * 0.6) * 1000 });
    const attempt = (id: string, tags: readonly string[], ok: boolean) => {
      st.exerciseLastWall[id] = now();
      for (const t of tags) {
        const h = (st.tagHistory[t] ??= []);
        h.push({ wall: now(), ok });
        if (h.length > 60) h.shift();
      }
    };
    const review = (cardId: string, ok: boolean) => (st.reviewsByCard[cardId] ??= []).push({ rating: ok ? 3 : 1, wall: now(), durationMs: 9000, eventId: String(n++) });
    const row = { day, minutes: 0, kinds: [] as BlockKind[], words: 0, due: tonight().due.length, lessons: 0, idle: 0 };
    e = { ...e, block: 0 };
    for (let guard = 0; guard < 40 && blockOf(e).kind !== 'wrap'; guard++) {
      const { kind } = blockOf(e);
      const from = e.ms;
      if (kind === 'break') spend(110);
      else if (kind === 'lesson' || kind === 'more' || kind === 'extra') {
        for (let stop = false; !stop; ) {
          const w = workFor(tonight(), row.lessons);
          if (!w) {
            row.idle++;
            for (const it of itemsFor(kind, tonight(), e)) {
              if (mustLeave(e, 'part') || it.kind !== 'exercise') break;
              spend(40);
              attempt(`${it.unitId}/${it.exercise.id}`, it.exercise.tags, random() < accuracy);
            }
            break;
          }
          const steps = lessonSteps(w.unit, w.lessonId);
          const ends = partEnds(steps);
          const key = lessonKey(w.unit.id, w.lessonId);
          let i = places.get(key) ?? 0;
          if (mustLeave(e, 'part', STEP_SECONDS[steps[i]!.kind] * 1000)) break;
          while (i < steps.length) {
            const s = steps[i]!;
            spend(STEP_SECONDS[s.kind]);
            if (s.kind !== 'grammar') attempt(`${w.unit.id}/${s.id}`, s.kind === 'exercise' ? s.exercise.tags : [], random() < accuracy);
            i++;
            if (i < steps.length && mustLeave(e, ends.includes(i) ? 'part' : 'task', STEP_SECONDS[steps[i]!.kind] * 1000)) {
              stop = true;
              break;
            }
          }
          if (i < steps.length) places.set(key, i);
          else {
            places.delete(key);
            st.lessons[key] = { unitId: w.unit.id, bestScore: 0.8, completions: 1, lastWall: now(), lit: true };
            row.lessons++;
          }
        }
      } else {
        const items: Item[] = itemsFor(kind, tonight(), e);
        for (const it of items) {
          if (mustLeave(e, 'task')) break;
          if (it.kind === 'deck' && it.trouble) {
            spend(CARD_SECONDS * it.words.length);
          } else if (it.kind === 'card') {
            spend(11);
            review(it.cardId, random() < 0.88);
          } else if (it.kind === 'deck') {
            for (const w of it.words) {
              if (mustLeave(e, 'task')) break;
              spend(CARD_SECONDS);
              if (!w.startsWith('w:u00:')) row.words++;
              review(`${w}:r`, random() < 0.9);
            }
          } else if (it.kind === 'match') {
            spend(30);
          } else if (it.kind === 'recall') {
            spend(10);
            review(`${it.word}:p`, random() < 0.75);
          } else if (it.kind === 'role') {
            spend(200);
            const u = UNITS.find((x) => x.id === it.unitId)!;
            attempt(`${u.id}/${u.dialogue.id}-role`, [], true);
          } else if (it.kind === 'play') {
            spend(200);
            attempt(`${it.unitId}/${UNITS.find((x) => x.id === it.unitId)!.roleplay.id}`, [], true);
          } else if (it.kind === 'talk') {
            spend(200);
            attempt(`talk/${it.talkId}`, [], true);
          } else if (it.kind === 'sound') {
            spend(90);
            attempt(`sounds/${it.soundId}`, [], true);
          } else if (it.kind === 'gym') {
            spend(110);
            attempt(`gym/${it.ladderId}`, [], true);
          } else {
            spend(40);
            attempt(`${it.unitId}/${it.exercise.id}`, it.exercise.tags, random() < accuracy);
          }
        }
      }
      if (e.ms > from) row.kinds.push(kind);
      e = { ...e, block: nextBlock(e) };
    }
    spend(90);
    row.minutes = e.ms / MIN;
    log.push(row);
  }
  if (process.env.SIM_DEBUG) for (const r of log) console.log(r.day, r.minutes.toFixed(1), r.kinds.join(' '), 'due', r.due, 'words', r.words, 'lessons', r.lessons, 'mix', r.idle);
  return { log, st };
}

describe('simulated evenings', () => {
  it('sixty minutes are fifty-five to sixty-five, from the first night on', () => {
    const { log, st } = simulate(45, 60);
    for (const r of log) {
      expect(r.minutes, `night ${r.day + 1}`).toBeGreaterThanOrEqual(55);
      expect(r.minutes, `night ${r.day + 1}`).toBeLessThanOrEqual(65);
    }
    // Every evening has a lesson and something to say aloud, and the words keep coming.
    expect(log.every((r) => r.kinds.includes('lesson') || r.kinds.includes('more'))).toBe(true);
    expect(log.slice(1).filter((r) => r.kinds.includes('speak')).length).toBeGreaterThan(40);
    expect(Object.keys(st.lessons).length).toBeGreaterThan(50);
    expect(Math.max(...log.map((r) => r.words))).toBeLessThanOrEqual(10);
  }, 120_000);

  it('a quick evening is ten minutes of words, without a lesson', () => {
    const { log } = simulate(12, 10);
    for (const r of log) {
      expect(r.kinds.filter((k) => !['warm', 'words', 'fix'].includes(k)), `night ${r.day + 1}`).toEqual([]);
      expect(r.minutes, `night ${r.day + 1}`).toBeLessThanOrEqual(13);
    }
    expect(log.at(-1)!.minutes).toBeGreaterThanOrEqual(7);
  });

  it.each([20, 30, 45])('%i minutes are kept within five', (m) => {
    for (const r of simulate(12, m).log) expect(Math.abs(r.minutes - m), `night ${r.day + 1}`).toBeLessThanOrEqual(5);
  }, 60_000);

  it('after two weeks away the words are caught up before new ones come', () => {
    const { log } = simulate(75, 45, (d) => d >= 40 && d < 54);
    const back = log.filter((r) => r.day >= 54);
    expect(back[0]!.due).toBeGreaterThan(30);
    expect(back.findIndex((r) => r.words > 0)).toBeGreaterThan(0);
    expect(back.findIndex((r) => r.words > 0)).toBeLessThan(12);
    for (const r of back) expect(r.minutes).toBeLessThanOrEqual(49);
  }, 120_000);
});

describe('what an evening chooses', () => {
  const at = (st: ProfileState) => tonightOf(UNITS, st, T0, T0 - 18 * 3_600_000, weakTagScores(st, T0));

  it('new words and phrases come as three short decks of flashcards, and the words are then put with their meaning', () => {
    const all = itemsFor('words', at(foldProfile('p', [])), { misses: [] });
    expect(all.map((i) => i.kind)).toEqual(['deck', 'match', 'deck', 'deck', 'match']);
    const decks = all.filter((i): i is Extract<Item, { kind: 'deck' }> => i.kind === 'deck');
    expect(decks.map((d) => [d.kind, d.words.length])).toEqual([['deck', 5], ['deck', 3], ['deck', 5]]);
    expect(lexemeForCard(UNITS, `${decks[0]!.words[0]}:r`)?.lexeme).toBe(UNITS[0]!.lexicon[0]);
    expect(lexemeForCard(UNITS, `${decks[1]!.words[0]}:r`)?.lexeme).toBe(PHRASES[0]);
  });

  it('a word met on an earlier evening is asked from English to Dutch, one met tonight is not yet', () => {
    const st = foldProfile('p', []);
    const id = `w:u01:${UNITS[0]!.lexicon[0]!.id}`;
    st.reviewsByCard[`${id}:r`] = [{ rating: 3, wall: T0 - DAY, durationMs: 1, eventId: 'a' }];
    const recalled = () => itemsFor('words', at(st), { misses: [] }).filter((i) => i.kind === 'recall');
    expect(recalled()).toEqual([{ kind: 'recall', word: id }]);
    st.reviewsByCard[`${id}:r`]![0]!.wall = T0;
    expect(recalled()).toEqual([]);
  });

  it('there is one conversation an evening: in your own words or a part you know, in turn', () => {
    const st = foldProfile('p', []);
    const items = (minutes: number) => itemsFor('speak', at(st), { misses: [], minutes });
    // A long evening warms up with a sound first.
    expect(items(60)[0]).toEqual({ kind: 'sound', soundId: 'a-aa' });
    const first = () => items(30)[0]!;
    expect(first()).toEqual({ kind: 'talk', talkId: TALKS[0]!.id });
    st.exerciseLastWall[`talk/${TALKS[0]!.id}`] = T0 - 2 * DAY;
    expect(first()).toEqual({ kind: 'talk', talkId: TALKS[1]!.id });
    // The conversation of the first unit was heard, so that can be acted out.
    st.exerciseLastWall[`u01/${UNITS[0]!.dialogue.id}`] = T0 - 2 * DAY;
    expect(first()).toEqual({ kind: 'role', unitId: 'u01' });
    st.exerciseLastWall[`u01/${UNITS[0]!.dialogue.id}-role`] = T0 - DAY;
    expect(first().kind).toBe('talk');
    st.exerciseLastWall[`talk/${TALKS[1]!.id}`] = T0;
    expect(first().kind).toBe('exercise');
  });

  it('the same conversation rests for two weeks; a roleplay of a lesson comes back after that', () => {
    const st = foldProfile('p', []);
    const first = () => itemsFor('speak', at(st), { misses: [], minutes: 30 })[0]!;
    const a1 = TALKS.filter((t) => t.level === 'A1.2');
    for (const t of a1) st.exerciseLastWall[`talk/${t.id}`] = T0 - 3 * DAY;
    // Every easy one was had this week: a new one of the next level, not the same again.
    expect(TALKS.find((t) => t.id === (first() as { talkId: string }).talkId)!.level).toBe('A2.1');
    st.exerciseLastWall[`u01/${UNITS[0]!.roleplay.id}`] = T0 - 10 * DAY;
    expect(first().kind).toBe('talk');
    st.exerciseLastWall[`u01/${UNITS[0]!.roleplay.id}`] = T0 - 15 * DAY;
    expect(first()).toEqual({ kind: 'play', unitId: 'u01' });
  });

  it('a word forgotten six times gets help in the evening, a few at a time, until it is known again', () => {
    const st = foldProfile('p', []);
    const words = UNITS[0]!.lexicon.filter((l) => l.pos === 'noun').slice(0, 5).map((l) => `w:u01:${l.id}`);
    for (const id of words) st.reviewsByCard[`${id}:r`] = [{ rating: 3, wall: T0 - 23 * DAY, durationMs: 1, eventId: `${id}-` }, ...[20, 17, 14, 11, 8, 5].flatMap((ago) => [3, 1].map((rating, i) => ({ rating: rating as 1 | 3, wall: T0 - (ago + 1 - i) * DAY, durationMs: 1, eventId: `${id}${ago}${i}` })))];
    const t = at(st);
    expect(t.slipping).toHaveLength(5);
    expect(t.due.filter((c) => c.endsWith(':r'))).toEqual([]);
    const items = itemsFor('words', t, { misses: [], minutes: 60 });
    expect(items[0]).toEqual({ kind: 'deck', words: t.slipping.slice(0, 3), trouble: true });
    expect(items.slice(1, 4).map((i) => i.kind)).toContain('exercise');
    // Some minutes and the new words later they are asked, without anything to choose from.
    const asked = items.flatMap((i, k) => (i.kind === 'card' && i.trouble ? [k] : []));
    expect(asked).toHaveLength(3);
    expect(asked[0]!).toBeGreaterThan(items.findIndex((i) => i.kind === 'deck' && !i.trouble));
    expect(itemsFor('words', t, { misses: [], minutes: 10 })[0]).toMatchObject({ words: [t.slipping[0]] });
    // Asked tonight: it has had its turn.
    st.reviewsByCard[`${t.slipping[0]}:r`]!.push({ rating: 1, wall: T0 - 60_000, durationMs: 1, eventId: 'z' });
    expect(at(st).slipping).not.toContain(t.slipping[0]);
  });

  it('there is room for new words while the waiting ones fit in the warm up', () => {
    const st = foldProfile('p', []);
    const t = at(st);
    expect(roomForNew({ st, waiting: 35 }, 60)).toBe(1);
    expect(roomForNew({ st, waiting: 55 }, 60)).toBe(0.5);
    expect(roomForNew({ st, waiting: 90 }, 60)).toBe(0);
    expect(roomForNew({ st, waiting: 55 }, 20)).toBe(0);
    expect(freshFor({ ...t, waiting: 55 }, 60)).toEqual({ fresh: t.fresh.slice(0, 5), phrases: [] });
    // Left after those five and opened again: that was all for tonight.
    expect(freshFor({ ...t, waiting: 55, fresh: t.fresh.slice(5) }, 60).fresh).toEqual([]);
  });

  it('months of evenings keep bringing new words and hardly repeat what there is to say', () => {
    const { st, log } = simulate(60, 60);
    for (let n = 0; n < 60; n += 10) expect(log.slice(n, n + 10).reduce((k, r) => k + r.words, 0), `from night ${n + 1}`).toBeGreaterThanOrEqual(35);
    expect(Object.keys(st.exerciseLastWall).filter((id) => id.includes('/zin-')).length).toBeGreaterThan(300);
  }, 120_000);

  it('de/het, spelling and dictation get no practice of their own', () => {
    const st = foldProfile('p', []);
    for (const tag of ['article', 'spelling']) st.tagHistory[tag] = Array(9).fill({ wall: T0 - 20 * DAY, ok: false });
    expect(at(st).weak).toEqual([]);
    expect(itemsFor('warm', at(st), { misses: [] })).toEqual([]);
    expect(itemsFor('speak', at(st), { misses: [] }).some((i) => i.kind === 'exercise' && i.exercise.kind === 'dictation')).toBe(false);
  });

  it('a mistake comes back as another question on the same point, and weak points are never empty after practising them', () => {
    const st = foldProfile('p', []);
    const missed = UNITS[0]!.exercises.find((x) => x.tags.length > 0)!;
    const tag = missed.tags[0]!;
    // The sentence ladder comes first, then the mistakes.
    const [ladder, fix] = itemsFor('fix', at(st), { misses: [`u01/${missed.id}`] });
    expect(ladder).toMatchObject({ kind: 'gym' });
    // A short evening has little time for this: the mistakes go first.
    expect(itemsFor('fix', at(st), { misses: [`u01/${missed.id}`], minutes: 30 })[0]).toMatchObject({ kind: 'exercise', fixes: `u01/${missed.id}` });
    expect(fix).toMatchObject({ kind: 'exercise', fixes: `u01/${missed.id}` });
    // Everything on the point was seen yesterday: the ones seen longest ago come back.
    for (const x of UNITS[0]!.exercises) st.exerciseLastWall[`u01/${x.id}`] = T0 - DAY;
    st.tagHistory[tag] = Array(5).fill({ wall: T0 - DAY, ok: false });
    expect(itemsFor('fix', at(st), { misses: [] }).length).toBeGreaterThan(0);
  });

  it('a long task is not begun in the last minutes, a short one is', () => {
    const e = newEvening('2027-01-01', 60, 0, T0);
    const late = { ...e, ms: practiceEnds(e) - 2 * 60_000 };
    const ladder = { kind: 'gym', ladderId: 'x' } as const;
    expect(fits(ladder, e)).toBe(true);
    expect(fits(ladder, late)).toBe(false);
    expect(fits({ kind: 'match', words: [] } as never, late)).toBe(true);
  });

  it('after the seven lessons comes the unit test, and after the last house the older lessons', () => {
    const st = foldProfile('p', []);
    const done = (k: string, wall: number) => (st.lessons[k] = { unitId: k.split('/')[0]!, bestScore: 1, completions: 1, lastWall: wall, lit: true });
    for (const l of UNITS[0]!.lessons) done(`u01/${l.id}`, T0);
    expect(nextWork(UNITS, st)).toMatchObject({ unit: { id: 'u01' }, lessonId: 'test' });
    done('u01/test', T0);
    expect(nextWork(UNITS, st)).toMatchObject({ unit: { id: 'u02' }, lessonId: UNITS[1]!.lessons[0]!.id });
    for (const u of UNITS) for (const l of [...u.lessons.map((x) => x.id), 'test']) done(`${u.id}/${l}`, T0 + u.number);
    expect(nextWork(UNITS, st)).toMatchObject({ again: true, unit: { id: 'u23' } });
  });
});

it('fills up with the nearest of the houses that were skipped, not with the first', () => {
  const st = foldProfile('p', []);
  st.placement = { startUnitId: 'u18', testedOutUnitIds: [] } as never;
  const picked = pickExercises(UNITS, st, 0, isSpeaking, 12);
  expect(picked[0]!.unitId).toBe('u18');
  expect(picked.every((p) => p.unitId >= 'u15')).toBe(true);
});
