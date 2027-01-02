import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../../src/content/book';
import { UNITS } from '../../src/content/load';
import { STORIES } from '../../src/content/stories';
import { TALKS } from '../../src/content/talks';
import { proofread, soundsLike, withEdits } from '../../src/learn/proofread';
import { writingScore } from '../../src/learn/writing';

const fix = (s: string, register?: 'formal') => withEdits(s, proofread(UNITS, s, register));

describe('looking over a text of your own', () => {
  it.each([
    ['Morgen ik ga naar de markt.', 'Morgen ga ik naar de markt.'],
    ['In juni mijn ouders komen naar Utrecht.', 'In juni komen mijn ouders naar Utrecht.'],
    ['Als ik tijd heb, ik ga naar het park.', 'Als ik tijd heb, ga ik naar het park.'],
    ['Ik blijf thuis omdat ik ben ziek.', 'Ik blijf thuis omdat ik ziek ben.'],
    ['Ik blijf thuis, want ik ziek ben.', 'Ik blijf thuis, want ik ben ziek.'],
    ['Hij werken in Utrecht.', 'Hij werkt in Utrecht.'],
    ['Wij was drie dagen in Londen.', 'Wij waren drie dagen in Londen.'],
    ['Ik ben honger.', 'Ik heb honger.'],
    ['Ik heb gisteren naar Rotterdam gegaan.', 'Ik ben gisteren naar Rotterdam gegaan.'],
    ['De glas is niet schoon.', 'Het glas is niet schoon.'],
    ['Ik probeer in te loggen, maar ik probeer te inloggen.', 'Ik probeer in te loggen, maar ik probeer in te loggen.'],
    ['ik leer elke dag nederlands.', 'Ik leer elke dag Nederlands.'],
    ['Beste Jan,\n\nmorgen heb ik geen tijd.', 'Beste Jan,\n\nMorgen heb ik geen tijd.'],
    ['Ik kom op Maandag.', 'Ik kom op maandag.'],
  ])('puts right: %s', (wrong, right) => expect(fix(wrong)).toBe(right));

  it('wants u in a formal letter', () => {
    expect(fix('Kunt u mij jouw adres sturen?', 'formal')).toBe('Kunt u mij uw adres sturen?');
    expect(fix('Wat is jouw adres?')).toBe('Wat is jouw adres?');
  });

  it('only asks about a word that may be misspelled, and changes nothing', () => {
    expect(proofread(UNITS, 'Ik koop drie tomaaten.')).toMatchObject([{ original: 'tomaaten', corrected: 'tomaten', maybe: true }]);
    expect(fix('Ik koop drie tomaaten.')).toBe('Ik koop drie tomaaten.');
    expect(soundsLike('honger', 'hoger')).toBe(false);
  });

  // A wrong correction does more harm than a missed mistake.
  it('leaves every right Dutch sentence of the course alone', () => {
    const right = new Set<string>();
    const walk = (o: unknown, key = ''): void => {
      if (typeof o === 'string') {
        if (['nl', 'answers', 'modelAnswer', 'bodyNl', 'partner', 'expected', 'audioText', 'promptNl', 'say'].includes(key) && /^\P{Ll}.*\s/su.test(o) && !o.includes('___')) right.add(o);
      } else if (Array.isArray(o)) o.forEach((x) => walk(x, key));
      else if (o && typeof o === 'object') Object.entries(o).forEach(([k, v]) => walk(v, k));
    };
    [UNITS, CHAPTERS, STORIES, TALKS].forEach((x) => walk(x));
    expect(right.size).toBeGreaterThan(7000);
    expect([...right].flatMap((s) => proofread(UNITS, s).filter((e) => !e.maybe).map((e) => `${e.original} -> ${e.corrected}: ${s}`))).toEqual([]);
  }, 30_000);
});

it('a text is worth what is in it, and how clean it is', () => {
  const t = { words: 40, minWords: 40, slips: 0, has: 3, points: 3 };
  expect(writingScore(t)).toBeCloseTo(1);
  expect(writingScore({ ...t, has: 0 })).toBeCloseTo(1);
  expect(writingScore({ ...t, slips: 4 })).toBeCloseTo(0.7);
  expect(writingScore({ ...t, words: 20, has: 1 })).toBeCloseTo(0.6);
});
