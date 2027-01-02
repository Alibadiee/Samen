import { describe, expect, it } from 'vitest';
import { UNITS } from '../../src/content/load';
import { grammarParts, styled } from '../../src/learn/grammarParts';

const all = UNITS.flatMap((u) => u.grammar.map((g) => ({ id: `${u.id}/${g.id}`, g })));

describe('grammar in small parts', () => {
  it('loses nothing, and never cuts an example in two', () => {
    for (const { id, g } of all) {
      const parts = grammarParts(g);
      expect(parts.join(' ').replace(/\s+/g, ' '), id).toBe(g.explanation.replace(/\s+/g, ' '));
      for (const p of parts) expect((p.match(/\*/g)?.length ?? 0) % 2, `${id}: ${p}`).toBe(0);
    }
  });

  it('keeps each part short enough for a phone', () => {
    for (const { id, g } of all) {
      const parts = grammarParts(g);
      expect(parts.length, id).toBeLessThanOrEqual(6);
      for (const p of parts) expect(p.length, `${id}: ${p}`).toBeLessThanOrEqual(560);
    }
  });

  it('has a Persian note for every point, in Persian', () => {
    for (const { id, g } of all) {
      const count = (re: RegExp) => g.fa?.match(re)?.length ?? 0;
      expect(count(/[\u0600-\u06ff]/g), id).toBeGreaterThan(count(/[a-z]/gi));
    }
  });

  it('reads bold inside an example, and always closes what it opens', () => {
    expect(styled('a *niet **is gekomen*** or ***Zal** ik* b')).toEqual([
      { text: 'a ', nl: false, strong: false },
      { text: 'niet ', nl: true, strong: false },
      { text: 'is gekomen', nl: true, strong: true },
      { text: ' or ', nl: false, strong: false },
      { text: 'Zal', nl: true, strong: true },
      { text: ' ik', nl: true, strong: false },
      { text: ' b', nl: false, strong: false },
    ]);
    // With an extra word at the end, nothing may still be open there.
    for (const { id, g } of all) for (const p of grammarParts(g)) expect(styled(`${p} end`).at(-1), `${id}: ${p}`).toMatchObject({ nl: false, strong: false });
  });
});
