// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpeechError, type TtsAdapter } from '../../src/adapters/speech';
import type { SamenService } from '../../src/app/service';
import { CHAPTERS, type Chapter } from '../../src/content/book';
import { UNITS } from '../../src/content/load';
import { PHRASES } from '../../src/content/phrases';
import { foldProfile } from '../../src/core/fold';
import { chapterKey } from '../../src/learn/chapters';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { ListenAlong } from '../../src/ui/screens/ListenAlong';
import { ServiceContext } from '../../src/ui/useService';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

/** A voice that takes one second for a line. */
async function show(fail = false, read: string[] = []) {
  const said: string[] = [];
  const tts: TtsAdapter = {
    name: 'webspeech',
    available: () => true,
    speak: (text) => (fail ? Promise.reject(new SpeechError('No Dutch voice', 'unsupported')) : (said.push(text), new Promise((r) => setTimeout(r, 1000)))),
    stop: () => {},
  };
  const listened = vi.fn(() => Promise.resolve());
  const go = vi.fn();
  const tonight = async () => ({ st: { ...foldProfile('p', []), exerciseLastWall: Object.fromEntries(read.map((id) => [chapterKey(id), 1])) }, cards: new Map(), dayStart: Date.now() });
  const ctx = { adapters: { tts }, learning: { units: UNITS, tonight, listened }, profileId: 'p', showPersian: true, go } as unknown as AppCtx;
  const view = render(
    <ServiceContext.Provider value={{ subscribe: () => () => {} } as unknown as SamenService}>
      <AppContext.Provider value={ctx}>
        <ListenAlong />
      </AppContext.Provider>
    </ServiceContext.Provider>,
  );
  await pass(0);
  return { said, listened, go, view };
}

describe('Luister mee', () => {
  it('goes on by itself, waits when paused, and counts the minutes at the end', async () => {
    const { said, listened } = await show();
    fireEvent.click(screen.getByText('5 min'));
    fireEvent.click(screen.getByText('Start listening'));
    await pass(20_000);
    expect(said.length).toBeGreaterThan(3);
    expect(PHRASES.some((p) => p.lemma === said[0])).toBe(true);
    fireEvent.click(screen.getByText('Pause'));
    const n = said.length;
    await pass(60_000);
    expect(said).toHaveLength(n);
    fireEvent.click(screen.getByText('Play'));
    await pass(10 * 60_000);
    expect(screen.getByText('Goed geluisterd!')).toBeTruthy();
    const minutes = (listened.mock.calls as unknown as [string, number][]).reduce((a, c) => a + c[1], 0);
    // The minute of the pause is not one of them.
    expect(minutes).toBeGreaterThanOrEqual(3);
    expect(minutes).toBeLessThan(8);
  });

  it('leaving halfway still counts what was heard, once', async () => {
    const { listened, view } = await show();
    fireEvent.click(screen.getByText('Start listening'));
    await pass(125_000);
    view.unmount();
    expect(listened.mock.calls).toEqual([['p', 2]]);
  });

  it('skipping goes on to the next word, and a quick look does not count', async () => {
    const { said, listened, go } = await show();
    fireEvent.click(screen.getByText('Start listening'));
    await pass(100);
    fireEvent.click(screen.getByLabelText('Next'));
    await pass(100);
    expect(new Set(said).size).toBe(2);
    fireEvent.click(screen.getByText('Stop'));
    expect(go).toHaveBeenCalledWith({ name: 'home' });
    expect(listened).not.toHaveBeenCalled();
  });

  it('in the gym one press starts it, it goes on until it is stopped, and a press anywhere pauses it', async () => {
    const { said, listened } = await show();
    fireEvent.click(screen.getByText('Gym'));
    await pass(20 * 60_000);
    expect(said.length).toBeGreaterThan(100);
    expect(listened).toHaveBeenCalled();
    fireEvent.click(screen.getAllByLabelText('Pause')[0]!);
    const n = said.length;
    await pass(60_000);
    expect(said).toHaveLength(n);
    fireEvent.click(screen.getByText('Play'));
    await pass(10_000);
    expect(said.length).toBeGreaterThan(n);
    fireEvent.click(screen.getByText('Stop'));
    expect(screen.getByText('Goed geluisterd!')).toBeTruthy();
    expect(screen.getByText('Go on')).toBeTruthy();
  });

  it('reads the book again as far as it was read', async () => {
    const [c, d] = CHAPTERS as [Chapter, Chapter];
    const { said } = await show(false, [c.id, d.id]);
    fireEvent.click(screen.getByText('The book'));
    fireEvent.click(screen.getByText('Start listening'));
    await pass(5000);
    expect(screen.getByText(c.title)).toBeTruthy();
    await pass(5 * 60_000);
    expect(said).toEqual([...c.text, ...d.text].flat().map((s) => s.nl));
    expect(screen.getByText('Goed geluisterd!')).toBeTruthy();
  });

  it('without a Dutch voice it says so and stops', async () => {
    await show(true);
    fireEvent.click(screen.getByText('Start listening'));
    await pass(100);
    expect(screen.getByRole('alert').textContent).toBe('No Dutch voice');
    expect(screen.getByText('Play')).toBeTruthy();
  });
});
