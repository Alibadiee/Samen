// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { OfflineLlm } from '../../src/adapters/llm';
import { UNITS } from '../../src/content/load';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { WritingView } from '../../src/ui/players/WritingView';

afterEach(cleanup);

it('shows what to change, lets you put it right, and remembers the first version', () => {
  const onDone = vi.fn();
  const w = UNITS[0]!.writing[0]!;
  render(
    <AppContext.Provider value={{ adapters: { llm: new OfflineLlm() }, learning: { units: UNITS }, showPersian: false } as unknown as AppCtx}>
      <WritingView w={w} onDone={onDone} />
    </AppContext.Provider>,
  );
  const type = (text: string) => fireEvent.change(screen.getByLabelText('Your text'), { target: { value: text } });
  type('Beste Marieke, ik heet Ali. Morgen ik ga naar mijn werk.');
  fireEvent.click(screen.getByText('Check my text'));
  expect(screen.getByText('1 thing to change')).toBeTruthy();
  expect(screen.getAllByText('ga ik')).toHaveLength(2);
  expect(screen.getByText(/Your text has 11 words/)).toBeTruthy();
  fireEvent.click(screen.getByText('Put it right myself'));
  expect(screen.getByText(/comes before the person/)).toBeTruthy();
  type('Beste Marieke, ik heet Ali. Morgen ga ik naar mijn werk.');
  fireEvent.click(screen.getByText('Check my text'));
  expect(screen.getByText('You put it right.')).toBeTruthy();
  for (const c of w.contentPoints) fireEvent.click(screen.getByLabelText(c));
  fireEvent.click(screen.getByText('Continue'));
  const { score, errorTags } = onDone.mock.calls[0]![0];
  expect(errorTags).toEqual(['inversion']);
  expect(score).toBeCloseTo(0.4 * (11 / w.minWords) + 0.6);
});
