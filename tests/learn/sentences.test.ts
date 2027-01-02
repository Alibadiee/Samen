import { UNITS } from '../../src/content/load';
import { Exercise } from '../../src/content/schema';
import { answerLine } from '../../src/content/spoken';
import { foldProfile } from '../../src/core/fold';
import { checkAnswer } from '../../src/learn/checker';
import { tonightOf } from '../../src/learn/evening';
import { ownSentences } from '../../src/learn/sentences';

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 4, 18);
const learner = (units: number, met = T0 - 2 * DAY) => {
  const st = foldProfile('p', []);
  for (const u of UNITS.slice(0, units)) for (const l of u.lexicon) st.reviewsByCard[`w:${u.id}:${l.id}:r`] = [{ rating: 3, wall: met, durationMs: 1, eventId: l.id }];
  return st;
};
const at = (st: ReturnType<typeof learner>, now = T0) => tonightOf(UNITS, st, now, now - 18 * 3_600_000, {});

describe('sentences of your own words', () => {
  it('every one is a good exercise, answered by the sentence as it was recorded', () => {
    const t = at(learner(32));
    const all = [...ownSentences(t, 'say', 9999), ...ownSentences(t, 'make', 9999)];
    expect(all.length).toBeGreaterThan(1500);
    const spoken = new Set(UNITS.flatMap((u) => u.lexicon.flatMap((l) => [l.example, ...(l.more ?? [])].map((x) => x.nl))));
    for (const { unitId, exercise: e } of all) {
      const where = `${unitId}/${e.id}`;
      // Everything but the tags: nobody marked what these sentences practise.
      expect(Exercise.safeParse({ ...e, tags: ['v2'], ...(e.kind === 'shadowing' && { focus: 'x' }) }).success, where).toBe(true);
      if (e.kind === 'shadowing') expect(spoken, where).toContain(e.text);
      else {
        const line = answerLine(e)!.text;
        expect(spoken, where).toContain(line);
        if (e.kind === 'wordOrder') expect(checkAnswer(e.tiles.join(' '), e.answers).verdict, where).toBe('correct');
      }
    }
  });

  it('only use words met before tonight, one sentence for each word, and not the same one again for three weeks', () => {
    expect(ownSentences(at(learner(1, T0)), 'say', 50)).toEqual([]);
    expect(ownSentences(at(learner(0)), 'make', 50)).toEqual([]);
    const st = learner(1);
    const first = ownSentences(at(st), 'say', 500);
    expect(new Set(first.map((p) => p.exercise.id)).size).toBe(first.length);
    const [one] = first;
    st.exerciseLastWall[`u01/${one!.exercise.id}`] = T0 - DAY;
    const word = one!.exercise.id.replace(/-\d$/, '');
    const later = ownSentences(at(st), 'say', 500).filter((p) => p.exercise.id.replace(/-\d$/, '') === word);
    expect(later).toHaveLength(1);
    expect(later[0]!.exercise.id).not.toBe(one!.exercise.id);
    // Used tonight: then the word itself has a rest too.
    st.exerciseLastWall[`u01/${one!.exercise.id}`] = T0;
    expect(ownSentences(at(st), 'make', 500).some((p) => p.exercise.id.startsWith(`${word}-`))).toBe(false);
  });
});
