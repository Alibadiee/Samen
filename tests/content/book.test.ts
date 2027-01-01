import raw from '../../content/book.json';
import { loadDictionary } from '../../scripts/content-node';
import { BOOK_NAMES, CHAPTERS } from '../../src/content/book';
import { UNITS } from '../../src/content/load';
import { validateBook } from '../../src/content/validate';
import { buildGlossary, lookUp, splitWords } from '../../src/learn/glossary';

describe('the book', () => {
  it('is complete and spelled right', () => {
    expect(validateBook(raw, loadDictionary())).toEqual([]);
  });

  it('has a meaning for every word, so a tap always helps', () => {
    const glossary = buildGlossary(UNITS);
    const names = new Set(BOOK_NAMES.map((n) => n.toLowerCase()));
    const missing = CHAPTERS.flatMap((c) => {
      const own = new Set(c.words.map((w) => w.nl.toLowerCase()));
      const words = c.text.flat().flatMap((s) => splitWords(s.nl).filter((p) => p.isWord).map((p) => p.text));
      return [...new Set(words.filter((w) => !own.has(w.toLowerCase()) && !names.has(w.toLowerCase().replace(/’s$/, '')) && !lookUp(glossary, w)))].map((w) => `${c.id}: ${w}`);
    });
    expect(missing).toEqual([]);
  });

  it('gets longer and never easier', () => {
    const levels = CHAPTERS.map((c) => ['A1.2', 'A2.1', 'A2.2', 'B1'].indexOf(c.level));
    expect(levels).toEqual([...levels].sort());
    const length = (c: (typeof CHAPTERS)[number]) => c.text.flat().reduce((n, s) => n + s.nl.split(' ').length, 0);
    expect(length(CHAPTERS.at(-1)!)).toBeGreaterThan(1.5 * length(CHAPTERS[0]!));
  });
});
