/** Split Dutch text into lowercase word tokens (keeps apostrophe forms like 's and z'n). */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-zà-ÿ]+(?:['’-][a-zà-ÿ]+)*|'[a-z]+/g) ?? []).map((t) => t.replace(/’/g, "'"));
}

/** Normalise a typed answer for comparison: case, spacing, curly quotes and final punctuation don't matter. */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    // Commas, quotes and end punctuation don't decide correctness: learners often leave them out.
    .replace(/[,;:"]/g, ' ')
    .replace(/[.!?]+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Same as normalizeAnswer but also drops accents, to recognise "een" typed for "één" as nearly right. */
export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export type MatchResult = 'correct' | 'accentOnly' | 'wrong';

export function matchAnswer(given: string, accepted: string[]): MatchResult {
  const g = normalizeAnswer(given);
  if (accepted.some((a) => normalizeAnswer(a) === g)) return 'correct';
  if (accepted.some((a) => stripAccents(normalizeAnswer(a)) === stripAccents(g))) return 'accentOnly';
  return 'wrong';
}
