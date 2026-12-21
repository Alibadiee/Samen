import type { Unit } from './schema';

/** All unit files bundled at build time, sorted by number. Validated by tests, so parsing here is light. */
const files = import.meta.glob<{ default: Unit }>('../../content/units/u*.json', { eager: true });

export const UNITS: Unit[] = Object.values(files)
  .map((m) => m.default)
  .sort((a, b) => a.number - b.number);

export function unitById(id: string): Unit | undefined {
  return UNITS.find((u) => u.id === id);
}
