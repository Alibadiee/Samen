import type { Route } from './context';

/**
 * Screens in the browser's own history, so Back goes to the previous screen instead of out of Samen,
 * and a reload stays where you were. The address itself does not change.
 */
const NAMES = new Set<Route['name']>(['home', 'session', 'units', 'lesson', 'placement', 'report', 'coop', 'words', 'trouble', 'settings']);
/** Screens you work through: leaving one takes its place, so Back does not return into something you stopped or finished. */
const RUNNERS = new Set<Route['name']>(['session', 'lesson', 'placement']);

interface Entry {
  samen: Route;
  /** Whose screen it is: another learner on this device starts at the first screen. */
  who: string;
}

export function readRoute(state: unknown, who: string): Route | null {
  const e = state as Partial<Entry> | null;
  const r = e?.samen;
  if (!r || e.who !== who || !NAMES.has(r.name)) return null;
  if (r.name === 'lesson' && (typeof r.unitId !== 'string' || typeof r.lessonId !== 'string')) return null;
  if (r.name === 'session' && typeof r.minutes !== 'number') return null;
  // A game that was joined is opened again from the list of games.
  return r.name === 'coop' ? { name: 'coop' } : r;
}

export function writeRoute(from: Route, to: Route, who: string) {
  const entry: Entry = { samen: to, who };
  const same = JSON.stringify(from) === JSON.stringify(to);
  try {
    if (same || RUNNERS.has(from.name)) history.replaceState(entry, '');
    else history.pushState(entry, '');
  } catch {
    // History refused (some embedded browsers): the app works, only Back does not.
  }
}
