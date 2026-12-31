import type { Place } from '../../content/stories';

/** A fitting place for the conversation of each unit in the course, by number. */
const UNIT_PLACES: Place[] = [
  'street', 'cheese', 'office', 'street', 'cafe', 'home', 'office', 'office', // 1 to 8
  'office', 'bikes', 'office', 'office', 'office', 'street', 'home', 'office', // 9 to 16
  'home', 'office', 'home', 'office', 'home', 'street', 'office', 'office', // 17 to 24
  'office', 'office', 'home', 'home', 'home', 'home', 'street', 'office', // 25 to 32
];
export const placeOfUnit = (n: number): Place => UNIT_PLACES[n - 1] ?? 'office';

/** Units whose conversation is a phone call. */
export const byPhone = (n: number) => [7, 15, 19, 27, 29].includes(n);
