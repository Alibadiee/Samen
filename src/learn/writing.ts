/**
 * A text checked by the rules, from 0 to 1: long enough, what had to be in it by the learner's own word, and how few slips are
 * left. With nothing ticked only the other two count, so skipping the list costs nothing.
 */
export function writingScore(t: { words: number; minWords: number; slips: number; has: number; points: number }): number {
  const long = Math.min(1, t.words / t.minWords);
  // One slip in every ten words is a lot.
  const clean = Math.max(0, 1 - t.slips / Math.max(1, t.words / 10));
  const all = t.has ? Math.min(1, t.has / t.points) : undefined;
  return all === undefined ? 0.6 * long + 0.4 * clean : 0.4 * long + 0.3 * clean + 0.3 * all;
}
