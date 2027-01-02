import { describe, expect, it } from 'vitest';
import { UNITS } from '../../src/content/load';
import { PHRASE_UNIT, PHRASES } from '../../src/content/phrases';
import { foldProfile } from '../../src/core/fold';
import { grownTonight } from '../../src/learn/evening';
import { alike, choiceFor, gapSentences, mixUps } from '../../src/learn/forms';

const words = UNITS.flatMap((u) => u.lexicon.map((l) => ({ u, l })));
const word = (id: string) => words.find(({ l }) => l.id === id)!;
const DAY = 86_400_000;

describe('the forms of a review', () => {
  it('a word comes back in another form each time, and every third time from memory', () => {
    const { u, l } = word('l-appel');
    const forms = [1, 2, 3, 4].map((n) => choiceFor(UNITS, `w:${u.id}:${l.id}:r`, l, n, true)?.form);
    expect(forms).toEqual(['meaning', 'listen', undefined, 'meaning']);
    expect(choiceFor(UNITS, `w:${u.id}:${l.id}:r`, l, 2, false)?.form).toBe('meaning');
    const fiets = word('l-fiets');
    expect([0, 1].map((n) => choiceFor(UNITS, `w:${fiets.u.id}:l-fiets:p`, fiets.l, n, true)?.form)).toEqual(['gap', undefined]);
  });

  it('every question has four different answers of which one is right, and stays the same after a reload', () => {
    for (const { u, l } of words)
      for (const [d, n] of [['r', 1], ['p', 0], ['p', 2]] as const) {
        const id = `w:${u.id}:${l.id}:${d}`;
        const c = choiceFor(UNITS, id, l, n, true);
        if (!c) continue;
        expect(c.options, id).toHaveLength(4);
        expect(c.options[c.right], id).toBe(l);
        c.options.forEach((a, i) => c.options.slice(i + 1).forEach((b) => expect(alike(a, b), `${id}: ${a.en} / ${b.en}`).toBe(false)));
        if (c.sentence) expect(c.sentence.before + l.lemma + c.sentence.after).toBe(c.sentence.nl);
        expect(choiceFor(UNITS, id, l, n, true)).toEqual(c);
      }
  });

  it('phrases are chosen among phrases', () => {
    const c = choiceFor(UNITS, `w:${PHRASE_UNIT}:${PHRASES[0]!.id}:r`, PHRASES[0]!, 1, true)!;
    expect(c.options.every((o) => PHRASES.includes(o))).toBe(true);
  });

  it('most nouns and verbs have a sentence with a gap', () => {
    const of = words.filter(({ l }) => l.pos === 'noun' || l.pos === 'verb');
    expect(of.filter(({ l }) => gapSentences(l).length).length / of.length).toBeGreaterThan(0.8);
  });

  it('knows words that could both be right', () => {
    expect(alike(word('l-lekker').l, word('l-heerlijk').l)).toBe(true);
    expect(alike(word('l-appel').l, word('l-banaan').l)).toBe(false);
  });
});

describe('words that got stronger', () => {
  it('names a word once it moves to a better level tonight', () => {
    const now = Date.UTC(2027, 0, 20, 19);
    const dayStart = now - 19 * 3_600_000;
    const st = foldProfile('p', []);
    const log = (daysAgo: number) => ({ rating: 3 as const, wall: now - daysAgo * DAY, durationMs: 4000, eventId: `e${daysAgo}` });
    st.reviewsByCard['w:u01:l-naam:r'] = [log(8), log(0)];
    st.reviewsByCard['w:u01:l-baan:r'] = [log(0)];
    expect(grownTonight({ st, now, dayStart })).toEqual([{ id: 'w:u01:l-naam', to: 'known' }]);
  });
});

it('words that are easily taken for each other', () => {
  const all = UNITS.flatMap((u) => u.lexicon);
  const of = (lemma: string) => mixUps(all, all.find((l) => l.lemma === lemma)!).map((l) => l.lemma);
  expect(of('kopen')).toContain('koken');
  expect(of('naam')).not.toContain('naam');
  for (const l of all) expect(mixUps(all, l).length).toBeLessThanOrEqual(2);
});
