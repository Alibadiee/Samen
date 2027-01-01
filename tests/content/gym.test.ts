import raw from '../../content/gym.json';
import { answersOf, LADDERS, plain, tilesOf } from '../../src/content/gym';
import { matchAnswer } from '../../src/content/text';
import { validateLadders } from '../../src/content/validate';
import { foldProfile } from '../../src/core/fold';
import { ladderFor, ladderKey } from '../../src/learn/gym';

describe('the sentence ladders', () => {
  it('are in order, and the tiles of every step make its answer', () => {
    expect(validateLadders(raw).filter((i) => i.severity === 'error')).toEqual([]);
    for (const l of LADDERS) for (const s of l.steps) expect(matchAnswer(tilesOf(s).join(' '), [plain(s.nl)]), plain(s.nl)).toBe('correct');
  });

  it('ask for the order in the cue, and take it in every good form', () => {
    const step = (id: string, i: number) => LADDERS.find((l) => l.id === id)!.steps[i]!;
    expect(answersOf(step('thuis-werken', 3))).toEqual(['Vandaag werk ik thuis.']);
    expect(answersOf(step('boodschappen', 1))).toEqual(['Zaterdag gaan we naar de markt.', 'Zaterdag gaan wij naar de markt', 'Op zaterdag gaan we naar de markt']);
  });

  it('come one a day, a weak point first, and never above the level', () => {
    const DAY = 86_400_000;
    const now = 100 * DAY;
    const st = foldProfile('p1', []);
    expect(ladderFor(st, 'A1.2')!.id).toBe(LADDERS[0]!.id);
    expect(ladderFor(st, 'A1.2', ['separable'], now)!.id).toBe('opstaan');
    expect(ladderFor(st, 'A1.2', ['passive'], now)!.id).toBe(LADDERS[0]!.id);
    st.exerciseLastWall[ladderKey('opstaan')] = now - DAY;
    expect(ladderFor(st, 'A1.2', ['separable'], now)!.id).toBe(LADDERS[0]!.id);
    st.exerciseLastWall[ladderKey('opstaan')] = now - 8 * DAY;
    expect(ladderFor(st, 'A1.2', ['separable'], now)!.id).toBe('opstaan');
    st.exerciseLastWall[ladderKey('opstaan')] = now + 1;
    expect(ladderFor(st, 'A1.2', [], now)).toBeUndefined();
  });
});
