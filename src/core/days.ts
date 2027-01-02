/** Local calendar day "YYYY-MM-DD" for a wall time and a UTC offset in minutes. */
export function localDay(wallMs: number, tzMinutes: number): string {
  return new Date(wallMs + tzMinutes * 60_000).toISOString().slice(0, 10);
}

const days = new Map<number, string>();
/** The same, for a long list of events: each day is written out once. */
export function dayOf(wallMs: number, tzMinutes: number): string {
  const n = Math.floor((wallMs + tzMinutes * 60_000) / 86_400_000);
  let day = days.get(n);
  if (!day) days.set(n, (day = localDay(wallMs, tzMinutes)));
  return day;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** ISO week key, e.g. "2026-W52". Weeks start on Monday. */
export function isoWeek(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow + 3); // Thursday of this week decides the year
  const year = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const week = 1 + Math.round(((d.getTime() - jan4.getTime()) / 86_400_000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export interface StreakResult {
  current: number;
  longest: number;
  /** Days bridged by a freeze inside the current streak. */
  frozenDays: string[];
  practisedToday: boolean;
}

/**
 * Streak over practised days. One missed day per ISO week is forgiven ("freeze"), and frozen days don't
 * add to the count. Today not practised yet doesn't break the streak.
 */
export function computeStreak(practised: Set<string>, today: string, freezesPerWeek = 1): StreakResult {
  const run = (anchor: string) => {
    let count = 0;
    const frozen: string[] = [];
    const freezesUsed = new Map<string, number>();
    let day = anchor;
    let pendingMiss: string | null = null;
    // Walk back until two misses in a row, or a miss with no freeze left that week.
    for (let i = 0; i < 3660; i++) {
      if (practised.has(day)) {
        if (pendingMiss) frozen.push(pendingMiss);
        pendingMiss = null;
        count++;
      } else {
        if (pendingMiss) break;
        const wk = isoWeek(day);
        const used = freezesUsed.get(wk) ?? 0;
        if (count === 0 || used >= freezesPerWeek) break;
        freezesUsed.set(wk, used + 1);
        pendingMiss = day;
      }
      day = addDays(day, -1);
    }
    return { count, frozen };
  };
  const practisedToday = practised.has(today);
  const anchor = practisedToday ? today : addDays(today, -1);
  const cur = run(anchor);

  // Longest streak: try every practised day that starts a run (next day not practised).
  let longest = cur.count;
  for (const d of practised) {
    if (!practised.has(addDays(d, 1))) longest = Math.max(longest, run(d).count);
  }
  return { current: cur.count, longest, frozenDays: cur.frozen, practisedToday };
}
