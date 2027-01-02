// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { OfflineLlm } from '../../src/adapters/llm';
import { NoStt, SilentTts } from '../../src/adapters/speech';
import { Learning } from '../../src/app/learning';
import { SamenService } from '../../src/app/service';
import { lemmaLabel } from '../../src/content/spoken';
import { CHAPTERS } from '../../src/content/book';
import { UNITS } from '../../src/content/load';
import { PHRASES } from '../../src/content/phrases';
import { FakeRelay } from '../../src/sync/fakeRelay';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { MatchGame } from '../../src/ui/players/MatchGame';
import { Coop } from '../../src/ui/screens/Coop';
import { allSteps, lessonSteps } from '../../src/learn/lesson';
import { LessonRunner } from '../../src/ui/screens/LessonRunner';
import { newEvening, type Evening } from '../../src/learn/evening';
import { savePlace, storeEvening } from '../../src/ui/lessonPlace';
import { EveningRunner } from '../../src/ui/screens/EveningRunner';
import { Saved } from '../../src/ui/screens/Saved';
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

const evening = (p: string) => JSON.parse(localStorage.getItem(`samen.place.${p}.evening`)!) as Evening;

describe('the evening', () => {
  const head = () => document.querySelector('.headword')?.textContent;

  it('a new learner starts with flashcards: two presses a word, a star, and one put back; XP is kept when leaving', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const view = mount(ctxFor(service, learning, p), <EveningRunner />);
    await screen.findByText('New words');
    const words = UNITS[0]!.lexicon.slice(0, 5);
    for (const [k, w] of words.entries()) {
      await waitFor(() => expect(head()).toBe(lemmaLabel(w)));
      if (k === 1) fireEvent.click(screen.getByLabelText(new RegExp(`^Save .*${w.lemma}`)));
      fireEvent.click(screen.getByText('Turn over'));
      expect(screen.getByText(w.more![1]!.en)).toBeTruthy();
      const b = screen.getByText(k === 2 ? 'Show again later' : 'Next');
      fireEvent.click(b);
      // A double click passes one card and leaves the next one unturned.
      fireEvent.click(b, { detail: 2 });
    }
    // The one put back comes once more, and an arrow key passes it.
    await waitFor(() => expect(head()).toBe(lemmaLabel(words[2]!)));
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    // Then the five are put with their meanings.
    await screen.findByText('Put them together');
    for (const w of words) {
      fireEvent.click(within(screen.getByRole('group', { name: 'Dutch' })).getByText((_, el) => el?.tagName === 'BUTTON' && el.textContent === lemmaLabel(w)));
      fireEvent.click(within(screen.getByRole('group', { name: 'English' })).getByText(w.en));
    }
    await waitFor(() => expect(head()).toBe(PHRASES[0]!.lemma));
    const st = await service.profileState(p);
    expect(Object.keys(st.starred)).toEqual([`w:u01:${words[1]!.id}`]);
    expect(words.map((w) => st.reviewsByCard[`w:u01:${w.id}:r`]!.map((r) => r.rating))).toEqual([[3], [3], [2], [3], [3]]);
    expect(evening(p).words).toHaveLength(5);
    view.unmount();
    await waitFor(async () => expect((await service.profileState(p)).xpTotal).toBe(5));

    // Back again, also after a reload: the evening goes on where it was.
    mount(ctxFor(service, learning, p), <EveningRunner />);
    await waitFor(() => expect(head()).toBe(PHRASES[0]!.lemma));
    expect(evening(p).words).toHaveLength(5);
  });

  it('when the time is up the evening ends by itself, and ten more minutes go on with the lesson', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Negar', 'tulip');
    storeEvening(p, { ...newEvening(learning.today(), 60, 0, Date.now()), block: 1, ms: 57.9 * 60_000, answered: 12, right: 9 });
    const ctx = ctxFor(service, learning, p);
    mount(ctx, <EveningRunner />);
    expect(await screen.findByText('That was your evening')).toBeTruthy();
    // How many went right, not a mark out of a hundred.
    expect(screen.getByText('9').nextSibling!.textContent).toBe('right answers');
    expect(evening(p).done).toBe(true);
    fireEvent.click(screen.getByText('Ten more minutes'));
    expect(await screen.findByText('New neighbours', { exact: false, selector: 'h1' })).toBeTruthy();
    expect(evening(p)).toMatchObject({ done: false, more: 10 });
    fireEvent.click(screen.getByText('Stop'));
    expect(ctx.go).toHaveBeenCalledWith({ name: 'home' });
  });

  it('pressing twice after the break does not skip the block after it', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    storeEvening(p, { ...newEvening(learning.today(), 60, 0, Date.now()), block: 3, ms: 31 * 60_000 });
    mount(ctxFor(service, learning, p), <EveningRunner />);
    const b = await screen.findByText('Carry on');
    fireEvent.click(b);
    fireEvent.click(b);
    // The second half begins with a chapter of the book; without it the lesson comes, in the same block.
    expect(await screen.findByText(CHAPTERS[0]!.title)).toBeTruthy();
    fireEvent.click(screen.getByText('Not now'));
    expect(await screen.findByText('New neighbours', { exact: false, selector: 'h1' })).toBeTruthy();
    expect(evening(p).block).toBe(4);
  });

  it('an evening that went on on another device is taken over, and an idle screen does not overtake it', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Negar', 'tulip');
    const view = mount(ctxFor(service, learning, p), <EveningRunner />);
    await screen.findByText('Turn over');
    const other = { ...newEvening(learning.today(), 60, 0, Date.now()), block: 8, ms: 59 * 60_000, answered: 4, right: 4 };
    storeEvening(p, other, Date.now() + 1000);
    service.changed();
    expect(await screen.findByText('That was your evening')).toBeTruthy();
    storeEvening(p, { ...other, ms: 61 * 60_000 }, Date.now() + 60_000);
    view.unmount();
    expect(evening(p).ms).toBe(61 * 60_000);
  });

  it('acting out a conversation: your lines in English, then the Dutch, and it is recorded once', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Negar', 'tulip');
    const u = UNITS[0]!;
    // Yesterday there was a conversation in their own words, so tonight it is a part they know.
    const tonight = learning.tonight.bind(learning);
    learning.tonight = async (id) => {
      const t = await tonight(id);
      return { ...t, st: { ...t.st, exerciseLastWall: { ...t.st.exerciseLastWall, 'talk/tk-terras': t.dayStart - 1 } } };
    };
    await learning.attempt(p, { unitId: 'u01', exercise: { id: u.dialogue.id, skill: 'listening', tags: [] }, score: 1, errorTags: [], durationMs: 1000, evaluator: 'exact' });
    storeEvening(p, { ...newEvening(learning.today(), 60, 0, Date.now()), block: 5, ms: 44 * 60_000 });
    const ctx = ctxFor(service, learning, p);
    ctx.adapters.tts.speak = async () => {};
    mount(ctx, <EveningRunner />);
    // A hard sound comes first; it can be left out.
    await screen.findByText('man and maan');
    fireEvent.click(screen.getByText('Not now'));
    fireEvent.click(await screen.findByText('Be Negar'));
    const mine = u.dialogue.lines.filter((l) => l.speaker === 'Negar').slice(0, 6);
    for (const l of mine) {
      fireEvent.click(await screen.findByText('I said it, show me', undefined, { timeout: 15_000 }));
      expect(screen.getAllByText(l.en).length).toBeGreaterThan(0);
      fireEvent.click(screen.getByText('Said it'));
    }
    fireEvent.click(await screen.findByText('Continue'));
    await waitFor(async () => expect((await service.profileState(p)).exerciseLastWall[`u01/${u.dialogue.id}-role`]).toBeGreaterThan(0));
    expect((await service.profileState(p)).attemptsBySkill.speaking).toEqual({ count: 1, scoreSum: 1 });
  }, 60_000);
});

describe('lessons', () => {
  const unit = UNITS[0]!;
  const carryOn = () => {
    const b = screen.queryByText('Carry on');
    if (b) fireEvent.click(b);
  };
  const pickAll = (qs: { correct: number }[]) => {
    const show = screen.queryByText('Show the text');
    if (show) fireEvent.click(show);
    fireEvent.click(screen.getByText('Answer questions'));
    qs.forEach((q, k) => {
      fireEvent.click(screen.getAllByRole('radio')[q.correct]!);
      const cont = screen.getByText('Continue');
      fireEvent.click(cont);
      if (k === qs.length - 1) fireEvent.click(cont); // a double click still records the step once
    });
  };

  it.each(unit.lessons.map((l) => l.id))('unit 1 %s plays through every step type and records it once', async (lessonId) => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const steps = lessonSteps(unit, lessonId);
    const ctx = ctxFor(service, learning, p);
    // Spoken at once, so a conversation does not take its time.
    Object.assign(ctx.adapters.tts, { name: 'test', speak: async () => {} });
    mount(ctx, <LessonRunner unitId={unit.id} lessonId={lessonId} />);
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
          fireEvent.click(screen.getByText('Check my text'));
          fireEvent.click(await screen.findByText('Continue'));
          break;
        }
        case 'roleplay': {
          fireEvent.click(screen.getByText('Start'));
          for (const line of unit.roleplay.script) {
            const input = await screen.findByLabelText('Your answer');
            fireEvent.change(input, { target: { value: line.expected[0] } });
            fireEvent.click(screen.getByText('Answer'));
            await waitFor(() => expect(input.isConnected).toBe(false));
          }
          fireEvent.click(await screen.findByText('Continue'));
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
        carryOn();
      }
    }
    expect(await screen.findByText('Lesson complete, unit 1.', { exact: false })).toBeTruthy();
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
    const pause = screen.queryByText('Carry on');
    if (pause) fireEvent.click(pause);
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

  it('a lesson begun when lessons were longer is finished in that form, and keeps its answers', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const long = unit.lessons.find((l) => allSteps(unit, l.id).length > lessonSteps(unit, l.id).length + 10)!;
    const before = allSteps(unit, long.id);
    savePlace(p, unit.id, long.id, { step: 20, of: before.length, scores: Array(18).fill(1), again: [], ms: 60_000, at: Date.now() });
    mount(ctxFor(service, learning, p), <LessonRunner unitId={unit.id} lessonId={long.id} />);
    expect(screen.getByText(`21 of ${before.length}`)).toBeTruthy();
    const step = before[20]!;
    expect(step.kind === 'exercise' && screen.getByText(step.exercise.prompt)).toBeTruthy();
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
    expect(screen.getByText('Now the ones you missed')).toBeTruthy();
    expect(screen.getByText('One more try')).toBeTruthy();
    await play(wrongAt, true);
    expect(await screen.findByText('Worth another look')).toBeTruthy();
    // The first answer counts in full, putting it right for half.
    expect((await service.profileState(p)).lessons[`${unit.id}/${lesson.id}`]!.bestScore).toBeLessThan(1);
  });

  it('mostly wrong: the window is half lit, and trying the missed ones again lights it', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    mount(ctxFor(service, learning, p), <LessonRunner unitId={unit.id} lessonId={lesson.id} />);
    for (let k = 0; k < steps.length; k++) {
      await play(k, false);
      await waitFor(() => expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe(pct(k + 1)));
    }
    const missed = steps.flatMap((x, k) => (x.kind === 'exercise' && x.exercise.kind !== 'shadowing' ? [k] : []));
    const round = async (right: boolean) => {
      for (const k of missed) {
        await waitFor(() => {
          const pause = screen.queryByText('Carry on');
          if (pause) fireEvent.click(pause);
          expect(screen.queryByText(steps[k]!.kind === 'exercise' ? (steps[k] as { exercise: { prompt: string } }).exercise.prompt : '')).toBeTruthy();
          expect(screen.queryByText('Continue')).toBeNull();
        });
        await play(k, right);
      }
    };
    await round(false);
    expect(await screen.findByText(/ window is half lit$/)).toBeTruthy();
    const xp = (await service.profileState(p)).xpTotal;
    expect(xp).toBeLessThan(10);
    fireEvent.click(screen.getByText(/^Try the \d+ missed ones again$/));
    await round(true);
    await screen.findByText(/Lesson complete/);
    const l = (await service.profileState(p)).lessons[`${unit.id}/${lesson.id}`]!;
    expect(l.completions).toBe(2);
    expect(l.bestScore).toBeGreaterThan(0.45);
    expect((await service.profileState(p)).xpTotal).toBeGreaterThan(xp);
  });
});

describe('your words', () => {
  it('searches in both languages and opens a word', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    mount(ctxFor(service, learning, p), <Words />);
    fireEvent.change(await screen.findByLabelText(/Search/), { target: { value: 'surname' } });
    const row = screen.getByRole('button', { name: /achternaam.*surname/ });
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByLabelText(/Search/), { target: { value: 'zzzz' } });
    expect(screen.queryByRole('button', { name: /achternaam.*surname/ })).toBeNull();
  });

  it('a starred word is listed under Saved and reviewed as a flashcard', async () => {
    const { service, learning } = await setup();
    const p = await service.createProfile('Ali', 'tulip');
    const ctx = ctxFor(service, learning, p);
    const view = mount(ctx, <Words />);
    fireEvent.change(await screen.findByLabelText(/Search/), { target: { value: 'surname' } });
    fireEvent.click(screen.getByLabelText(/^Save .*achternaam/));
    fireEvent.click(await screen.findByText('Saved 1'));
    expect(screen.getByRole('button', { name: /achternaam.*surname/ })).toBeTruthy();
    fireEvent.click(screen.getByText('Review saved words'));
    expect(ctx.go).toHaveBeenCalledWith({ name: 'saved' });
    view.unmount();
    mount(ctx, <Saved />);
    await waitFor(() => expect(document.querySelector('.headword')?.textContent).toBe('de achternaam'));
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
    fireEvent.click(await screen.findByText('Word duel'));
    fireEvent.click(screen.getByText('Play with Negar'));
    let turns = 0;
    const words: string[] = [];
    for (let guard = 0; guard < 100 && !screen.queryByText('Done'); guard++) {
      // Ali answers right, Negar types nonsense, so Ali wins.
      const turnOf = document.querySelector('.whose')?.textContent ?? '';
      const input = screen.queryByLabelText('Dutch') as HTMLInputElement | null;
      if (input && !input.disabled) {
        const hint = screen.getByText('What is this in Dutch?').parentElement!;
        const en = within(hint).getByText((_, el) => el?.className === 'big').textContent!;
        const word = UNITS.flatMap((u) => u.lexicon).find((l) => l.en === en)!;
        const right = turnOf.startsWith('Ali');
        fireEvent.change(input, { target: { value: right ? (word.article ? `${word.article} ${word.lemma}` : word.lemma) : 'qqq' } });
        fireEvent.click(screen.getByText('Check'));
        // Negar sits beside Ali and sees this answer, so the next word is another one.
        fireEvent.click(screen.getByText(/^(Ali’s turn|Negar’s turn|See the result)$/, { selector: 'button' }));
        words.push(en);
        turns++;
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    expect(turns).toBe(16);
    expect(new Set(words).size).toBeGreaterThan(14);
    expect(await screen.findByText('Ali wins!')).toBeTruthy();
    // What went wrong comes back with the right answer, for the one who missed it.
    expect(screen.queryByText('Say these once more, Ali')).toBeNull();
    expect(screen.getByText('Say these once more, Negar').nextElementSibling!.children).toHaveLength(8);
    await waitFor(async () => {
      expect((await service.profileState(ali)).coopResults).toHaveLength(1);
      expect((await service.profileState(negar)).coopResults).toHaveLength(1);
    });
    const a = (await service.profileState(ali)).coopResults[0]!;
    expect(a.score).toBeGreaterThan(a.partnerScore);
  });

  it('flashcards for two on one device: tick who knew each card, then see who can teach which', async () => {
    const { service, learning } = await setup();
    const ali = await service.createProfile('Ali', 'tulip');
    const negar = await service.createProfile('Negar', 'tulip');
    mount(ctxFor(service, learning, ali), <Coop />);
    fireEvent.click(await screen.findByText('Play with Negar'));
    for (let k = 0; k < 10; k++) {
      expect(screen.getByText(`${k + 1} / 10`)).toBeTruthy();
      fireEvent.click(screen.getByText('Turn over'));
      if (k < 6) fireEvent.click(screen.getByText('Ali knew it'));
      if (k > 4) fireEvent.click(screen.getByText('Negar knew it'));
      fireEvent.click(screen.getByText('Next'));
    }
    const listed = async (title: string) => (await screen.findByText(title)).nextElementSibling!.children.length;
    expect(await listed('Ali can explain these to Negar')).toBe(5);
    expect(await listed('Negar can explain these to Ali')).toBe(4);
    expect(await listed('You both know these')).toBe(1);
    await waitFor(async () => expect((await service.profileState(negar)).coopResults).toHaveLength(1));
  });

  it('roleplay for two on one device: both play both parts, and lines that needed help come back', async () => {
    const { service, learning } = await setup();
    const ali = await service.createProfile('Ali', 'tulip');
    const negar = await service.createProfile('Negar', 'tulip');
    mount(ctxFor(service, learning, ali), <Coop />);
    fireEvent.click(await screen.findByText('Roleplay together'));
    fireEvent.click(screen.getByText('Play with Negar'));
    const click = (t: RegExp) => fireEvent.click(screen.getByText(t, { selector: 'button' }));
    const round = (who: string, other: string, help: boolean) => {
      click(/^Begin$/);
      expect(screen.getByText(`${who} answers aloud`)).toBeTruthy();
      expect(screen.getByText(`${other} reads aloud`)).toBeTruthy();
      for (let k = 0; k < 20; k++) {
        click(help && k === 0 ? /^Help me$/ : /^I said it$/);
        if (!screen.queryByText('Next line')) break;
        click(/^Next line$/);
      }
    };
    round('Ali', 'Negar', false);
    click(/^Swap parts$/);
    round('Negar', 'Ali', true);
    click(/^Finish$/);
    expect(await screen.findByText('You both played both parts!')).toBeTruthy();
    expect(screen.getByText('Say these once more, Negar').nextElementSibling!.children).toHaveLength(1);
    await waitFor(async () => expect((await service.profileState(negar)).coopResults).toHaveLength(1));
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
    fireEvent.click(await a.findByText('Word duel'));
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
