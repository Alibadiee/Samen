import { UNITS } from '../../src/content/load';
import { diffWords } from '../../src/learn/diff';
import { buildGlossary, inflectedAdjective, lookUp, splitWords, verbStem } from '../../src/learn/glossary';

describe('glossary', () => {
  const g = buildGlossary(UNITS);

  it.each([
    ['wonen', 'woon'],
    ['werken', 'werk'],
    ['eten', 'eet'],
    ['verhuizen', 'verhuis'],
    ['spellen', 'spel'],
  ])('finds the stem of %s', (inf, stem) => expect(verbStem(inf)).toBe(stem));

  it.each([
    ['groot', 'grote'],
    ['leuk', 'leuke'],
  ])('inflects %s', (a, b) => expect(inflectedAdjective(a)).toBe(b));

  it('explains base words and their forms, whatever the capitals', () => {
    for (const w of ['buurvrouw', 'Buurvrouw', 'woont', 'werk', 'ik', 'niet']) expect(lookUp(g, w)?.en, w).toBeTruthy();
    expect(lookUp(g, 'xyzzy')).toBeUndefined();
  });

  it('covers most words of every conversation', () => {
    for (const u of UNITS) {
      const words = u.dialogue.lines.flatMap((l) => splitWords(l.nl).filter((p) => p.isWord));
      const known = words.filter((p) => lookUp(g, p.text)).length;
      expect(known / words.length, u.id).toBeGreaterThan(0.85);
    }
  });

  it('splitting a sentence loses nothing', () => {
    const s = 'Hoi! Ik ben Ali’s buurman, en jij?';
    expect(splitWords(s).map((p) => p.text).join('')).toBe(s);
  });
});

describe('diffWords', () => {
  const changed = (ws: { text: string; changed: boolean }[]) => ws.filter((w) => w.changed).map((w) => w.text);
  it('marks only what differs', () => {
    const d = diffWords('Ik woont in Delft', 'Ik woon in Delft.');
    expect(changed(d.given)).toEqual(['woont']);
    expect(changed(d.model)).toEqual(['woon']);
  });
  it('marks nothing when only capitals and full stops differ', () => {
    const d = diffWords('ik woon hier', 'Ik woon hier.');
    expect([...changed(d.given), ...changed(d.model)]).toEqual([]);
  });
});
