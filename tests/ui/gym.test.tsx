// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { OfflineLlm } from '../../src/adapters/llm';
import { NoStt, type TtsAdapter } from '../../src/adapters/speech';
import { LADDERS, plain, tilesOf, type Step } from '../../src/content/gym';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { LadderPlayer } from '../../src/ui/players/LadderPlayer';

afterEach(cleanup);

const lay = (words: string[]) => {
  for (const w of words) fireEvent.click(within(screen.getByLabelText('Words')).getAllByText(w).find((b) => !(b as HTMLButtonElement).disabled)!);
};
const build = (s: Step) => lay(tilesOf(s));
const go = () => act(async () => fireEvent.click(screen.getByText('Continue')));

describe('the sentence gym', () => {
  it('builds a sentence step by step, keeps what was right, and records it', async () => {
    const tts: TtsAdapter = { name: 'webspeech', available: () => true, speak: () => Promise.resolve(), stop: () => {} };
    const learning = { attempt: vi.fn(() => Promise.resolve()), awardXp: vi.fn(() => Promise.resolve()) };
    const ctx = { adapters: { llm: new OfflineLlm(), tts, stt: new NoStt() }, learning, profileId: 'p1', go: vi.fn() } as unknown as AppCtx;
    const onDone = vi.fn();
    const l = LADDERS[0]!;
    render(
      <AppContext.Provider value={ctx}>
        <LadderPlayer ladder={l} onClose={vi.fn()} onDone={onDone} />
      </AppContext.Provider>,
    );
    for (const s of l.steps.slice(0, 3)) {
      build(s);
      await go();
    }
    // Good Dutch, but not what this step asks; the second try counts less.
    lay(['ik', 'werk', 'vandaag', 'thuis']);
    expect(screen.getByText('Good Dutch, but now: start with vandaag.')).toBeTruthy();
    expect(screen.getByLabelText('Your sentence').textContent).toBe('');
    build(l.steps[3]!);
    await go();
    // The right start stays, and a second miss shows the answer.
    lay(['ik', 'wil', 'werken', 'thuis', 'vandaag']);
    expect(screen.getByLabelText('Your sentence').textContent).toBe('ikwil');
    lay(['werken', 'vandaag', 'thuis']);
    expect(screen.getByText('This is how it goes.')).toBeTruthy();
    await go();
    fireEvent.click(screen.getByText('Say or type it'));
    fireEvent.change(screen.getByLabelText('The sentence in Dutch'), { target: { value: plain(l.steps[5]!.nl) } });
    fireEvent.click(screen.getByText('Check'));
    await go();
    expect(learning.attempt).toHaveBeenCalledExactlyOnceWith('p1', expect.objectContaining({ unitId: 'gym', exercise: { id: l.id, skill: 'grammar', tags: l.tags }, score: 4.6 / 6, errorTags: [] }));
    fireEvent.click(screen.getByText('All ladders'));
    expect(onDone).toHaveBeenCalledOnce();
  });
});
