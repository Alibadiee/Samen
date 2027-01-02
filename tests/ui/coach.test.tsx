// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../src/content/load';
import { TALKS } from '../../src/content/talks';
import { Coach } from '../../src/ui/cast/Coach';
import { lookOf } from '../../src/ui/cast/look';
import { Pic } from '../../src/ui/components/Pic';
import { countAnswer, inRow, isMilestone, restoreRow } from '../../src/ui/streak';

afterEach(cleanup);

describe('answers in a row', () => {
  it('counts up, starts again after a mistake, and goes on when the mistake was none', () => {
    countAnswer(false);
    expect([countAnswer(true), countAnswer(true)]).toEqual([1, 2]);
    const before = inRow();
    expect(countAnswer(false)).toBe(0);
    expect(restoreRow(before)).toBe(3);
    expect([0, 1, 3, 4, 5, 10, 11].filter(isMilestone)).toEqual([3, 5, 10]);
  });
});

describe('the character who reacts', () => {
  it('cheers at a milestone and is kind about a mistake', () => {
    const { container, rerender } = render(<Coach tone="good" seed="x" row={5} />);
    expect(container.textContent).toBe('5 op een rij!5 in a row');
    expect(container.querySelector('.flyover')).toBeNull();
    rerender(<Coach tone="good" seed="x" row={10} />);
    expect(container.querySelector('.flyover')).toBeTruthy();
    rerender(<Coach tone="bad" seed="x" row={0} />);
    expect(container.querySelector('.party')).toBeNull();
    expect(container.firstElementChild!.getAttribute('aria-hidden')).toBe('true');
  });

  it('has something to say for every task', () => {
    for (let i = 0; i < 60; i++) for (const tone of ['good', 'bad', 'warn'] as const) expect(render(<Coach tone={tone} seed={`x-${i}`} />).container.querySelector('strong')!.textContent).toBeTruthy();
  });
});

it('everyone has a skin, hair and clothes in a colour that exists', () => {
  for (const name of [...TALKS.map((t) => t.who.name), ...Array.from({ length: 200 }, (_, i) => `Buur ${i}`)]) {
    const { bg, skin, hair, top, legs, tall } = lookOf(name, 'female');
    for (const c of [bg, skin, hair, top, legs]) expect(c, name).toMatch(/^#/);
    expect(tall ?? 1).toBeGreaterThan(0.85);
  }
});

describe('Pic', () => {
  const word = (id: string) => UNITS.flatMap((u) => u.lexicon).find((l) => l.id === id)!;
  it('shows nothing for a word without a picture, or when the file does not come', () => {
    const { container, rerender } = render(<Pic l={word('l-omdat')} />);
    expect(container.innerHTML).toBe('');
    rerender(<Pic l={word('l-appel')} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.innerHTML).toBe('');
  });
});
