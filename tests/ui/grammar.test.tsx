// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { UNITS } from '../../src/content/load';
import { grammarParts } from '../../src/learn/grammarParts';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { GrammarView } from '../../src/ui/players/ContentViews';

afterEach(cleanup);

it('goes through a grammar point in small parts and lets the learner find the right one', () => {
  const g = UNITS[0]!.grammar[0]!;
  const done = vi.fn();
  const app = { showPersian: true, adapters: {}, notice: () => {}, go: () => {} } as unknown as AppCtx;
  render(
    <AppContext.Provider value={app}>
      <GrammarView g={g} onDone={done} />
    </AppContext.Provider>,
  );
  expect(document.querySelector(".persian")?.textContent).toBe(g.fa);
  for (let n = 0; n <= grammarParts(g).length; n++) fireEvent.click(screen.getByText('Next'));
  for (const [n, c] of g.commonErrors.entries()) {
    expect(screen.queryByText(c.why)).toBeNull();
    fireEvent.click(screen.getByText(n ? c.wrong : c.right));
    expect(screen.getByText(c.why)).toBeTruthy();
    expect(screen.getByText(n ? 'Not quite.' : 'Goed zo!')).toBeTruthy();
    fireEvent.click(screen.getByText(n === g.commonErrors.length - 1 ? 'Practise it' : 'Next'));
  }
  expect(done).toHaveBeenCalledOnce();
});
