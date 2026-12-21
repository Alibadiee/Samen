import * as fc from 'fast-check';
import { canonicalJson, type SamenEvent } from '../../src/core/events';
import { foldProfile } from '../../src/core/fold';
import { findSequenceGaps, mergeEvents } from '../../src/core/merge';
import { makeDevice, newProfileId } from '../helpers';

/** Build a realistic two-device history for one profile. */
function history(nA: number, nB: number) {
  const p = newProfileId();
  const a = makeDevice();
  const b = makeDevice({ skewMs: -3 * 60_000 }); // B's clock is 3 minutes slow
  const created = a.factory.create(p, 'profileCreated', { displayName: 'Ali', avatar: 'tulip', showPersianNotes: true, dailyGoalMinutes: 45 });
  const evA: SamenEvent[] = [created];
  const evB: SamenEvent[] = [];
  for (let i = 0; i < nA; i++) {
    a.advance(60_000);
    evA.push(a.factory.create(p, 'review', { cardId: `w${i % 7}:nl-en`, rating: ((i % 4) + 1) as 1 | 2 | 3 | 4, durationMs: 4000 }));
    evA.push(a.factory.create(p, 'xpAwarded', { amount: 5, reason: 'review' }));
  }
  for (let i = 0; i < nB; i++) {
    b.advance(45_000);
    evB.push(b.factory.create(p, 'review', { cardId: `w${i % 5}:nl-en`, rating: 3, durationMs: 3000 }));
    evB.push(b.factory.create(p, 'xpAwarded', { amount: 7, reason: 'review' }));
  }
  return { p, evA, evB };
}

const ids = (es: SamenEvent[]) => es.map((e) => e.id);

describe('mergeEvents', () => {
  it('is a union with duplicates counted', () => {
    const { evA, evB } = history(5, 4);
    const r = mergeEvents(evA, [...evB, ...evA.slice(0, 3)]);
    expect(r.events).toHaveLength(evA.length + evB.length);
    expect(r.added).toHaveLength(evB.length);
    expect(r.duplicates).toBe(3);
    expect(r.collisions).toHaveLength(0);
  });

  it('property: merge order, batching and duplication never change the result or the folded state', () => {
    const { p, evA, evB } = history(12, 9);
    const all = [...evA, ...evB];
    const reference = mergeEvents([], all).events;
    const refState = foldProfile(p, reference);
    fc.assert(
      fc.property(fc.shuffledSubarray(all, { minLength: all.length, maxLength: all.length }), fc.array(fc.integer({ min: 0, max: all.length - 1 }), { maxLength: 10 }), fc.integer({ min: 1, max: 6 }), (shuffled, dupIdx, batches) => {
        const withDups = [...shuffled, ...dupIdx.map((i) => all[i]!)];
        let acc: SamenEvent[] = [];
        const size = Math.ceil(withDups.length / batches);
        for (let i = 0; i < withDups.length; i += size) acc = mergeEvents(acc, withDups.slice(i, i + size)).events;
        expect(ids(acc)).toEqual(ids(reference));
        const st = foldProfile(p, acc);
        expect(st.xpTotal).toBe(refState.xpTotal);
        expect(st.reviewsByCard).toEqual(refState.reviewsByCard);
      }),
      { numRuns: 200 },
    );
  });

  it('resolves id collisions deterministically on both sides and reports them', () => {
    const { evA } = history(2, 0);
    const original = evA[1]!;
    const tampered = { ...original, payload: { ...original.payload, durationMs: 9999 } } as SamenEvent;
    const left = mergeEvents([original], [tampered]);
    const right = mergeEvents([tampered], [original]);
    expect(left.collisions).toHaveLength(1);
    expect(canonicalJson(left.events[0])).toBe(canonicalJson(right.events[0]));
  });
});

describe('findSequenceGaps', () => {
  it('finds a missing middle event per device', () => {
    const { evA, evB } = history(4, 3);
    const withoutOne = [...evA.filter((e) => e.seq !== 3), ...evB];
    const gaps = findSequenceGaps(withoutOne);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]!.missing).toEqual([3]);
  });

  it('reports nothing for complete logs', () => {
    const { evA, evB } = history(4, 3);
    expect(findSequenceGaps([...evA, ...evB])).toEqual([]);
  });
});
