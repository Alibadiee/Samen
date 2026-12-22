// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { OfflineLlm } from '../../src/adapters/llm';
import { NoStt, SilentTts } from '../../src/adapters/speech';
import { Learning } from '../../src/app/learning';
import { SamenService } from '../../src/app/service';
import { lemmaLabel } from '../../src/content/spoken';
import { UNITS } from '../../src/content/load';
import { FakeRelay } from '../../src/sync/fakeRelay';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { MatchGame } from '../../src/ui/players/MatchGame';
import { Coop } from '../../src/ui/screens/Coop';
import { LessonRunner, lessonSteps } from '../../src/ui/screens/LessonRunner';
import { SessionRunner } from '../../src/ui/screens/SessionRunner';
import { Words } from '../../src/ui/screens/Words';
import { ServiceContext } from '../../src/ui/useService';
import { answer } from './answer';

afterEach(cleanup);

async function setup(service?: SamenService) {
  const s = service ?? (await SamenService.start(`flow-${Math.random()}`, { autoSyncMs: 0 }));
  const learning = new Learning(s, UNITS);
  return { service: s, learning };
}

function ctxFor(service: SamenService, learning: Learning, profileId: string): AppCtx {
  return {
    service,
    learning,
    adapters: { llm: new OfflineLlm(), tts: new SilentTts(), stt: new NoStt() },
    keys: undefined as never,
    reloadAdapters: async () => {},
    profileId,
    showPersian: false,
    go: vi.fn(),
    notice: vi.fn(),
  };
}

function mount(ctx: AppCtx, node: ReactNode) {
  return render(
    <ServiceContext.Provider value={ctx.service}>
      <AppContext.Provider value={ctx}>{node}</AppContext.Provider>
    </ServiceContext.Provider>,
  );
}

describe('tonight’s session', () => {
  it('a new learner meets new words, rates them, and earns XP that is saved', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    mount(ctxFor(service, learning, p), <SessionRunner minutes={30} />);
    await screen.findByText('Tonight’s practice');
    let rated = 0;
    const position = () => screen.queryByText(/\d+ \/ \d+ ·/)?.textContent;
    for (let guard = 0; guard < 100 && !screen.queryByText(/Practice done!/); guard++) {
      const at = position();
      if (screen.queryByText('Got it')) fireEvent.click(screen.getByText('Got it'));
      fireEvent.click(screen.getByText('Show meaning'));
      // A double click is recorded once.
      fireEvent.click(screen.getByText('Knew it'));
      fireEvent.click(screen.getByText('Knew it'));
      rated++;
      await waitFor(() => expect(screen.queryByText(/Practice done!/) ?? position() !== at).toBeTruthy());
    }
    expect(screen.getByText(/Practice done!/)).toBeTruthy();
    expect(rated).toBeGreaterThan(5);
    const st = await service.profileState(p);
    expect(Object.keys(st.reviewsByCard)).toHaveLength(rated);
    await waitFor(async () => expect((await service.profileState(p)).xpTotal).toBeGreaterThan(0));
    // The next lesson is offered at the end.
    expect(screen.getByText('Start the lesson')).toBeTruthy();
  });

  it('a card you did not know comes back once at the end', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Negar', 'tulip');
    mount(ctxFor(service, learning, p), <SessionRunner minutes={10} />);
    await screen.findByText('Got it');
    const total = () => Number(/\/ (\d+)/.exec(screen.getByText(/\d+ \/ \d+/).textContent ?? '')?.[1]);
    const before = total();
    fireEvent.click(screen.getByText('Got it'));
    fireEvent.click(screen.getByText('Show meaning'));
    fireEvent.click(screen.getByText('Didn’t know'));
    await waitFor(() => expect(total()).toBe(before + 1));
  });
});

describe('leaving a session early', () => {
  it('keeps the XP earned so far', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const view = mount(ctxFor(service, learning, p), <SessionRunner minutes={30} />);
    for (let k = 0; k < 2; k++) {
      fireEvent.click(await screen.findByText('Got it'));
      const at = screen.getByText(/\d+ \/ \d+ ·/).textContent;
      fireEvent.click(screen.getByText('Show meaning'));
      fireEvent.click(screen.getByText('Knew it'));
      await waitFor(() => expect(screen.getByText(/\d+ \/ \d+ ·/).textContent).not.toBe(at));
    }
    view.unmount();
    await waitFor(async () => expect((await service.profileState(p)).xpTotal).toBeGreaterThan(0));
  });
});

describe('lessons', () => {
  const unit = UNITS[0]!;
  const pickAll = (qs: { correct: number }[]) => {
    fireEvent.click(screen.getByText('Answer questions'));
    qs.forEach((q, k) => {
      fireEvent.click(screen.getAllByRole('radio')[q.correct]!);
      fireEvent.click(screen.getByText('Check'));
      const cont = screen.getByText('Continue');
      fireEvent.click(cont);
      if (k === qs.length - 1) fireEvent.click(cont); // a double click still records the step once
    });
  };

  it.each(unit.lessons.map((l) => l.id))('unit 1 %s plays through every step type and records it once', async (lessonId) => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const steps = lessonSteps(unit, lessonId);
    mount(ctxFor(service, learning, p), <LessonRunner unitId={unit.id} lessonId={lessonId} />);
    for (let k = 0; k < steps.length; k++) {
      const step = steps[k]!;
      await screen.findByRole('progressbar');
      switch (step.kind) {
        case 'dialogue':
          pickAll(unit.dialogue.questions);
          break;
        case 'reading':
          pickAll(unit.readings.find((r) => r.id === step.id)!.questions);
          break;
        case 'grammar': {
          const btn = screen.getByText('Practise it');
          fireEvent.click(btn);
          fireEvent.click(btn);
          break;
        }
        case 'writing': {
          const w = unit.writing.find((x) => x.id === step.id)!;
          fireEvent.change(screen.getByLabelText('Your text'), { target: { value: w.modelAnswer } });
          fireEvent.click(screen.getByText('Mark my text'));
          fireEvent.click(await screen.findByText('Continue'));
          break;
        }
        case 'roleplay': {
          fireEvent.click(screen.getByText('Start'));
          for (let t = 0; t < 14 && !screen.queryByText('Finish'); t++) {
            const input = (await screen.findByLabelText('Your reply')) as HTMLInputElement;
            await waitFor(() => expect(input.disabled).toBe(false));
            if (screen.queryByText('Finish')) break;
            fireEvent.change(input, { target: { value: unit.roleplay.script[Math.min(t, unit.roleplay.script.length - 1)]!.expected[0] } });
            fireEvent.click(screen.getByText('Send'));
            await waitFor(() => expect(screen.queryByText('Finish') ?? (screen.getByLabelText('Your reply') as HTMLInputElement).value === '').toBeTruthy());
          }
          fireEvent.click(await screen.findByText('Finish'));
          break;
        }
        case 'exercise':
          answer(step.exercise, true);
          fireEvent.click(screen.getByText('Continue'));
          break;
      }
      if (k + 1 < steps.length) {
        const pct = String(Math.round(((k + 1) / steps.length) * 100));
        await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(pct));
      }
    }
    expect(await screen.findByText('Lesson complete, unit 1.')).toBeTruthy();
    const st = await service.profileState(p);
    expect(st.lessons[`${unit.id}/${lessonId}`]).toMatchObject({ completions: 1 });
    expect(st.lessons[`${unit.id}/${lessonId}`]!.bestScore).toBeGreaterThan(0.6);
    const recorded = Object.values(st.attemptsBySkill).reduce((n, s) => n + s.count, 0);
    expect(recorded).toBe(steps.filter((s) => s.kind !== 'grammar').length);
  });
});

describe('unit test', () => {
  it('answering every item right passes the unit once, with the bonus', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const unit = UNITS[0]!;
    const steps = lessonSteps(unit, 'test');
    mount(ctxFor(service, learning, p), <LessonRunner unitId={unit.id} lessonId="test" />);
    for (let k = 0; k < steps.length; k++) {
      const step = steps[k]!;
      if (step.kind !== 'exercise') throw new Error('unit tests hold exercises only');
      answer(step.exercise, true);
      if (k + 1 < steps.length) {
        const pct = String(Math.round(((k + 1) / steps.length) * 100));
        await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(pct));
      }
    }
    expect(await screen.findByText('The lantern is lit')).toBeTruthy();
    expect(screen.getByText(/including the unit bonus/)).toBeTruthy();
    const st = await service.profileState(p);
    expect(st.lessons[`${unit.id}/test`]?.bestScore).toBeGreaterThanOrEqual(0.9);
    expect(st.attemptsBySkill).toBeTruthy();
  });

  it('“I don’t know” on everything fails without feedback mid-test', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const unit = UNITS[0]!;
    const n = lessonSteps(unit, 'test').length;
    mount(ctxFor(service, learning, p), <LessonRunner unitId={unit.id} lessonId="test" />);
    for (let k = 0; k < n; k++) {
      await screen.findByRole('progressbar');
      // Shadowing items are self-rated, so they have no "I don’t know".
      fireEvent.click(screen.queryByText('I don’t know') ?? screen.getByText('Hard'));
      expect(screen.queryByText('Not quite.')).toBeNull();
      if (k + 1 < n) await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(String(Math.round(((k + 1) / n) * 100))));
    }
    expect(await screen.findByText('Not lit yet')).toBeTruthy();
    expect(screen.getByText(/You need 70% to pass/)).toBeTruthy();
  });
});

describe('coming back to a lesson', () => {
  const unit = UNITS[0]!;
  // A lesson that opens with a run of exercises.
  const lesson = unit.lessons.find((l) => lessonSteps(unit, l.id).slice(0, 3).every((x) => x.kind === 'exercise'))!;
  const steps = lessonSteps(unit, lesson.id);
  const pct = (k: number) => String(Math.round((k / steps.length) * 100));
  const play = async (k: number, right: boolean) => {
    const step = steps[k]!;
    if (step.kind !== 'exercise') throw new Error('exercise expected');
    answer(step.exercise, right);
    fireEvent.click(screen.getByText('Continue'));
  };

  it('carries on at the step where you stopped', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const ctx = ctxFor(service, learning, p);
    const first = mount(ctx, <LessonRunner unitId={unit.id} lessonId={lesson.id} />);
    await play(0, true);
    await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(pct(1)));
    first.unmount();
    mount(ctx, <LessonRunner unitId={unit.id} lessonId={lesson.id} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(pct(1));
  });

  it('asks a wrong answer once more at the end, and lists it', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    mount(ctxFor(service, learning, p), <LessonRunner unitId={unit.id} lessonId={lesson.id} />);
    const wrongAt = steps.findIndex((x) => x.kind === 'exercise' && x.exercise.kind !== 'shadowing');
    for (let k = 0; k < steps.length; k++) {
      await play(k, k !== wrongAt);
      await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(pct(k + 1)));
    }
    expect(screen.getByText('One more try')).toBeTruthy();
    await play(wrongAt, true);
    expect(await screen.findByText('Worth another look')).toBeTruthy();
    // The first answer is the one that counts.
    expect((await service.profileState(p)).lessons[`${unit.id}/${lesson.id}`]!.bestScore).toBeLessThan(1);
  });
});

describe('your words', () => {
  it('searches in both languages and opens a word', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    mount(ctxFor(service, learning, p), <Words />);
    fireEvent.change(await screen.findByLabelText(/Search/), { target: { value: 'surname' } });
    const row = screen.getByRole('button', { name: /achternaam/ });
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByLabelText(/Search/), { target: { value: 'zzzz' } });
    expect(screen.queryByRole('button', { name: /achternaam/ })).toBeNull();
  });

  it('word match: a slip is counted, all pairs found pays XP once', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const words = UNITS[0]!.lexicon.slice(0, 5);
    mount(ctxFor(service, learning, p), <MatchGame words={words} onDone={() => {}} />);
    const col = (name: string) => within(screen.getByRole('group', { name }));
    const nl = (k: number) => col('Dutch').getByText((_, el) => el?.tagName === 'BUTTON' && el.textContent === lemmaLabel(words[k]!));
    fireEvent.click(nl(0));
    fireEvent.click(col('English').getByText(words[1]!.en));
    await waitFor(() => expect(document.querySelector('.bad')).toBeNull(), { timeout: 2000 });
    words.forEach((w, k) => {
      fireEvent.click(nl(k));
      fireEvent.click(col('English').getByText(w.en));
    });
    expect(await screen.findByText('All matched')).toBeTruthy();
    expect(screen.getByText('slip')).toBeTruthy();
    await waitFor(async () => expect((await service.profileState(p)).xpTotal).toBe(5));
  });
});

describe('co-op', () => {
  it('one laptop word duel: turns alternate, results saved for both learners', async () => {
    const { service, learning } = await setup();
    const ali = await service.createProfile('Ali', 'tulip');
    const negar = await service.createProfile('Negar', 'tulip');
    mount(ctxFor(service, learning, ali), <Coop />);
    fireEvent.click(await screen.findByText('Play with Negar'));
    let turns = 0;
    for (let guard = 0; guard < 100 && !screen.queryByText('Done'); guard++) {
      const ready = screen.queryByText(/is ready$/);
      if (ready) fireEvent.click(ready);
      // Ali answers right, Negar types nonsense, so Ali wins.
      const turnOf = screen.queryByText(/· Word duel/)?.textContent ?? '';
      const input = screen.queryByLabelText('Dutch') as HTMLInputElement | null;
      if (input && !input.disabled) {
        const hint = screen.getByText(/Dutch for/).parentElement!;
        const en = within(hint).getByText((_, el) => el?.className === 'big').textContent!;
        const word = UNITS.flatMap((u) => u.lexicon).find((l) => l.en === en)!;
        const right = turnOf.startsWith('Ali');
        fireEvent.change(input, { target: { value: right ? (word.article ? `${word.article} ${word.lemma}` : word.lemma) : 'qqq' } });
        fireEvent.click(screen.getByText('Check'));
        fireEvent.click(screen.getByText('Continue'));
        turns++;
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    expect(turns).toBeGreaterThanOrEqual(10);
    expect(await screen.findByText('Ali wins!')).toBeTruthy();
    await waitFor(async () => {
      expect((await service.profileState(ali)).coopResults).toHaveLength(1);
      expect((await service.profileState(negar)).coopResults).toHaveLength(1);
    });
    const a = (await service.profileState(ali)).coopResults[0]!;
    expect(a.score).toBeGreaterThan(a.partnerScore);
  });

  it('two laptops: host gets a code, partner joins, both see the result', async () => {
    const relay = new FakeRelay();
    const opts = { relayFactory: () => relay, autoSyncMs: 0 };
    const sa = await SamenService.start(`coop-a-${Math.random()}`, opts);
    const sb = await SamenService.start(`coop-b-${Math.random()}`, opts);
    await sa.pair({ url: 'https://test.supabase.co', key: 'k', code: 'c' });
    await sb.pair({ url: 'https://test.supabase.co', key: 'k', code: 'c' });
    const ali = await sa.createProfile('Ali', 'tulip');
    const negar = await sb.createProfile('Negar', 'tulip');
    const A = mount(ctxFor(sa, new Learning(sa, UNITS), ali), <Coop />);
    const B = mount(ctxFor(sb, new Learning(sb, UNITS), negar), <Coop />);
    const a = within(A.container);
    const b = within(B.container);
    fireEvent.click(await a.findByText('Start a game on two laptops'));
    const code = (await a.findByText((_, el) => el?.tagName === 'STRONG' && /^[A-Z0-9]{5}$/.test(el.textContent ?? ''))).textContent!;
    fireEvent.change(await b.findByLabelText('Game code'), { target: { value: code } });
    fireEvent.click(b.getByText('Join'));
    await b.findByLabelText('Dutch');
    const play = async (w: typeof a) => {
      for (let k = 0; k < 10; k++) {
        const input = (await w.findByLabelText('Dutch')) as HTMLInputElement;
        fireEvent.change(input, { target: { value: 'qqq' } });
        fireEvent.click(w.getByText('Check'));
        fireEvent.click(w.getByText('Continue'));
        await waitFor(() => expect(w.queryByText('Continue')).toBeNull());
      }
    };
    await play(a);
    await play(b);
    expect(await a.findByText('A draw!', undefined, { timeout: 8000 })).toBeTruthy();
    expect(await b.findByText('A draw!', undefined, { timeout: 8000 })).toBeTruthy();
    expect((await sa.profileState(ali)).coopResults[0]?.partnerProfileId).toBe(negar);
  }, 20_000);
});
