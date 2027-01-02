import { UNITS } from '../../src/content/load';
import { answerLine, answerLines } from '../../src/content/spoken';
import { matchAnswer, normalizeAnswer, tokenize } from '../../src/content/text';

describe('answer matching', () => {
  it('ignores case, spacing, end punctuation and commas', () => {
    expect(matchAnswer('ik woon in utrecht', ['Ik woon in Utrecht.'])).toBe('correct');
    expect(matchAnswer('Ja ik kom morgen', ['Ja, ik kom morgen.'])).toBe('correct');
    expect(matchAnswer('  Hoe gaat het ?', ['Hoe gaat het?'])).toBe('correct');
  });

  it('keeps apostrophes and treats curly ones as straight', () => {
    expect(normalizeAnswer('Hoe laat is ’t?')).toBe("hoe laat is 't");
    expect(matchAnswer("z'n fiets", ['z’n fiets'])).toBe('correct');
  });

  it('reports accent-only mistakes separately', () => {
    expect(matchAnswer('een kop koffie', ['één kop koffie'])).toBe('accentOnly');
  });

  it('rejects a different word', () => {
    expect(matchAnswer('Ik woon in Leiden', ['Ik woon in Utrecht.'])).toBe('wrong');
  });

  it('does not let a mid-word dot vanish', () => {
    expect(normalizeAnswer('om 8.30 uur')).toBe('om 8.30 uur');
  });

  it('tokenizes Dutch words with apostrophes', () => {
    expect(tokenize("Hij pakt z'n tas en auto's.")).toEqual(['hij', 'pakt', "z'n", 'tas', 'en', "auto's"]);
  });
});

describe('the sentence of a right answer', () => {
  it('is whole, without gaps or hints for the learner', () => {
    const lines = UNITS.flatMap(answerLines);
    expect(lines.length).toBeGreaterThan(1500);
    expect(lines.filter((l) => !l.text || /_|[()…/]/.test(l.text)).map((l) => l.text)).toEqual([]);
  });

  it('a question about two words is not one sentence', () => {
    const e = UNITS.flatMap((u) => u.exercises).find((x) => x.kind === 'conjugate' && x.sentence?.split('___').length === 3)!;
    expect(answerLine(e)).toBeNull();
  });
});
