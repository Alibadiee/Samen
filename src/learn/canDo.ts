import type { Unit } from '../content/schema';
import type { ProfileState } from '../core/fold';
import { houses } from './street';

export interface CanDoReport {
  /** Units that are finished, newest first: every lesson done, or the unit test passed. */
  done: Unit[];
  /** Units the placement test skipped. */
  skipped: Unit[];
  /** The unit that comes now, and how far it is. */
  next: { unit: Unit; done: number; lessons: number } | undefined;
}

/** What someone can do in Dutch by now, from the goals of the units behind them. */
export function canDoReport(units: readonly Unit[], state: ProfileState): CanDoReport {
  const street = houses(units, state).map((h, i) => ({ h, unit: units[i]! }));
  const tested = new Set(state.placement?.testedOutUnitIds ?? []);
  const finished = street.filter(({ h }) => h.done === h.lessons || h.lantern).map(({ unit }) => unit);
  const at = street.find(({ h, unit }) => h.current && !finished.includes(unit)) ?? street.find(({ h, unit }) => !h.skipped && !finished.includes(unit));
  return {
    done: finished.reverse(),
    skipped: units.filter((u) => tested.has(u.id) && !finished.includes(u)),
    next: at && { unit: at.unit, done: at.h.done, lessons: at.h.lessons },
  };
}

/** "Can order a coffee." becomes "Order a coffee", to stand under "You can now". */
export function canDoText(text: string): string {
  const t = text.replace(/^Can /, '').replace(/\.$/, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
