import { readFileSync } from 'node:fs';
import { checkAnswer, goodEnough, levenshtein, retryHint } from '../../src/learn/checker';
import type { GrammarTag } from '../../src/content/taxonomy';
import { evaluate } from '../../scripts/checker-eval';

const heldOut = JSON.parse(readFileSync(new URL('../fixtures/checker-heldout.json', import.meta.url), 'utf8')) as [string, string, GrammarTag[]][];

describe('checker basics', () => {
  it('accepts right answers and accent slips without issues', () => {
    expect(checkAnswer('ik woon in delft', ['Ik woon in Delft.'])).toMatchObject({ verdict: 'correct', issues: [] });
    expect(checkAnswer('Ik wil een kop koffie', ['Ik wil één kop koffie.']).verdict).toBe('accentOnly');
  });

  it('picks the closest accepted answer to show', () => {
    const r = checkAnswer('Morgen ik ga werken', ['Ik ga morgen werken.', 'Morgen ga ik werken.']);
    expect(r.closest).toBe('Morgen ga ik werken.');
    expect(r.tags).toContain('inversion');
    expect(r.issues[0]!.kind).toBe('wordOrder');
  });

  it('names common mistakes', () => {
    const cases: [string, string, GrammarTag][] = [
      ['Ik zie het man.', 'Ik zie de man.', 'article'],
      ['Ik heb niet tijd.', 'Ik heb geen tijd.', 'nietGeen'],
      ['Wij hebben naar Groningen verhuisd.', 'Wij zijn naar Groningen verhuisd.', 'perfectZijn'],
      ['Ik heb een nieuw fiets.', 'Ik heb een nieuwe fiets.', 'adjEnding'],
      ['Ik weet dat hij is ziek.', 'Ik weet dat hij ziek is.', 'verbFinal'],
      ['Ik opbel je morgen.', 'Ik bel je morgen op.', 'separable'],
      ['Ik ga morgen te koken.', 'Ik ga morgen koken.', 'gaanFuture'],
      ['Werkt je hier?', 'Werk je hier?', 'presentTense'],
      ['Hij werkde gisteren.', 'Hij werkte gisteren.', 'imperfect'],
      ['Ik heb drie boeks.', 'Ik heb drie boeken.', 'plural'],
      ['Ik denk aan het vaak.', 'Ik denk er vaak aan.', 'erPreposition'],
      ['Kun jij mij helpen, meneer?', 'Kunt u mij helpen, meneer?', 'politeRegister'],
    ];
    for (const [wrong, right, tag] of cases) expect(checkAnswer(wrong, [right]).tags, wrong).toContain(tag);
  });

  it('explains in plain English', () => {
    const r = checkAnswer('Het kind heeft gevallen.', ['Het kind is gevallen.']);
    expect(r.issues[0]!.message).toMatch(/takes zijn/);
    expect(checkAnswer('De brief is verstuurd geworden.', ['De brief is verstuurd.']).issues[0]!.message).toMatch(/without "geworden"/);
  });

  it('does not invent a word-order issue when one repeated word is replaced', () => {
    const r = checkAnswer('Ik ben 30 jaar en ik ben een huis.', ['Ik ben 30 jaar en ik heb een huis.']);
    expect(r.issues.map((i) => i.kind)).toEqual(['form']);
  });

  it('levenshtein', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
  });
});

describe('small slips', () => {
  const slip = (given: string, right: string, ...rest: [tags?: GrammarTag[], testing?: 'nothing' | 'tags' | 'forms']) => checkAnswer(given, [right], ...rest).slip;

  it('one wrong letter or de/het does not fail an answer', () => {
    for (const [given, right] of [
      ['Ik heb gisteren gewrkt.', 'Ik heb gisteren gewerkt.'],
      ['Ik zie het man.', 'Ik zie de man.'],
    ] as const) {
      expect(slip(given, right), given).toBe(true);
      expect(goodEnough(checkAnswer(given, [right]))).toBe(true);
    }
  });

  it('what the question is about still counts, and so does another word or order', () => {
    expect(slip('Ik zie het man.', 'Ik zie de man.', ['article'])).toBe(false);
    expect(slip('Morgen ik ga werken.', 'Morgen ga ik werken.')).toBe(false);
    expect(slip('Ik heb niet tijd.', 'Ik heb geen tijd.')).toBe(false);
    expect(slip('Ik koop een hond.', 'Ik koop een auto.')).toBe(false);
  });

  it('a hint points at the mistake without giving the answer', () => {
    const given = 'Morgen ik ga werken.';
    const hint = retryHint(given, checkAnswer(given, ['Morgen ga ik werken.']));
    expect(hint.length).toBeGreaterThan(5);
    expect(hint).not.toContain('ga ik');
  });
});

describe('checker accuracy', () => {
  it('names the right tag for at least 90% of the course mistakes in exercise context, 60% blind', () => {
    const ctx = evaluate(true);
    const blind = evaluate(false);
    expect(ctx.scored).toBeGreaterThan(300);
    expect(ctx.accuracy).toBeGreaterThanOrEqual(0.9);
    expect(blind.accuracy).toBeGreaterThanOrEqual(0.6);
  });

  it('holds up on mistakes written separately from the course', () => {
    let ctx = 0;
    let blind = 0;
    for (const [w, r, exp] of heldOut) {
      if (checkAnswer(w, [r], exp).tags.some((t) => exp.includes(t))) ctx++;
      if (checkAnswer(w, [r]).tags.some((t) => exp.includes(t))) blind++;
    }
    expect(ctx / heldOut.length).toBeGreaterThanOrEqual(0.9);
    expect(blind / heldOut.length).toBeGreaterThanOrEqual(0.8);
  });
});
