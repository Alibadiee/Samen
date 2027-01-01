// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SilentTts } from '../../src/adapters/speech';
import { UNITS } from '../../src/content/load';
import { choiceFor, gapSentences } from '../../src/learn/forms';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { ChoiceCard } from '../../src/ui/players/ChoiceCard';

afterEach(cleanup);
const u = UNITS[1]!;
const l = u.lexicon.find((x) => x.pos === 'noun' && x.pic && gapSentences(x).length)!;

function show(direction: 'r' | 'p', reviews: number) {
  const choice = choiceFor(UNITS, `w:u02:${l.id}:${direction}`, l, reviews, true)!;
  const rated = vi.fn();
  const ctx = { adapters: { tts: new SilentTts() }, profileId: 'p1', showPersian: true } as unknown as AppCtx;
  render(
    <AppContext.Provider value={ctx}>
      <ChoiceCard id={`w:u02:${l.id}`} lexeme={l} choice={choice} onRated={rated} />
    </AppContext.Provider>,
  );
  return { choice, rated };
}

describe('ChoiceCard', () => {
  it('one tap on the right meaning, and it is rated once', () => {
    const { choice, rated } = show('r', 1);
    fireEvent.click(screen.getAllByRole('radio')[choice.right]!);
    expect(screen.getByRole('status').textContent).toContain('Goed zo!');
    fireEvent.click(screen.getByText('Continue'));
    fireEvent.click(screen.getByText('Continue'));
    expect(rated.mock.calls.map((c) => c[0])).toEqual([3]);
  });

  it('by ear: the word is not on the screen until the answer is in', () => {
    const { rated } = show('r', 2);
    const main = document.body;
    expect(main.textContent).not.toContain(l.lemma);
    expect(main.innerHTML).not.toContain(`Save de ${l.lemma}`);
    fireEvent.click(screen.getByText('I don’t know'));
    expect(main.textContent).toContain(l.lemma);
    fireEvent.click(screen.getByText('Continue'));
    expect(rated.mock.calls[0]![0]).toBe(1);
  });

  it('in a sentence: a wrong word shows the whole sentence, and "I was right" counts', () => {
    const { choice, rated } = show('p', 0);
    expect(document.querySelector('.nl')!.textContent).not.toContain(l.lemma);
    fireEvent.click(screen.getAllByRole('radio')[(choice.right + 1) % 4]!);
    expect(document.querySelector('.nl')!.textContent).toBe(choice.sentence!.nl);
    fireEvent.click(screen.getByText('I was right'));
    expect(rated.mock.calls[0]![0]).toBe(3);
  });
});
