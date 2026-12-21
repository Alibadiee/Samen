import { addDays, computeStreak, isoWeek, localDay } from '../../src/core/days';

describe('days and streaks', () => {
  it('uses the local day, not UTC', () => {
    // 23:30 UTC on 1 Dec is 00:30 on 2 Dec in Amsterdam winter time (UTC+1).
    expect(localDay(Date.UTC(2026, 11, 1, 23, 30), 60)).toBe('2026-12-02');
    expect(localDay(Date.UTC(2026, 11, 1, 23, 30), 0)).toBe('2026-12-01');
  });

  it('computes ISO weeks across a year boundary', () => {
    expect(isoWeek('2026-12-28')).toBe('2026-W53');
    expect(isoWeek('2027-01-04')).toBe('2027-W01');
    expect(isoWeek('2026-12-21')).toBe('2026-W52');
  });

  const days = (start: string, n: number, skip: number[] = []) =>
    new Set(Array.from({ length: n }, (_, i) => addDays(start, i)).filter((_, i) => !skip.includes(i)));

  it('counts consecutive days and keeps the streak alive before today is practised', () => {
    const s = days('2026-12-10', 5); // 10..14
    expect(computeStreak(s, '2026-12-14').current).toBe(5);
    expect(computeStreak(s, '2026-12-15').current).toBe(5);
    expect(computeStreak(s, '2026-12-15').practisedToday).toBe(false);
    expect(computeStreak(s, '2026-12-16').current).toBe(0);
  });

  it('forgives one missed day per week with a freeze', () => {
    const s = days('2026-12-14', 7, [3]); // Mon 14 .. Sun 20, missed Thu 17
    const r = computeStreak(s, '2026-12-20');
    expect(r.current).toBe(6);
    expect(r.frozenDays).toEqual(['2026-12-17']);
  });

  it('breaks on a second miss in the same week or two misses in a row', () => {
    // Misses on Tue 15 and Fri 18: Fri is frozen, Tue has no freeze left, so the streak is 16..20 minus Fri.
    expect(computeStreak(days('2026-12-14', 7, [1, 4]), '2026-12-20').current).toBe(4);
    expect(computeStreak(days('2026-12-14', 7, [3, 4]), '2026-12-20').current).toBe(2);
  });

  it('tracks the longest streak', () => {
    const s = new Set([...days('2026-11-01', 10), ...days('2026-12-01', 3)]);
    const r = computeStreak(s, '2026-12-03');
    expect(r.current).toBe(3);
    expect(r.longest).toBe(10);
  });
});
