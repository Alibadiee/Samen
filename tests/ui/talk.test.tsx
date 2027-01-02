// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { OfflineLlm } from '../../src/adapters/llm';
import { NoStt, type ListenOptions, type SpeakOptions, type SttAdapter, type TtsAdapter } from '../../src/adapters/speech';
import type { Exercise } from '../../src/content/schema';
import { UNITS } from '../../src/content/load';
import { SORRY, TALKS } from '../../src/content/talks';
import { foldProfile } from '../../src/core/fold';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { ExercisePlayer } from '../../src/ui/players/ExercisePlayer';
import { TalkPlayer } from '../../src/ui/players/TalkPlayer';
import { ServiceContext } from '../../src/ui/useService';
import type { SamenService } from '../../src/app/service';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup(stt: SttAdapter = new NoStt()) {
  const said: { text: string; rate?: number }[] = [];
  const tts: TtsAdapter = {
    name: 'webspeech',
    available: () => true,
    speak: (text: string, o: SpeakOptions = {}) => (said.push({ text, rate: o.rate }), Promise.resolve()),
    stop: () => {},
  };
  const learning = { units: UNITS, attempt: vi.fn(() => Promise.resolve()), awardXp: vi.fn(() => Promise.resolve()) };
  const state = foldProfile('p1', []);
  state.settings.displayName = 'Negar';
  const service = { profileState: () => Promise.resolve(state), subscribe: () => () => {} } as unknown as SamenService;
  const ctx = { adapters: { llm: new OfflineLlm(), tts, stt }, learning, service, profileId: 'p1', showPersian: false, go: vi.fn(), notice: vi.fn() } as unknown as AppCtx;
  const show = (node: React.ReactNode) =>
    render(
      <ServiceContext.Provider value={service}>
        <AppContext.Provider value={ctx}>{node}</AppContext.Provider>
      </ServiceContext.Provider>,
    );
  return { said, learning, show };
}
const pass = (ms = 1500) => act(() => vi.advanceTimersByTimeAsync(ms));
const answer = async (text: string) => {
  fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: text } });
  fireEvent.click(screen.getByText('Answer'));
  await pass();
};
const cafe = TALKS.find((t) => t.id === 'tk-terras')!;

describe('a conversation in your own words', () => {
  it('goes on when it understands, asks again when it does not, and ends with how it can sound', async () => {
    const { said, learning, show } = setup();
    const onDone = vi.fn();
    show(<TalkPlayer talk={cafe} onSkip={vi.fn()} onDone={onDone} />);
    await pass();
    fireEvent.click(screen.getByText('Start'));
    await pass();
    expect(said.at(-1)!.text).toBe(cafe.turns[cafe.start]!.nl);
    await answer('mijn fiets is blauw');
    expect(said.slice(-2).map((s) => s.text)).toEqual([SORRY.formal, cafe.turns[cafe.start]!.nl]);
    await answer('kunt u dat herhalen');
    expect(said.at(-1)).toEqual({ text: cafe.turns[cafe.start]!.nl, rate: 0.7 });
    await answer('ik wil koffie');
    expect(said.at(-1)!.text).toBe(cafe.turns.melk!.nl);
    expect(screen.getByText('You can say')).toBeTruthy();
    // Help comes in steps, and the whole sentence can be taken over.
    for (let n = 0; n < 12 && !screen.queryByText('Finish'); n++) {
      fireEvent.click(screen.getByText('Help me'));
      expect(screen.getByText('Begin with:')).toBeTruthy();
      fireEvent.click(screen.getByText('Show a whole sentence'));
      fireEvent.click(screen.getAllByText('I said it')[0]!);
      await pass();
    }
    fireEvent.click(screen.getByText('Finish'));
    await pass();
    expect(learning.attempt).toHaveBeenCalledExactlyOnceWith('p1', expect.objectContaining({ unitId: 'talk', exercise: { id: 'tk-terras', skill: 'speaking', tags: [] } }));
    expect(learning.awardXp).toHaveBeenCalledOnce();
    expect(screen.getByText('ik wil koffie')).toBeTruthy();
    fireEvent.click(screen.getByText('All talks'));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('takes the guess of the microphone that makes sense', async () => {
    const listen = vi.fn(() => Promise.resolve({ text: 'een tv', alternatives: ['een tv', 'een thee'], pronunciation: undefined }));
    const { said, show } = setup({ name: 'webspeech', available: () => true, listen });
    show(<TalkPlayer talk={cafe} onSkip={vi.fn()} onDone={vi.fn()} />);
    await pass();
    fireEvent.click(screen.getByText('Start'));
    await pass();
    fireEvent.click(screen.getByText('Say it'));
    await pass();
    expect(said.at(-1)!.text).not.toBe(cafe.turns[cafe.start]!.nl);
    expect(screen.getByText('een thee')).toBeTruthy();
  });
});

describe('the microphone in a conversation', () => {
  /** A recogniser that a test speaks into. */
  const mic = () => {
    const open: { opts: ListenOptions; say: (text: string) => void; finished: boolean }[] = [];
    const stt: SttAdapter = {
      name: 'webspeech',
      available: () => true,
      listen: (opts = {}) =>
        new Promise((resolve, reject) => {
          const one = { opts, say: (text: string) => resolve({ text, alternatives: [text], pronunciation: undefined }), finished: false };
          opts.onStart?.(() => (one.finished = true));
          opts.signal?.addEventListener('abort', () => reject(new Error('stopped')));
          open.push(one);
        }),
    };
    return { open, stt };
  };

  it('shows the words, can be told to stop, and opens by itself on the next turn', async () => {
    const { open, stt } = mic();
    const { show } = setup(stt);
    show(<TalkPlayer talk={cafe} onSkip={vi.fn()} onDone={vi.fn()} />);
    await pass();
    fireEvent.click(screen.getByText('Start'));
    await pass();
    expect(open).toHaveLength(0);
    fireEvent.click(screen.getByText('Say it'));
    act(() => open[0]!.opts.onWords!('ik wil'));
    expect(screen.getByLabelText<HTMLInputElement>('Your answer').value).toBe('ik wil');
    expect(screen.queryByText('Answer')).toBeNull();
    fireEvent.click(screen.getByText('Listening…'));
    expect(open[0]!.finished).toBe(true);
    open[0]!.say('ik wil koffie');
    await pass();
    expect(open).toHaveLength(2);
    // Who starts to type is not listened to any more, and the next turn waits for the button again.
    fireEvent.focus(screen.getByLabelText('Your answer'));
    await pass(10);
    expect(open[1]!.opts.signal!.aborted).toBe(true);
    await answer('nee, zwart graag');
    expect(open).toHaveLength(2);
    expect(screen.getByText('Say it')).toBeTruthy();
  });
});

describe('speaking exercises', () => {
  const question = { id: 'x1', kind: 'speakAnswer', skill: 'speaking', tags: [], prompt: 'Answer', question: 'Waar woon je?', questionEn: 'Where do you live?', answers: ['Ik woon in Utrecht.'] } as unknown as Exercise;
  const type = (text: string) => {
    fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
    fireEvent.click(screen.getByText('Check'));
  };
  it('count as right when they say the same thing', async () => {
    const { show } = setup();
    const onDone = vi.fn();
    show(<ExercisePlayer exercise={question} onDone={onDone} />);
    type('ik wonen utrecht');
    expect(screen.getByText('Understood!')).toBeTruthy();
    fireEvent.click(screen.getByText('Continue'));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ correct: true, score: 0.9 }));
  });
  it('let you judge an answer about yourself', async () => {
    const { show } = setup();
    const onDone = vi.fn();
    show(<ExercisePlayer exercise={question} onDone={onDone} />);
    type('mijn huis staat in Almere');
    expect(screen.getByText('Compare it with an example')).toBeTruthy();
    fireEvent.click(screen.getByText('Mine was fine'));
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ correct: true, evaluator: 'self' }));
  });
});
