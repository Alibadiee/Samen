import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { XP } from '../../app/learning';
import { GRAMMAR_TAGS } from '../../content/taxonomy';
import { BLOCK_NAMES, blockEnds, blockOf, blocksOf, fits, grownTonight, itemsFor, mustLeave, newEvening, nextBlock, roleId, tenMore, totalMinutes, workFor, type Evening, type Item } from '../../learn/evening';
import { STEP_SECONDS } from '../../learn/lesson';
import { MissionCard } from '../components/MissionCard';
import { PHRASE_UNIT } from '../../content/phrases';
import type { LexemeEntry } from '../../content/schema';
import { CHAPTERS, type Chapter } from '../../content/book';
import { chapterTonight, nextChapter } from '../../learn/chapters';
import { earsById } from '../../learn/sounds';
import { LADDERS } from '../../content/gym';
import { TALKS } from '../../content/talks';
import { lemmaLabel } from '../../content/spoken';
import { lexemeForCard, lexemeOf } from '../../learn/planner';
import { alike, choiceFor, mixUps } from '../../learn/forms';
import { parseCardId } from '../../learn/srs';
import { STRENGTH } from '../../learn/strength';
import { Lemma } from '../components/Lemma';
import { Listen } from '../components/bits';
import { Pic } from '../components/Pic';
import { Star } from '../components/Star';
import { useApp } from '../context';
import { loadEvening, openLesson, storeEvening } from '../lessonPlace';
import { ChoiceCard } from '../players/ChoiceCard';
import { Deck } from '../players/Deck';
import { ExercisePlayer, type ExerciseOutcome } from '../players/ExercisePlayer';
import { EarsPlayer } from '../players/EarsPlayer';
import { LadderPlayer } from '../players/LadderPlayer';
import { MatchBoard } from '../players/MatchBoard';
import { RolePart } from '../players/RolePart';
import { ChapterPlayer } from '../players/ChapterPlayer';
import { TalkPlayer } from '../players/TalkPlayer';
import { WordCard } from '../players/WordCard';
import { playSound } from '../sound';
import { Arrival } from '../street/Finish';
import { usePracticeTime } from '../usePracticeTime';
import { StoryPlayer } from '../players/StoryPlayer';
import { nextStory } from '../watched';
import { useLive } from '../useService';
import { LessonTalk } from '../players/LessonTalk';
import { LessonRunner } from './LessonRunner';
import { PlayAfter } from './PlayAfter';

const MIN = 60_000;
/** Usual time for a chapter with its questions. */
const CHAPTER_MS = 4 * MIN;

/** The whole evening as one line: a stretch for each block, filling as the time goes. */
export function EveningTop({ e, onStop }: { e: Evening; onStop: () => void }) {
  const blocks = blocksOf(e);
  const total = totalMinutes(e);
  const gone = Math.min(total, Math.floor(e.ms / MIN));
  const now = blockOf(e);
  return (
    <div className="runner-top evening-top">
      <button type="button" onClick={onStop}>
        Stop
      </button>
      <div className="stretches" role="progressbar" aria-label="Your evening" aria-valuemin={0} aria-valuemax={total} aria-valuenow={gone} aria-valuetext={`${gone} of ${total} minutes, ${BLOCK_NAMES[now.kind]}`}>
        {blocks.map((b, i) => {
          if (!b.minutes) return null;
          const from = blockEnds(e, i) - b.minutes * MIN;
          // What an earlier block left over is used by the next one, so the line simply follows the clock.
          const part = Math.max(0, Math.min(1, (e.ms - from) / (b.minutes * MIN)));
          return (
            <span key={b.kind} style={{ flex: b.minutes }}>
              <span style={{ width: `${part * 100}%` }} />
            </span>
          );
        })}
      </div>
      <span className="count small muted">
        {gone} of {total} min
      </span>
    </div>
  );
}

type View = { kind: 'loading' } | { kind: 'break' } | { kind: 'wrap' } | { kind: 'lesson'; unitId: string; lessonId: string; n: number } | { kind: 'chapter'; chapter: Chapter } | { kind: 'items'; items: Item[]; i: number };

/** The evening from the first word to the last: one screen that carries on by itself until the time is up. */
export function EveningRunner() {
  const { learning, profileId, go, service } = useApp();
  const ev = useRef<Evening | null>(null);
  const [shown, setShown] = useState<Evening | null>(null);
  const [view, setView] = useState<View>({ kind: 'loading' });
  const alive = useRef(true);
  /** Stamp of what this screen kept last, and whether time went by since. */
  const kept = useRef(0);
  const sinceKept = useRef(0);

  const update = useCallback(
    (change: Partial<Evening>, show = true) => {
      if (!ev.current) return;
      ev.current = { ...ev.current, ...change };
      kept.current = storeEvening(profileId, ev.current);
      sinceKept.current = 0;
      if (show) setShown(ev.current);
    },
    [profileId],
  );

  // XP for words and questions is added up in the evening itself, so it survives a locked phone, and written now and then.
  const bank = useCallback(async () => {
    const due = ev.current?.owed ?? 0;
    if (!due) return;
    update({ owed: 0 }, false);
    await learning.awardXp(profileId, due, 'Evening practice');
  }, [learning, profileId, update]);
  useEffect(() => {
    alive.current = true;
    // Only when something happened here: a screen left open must not overtake the evening going on on another device.
    const keep = () => sinceKept.current > 0 && update({}, false);
    const onHide = () => document.visibilityState === 'hidden' && keep();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      alive.current = false;
      document.removeEventListener('visibilitychange', onHide);
      keep();
      void bank();
    };
  }, [bank, update]);

  const lessons = useRef(0);
  const notReading = useRef(false);
  /** Show what the current block has to do; a block with nothing to do is passed over. */
  const open = useCallback(async () => {
    for (;;) {
      const e = ev.current!;
      const { kind } = blockOf(e);
      if (kind === 'wrap') {
        await bank();
        if (!alive.current) return;
        if (!e.done) playSound('done');
        update({ done: true });
        setView({ kind: 'wrap' });
        service.nudge(true);
        return;
      }
      if (kind === 'break') return setView({ kind: 'break' });
      const t = await learning.tonight(profileId);
      if (!alive.current) return;
      // The second half of a long evening begins with the book.
      const chapter = kind === 'more' && !notReading.current ? chapterTonight(t) : undefined;
      if (chapter && !mustLeave(e, 'part', CHAPTER_MS)) return setView({ kind: 'chapter', chapter });
      const w = kind === 'lesson' || kind === 'more' || kind === 'extra' ? workFor(t, e.lessons.length) : undefined;
      if (w) {
        const { steps, place } = openLesson(profileId, w.unit, w.lessonId);
        const first = steps[place?.step ?? 0];
        if (!mustLeave(e, 'part', first ? STEP_SECONDS[first.kind] * 1000 : 0)) return setView({ kind: 'lesson', unitId: w.unit.id, lessonId: w.lessonId, n: lessons.current++ });
      } else {
        const items = itemsFor(kind, t, e).filter((i) => fits(i, e));
        if (items.length && !mustLeave(e, 'part')) return setView({ kind: 'items', items, i: 0 });
      }
      update({ block: nextBlock(ev.current!) });
    }
  }, [bank, learning, profileId, service, update]);

  // A second press while the next task is being fetched must not skip a block.
  const moving = useRef(false);
  const move = async (toNext: boolean) => {
    if (moving.current) return;
    moving.current = true;
    try {
      if (toNext) update({ block: nextBlock(ev.current!) });
      await bank();
      await open();
    } finally {
      moving.current = false;
    }
  };
  const leaveBlock = () => move(true);

  useEffect(() => {
    let on = true;
    void (async () => {
      const now = Date.now();
      const day = learning.today();
      const st = await service.profileState(profileId);
      if (!on) return;
      const found = loadEvening(profileId, day, now);
      kept.current = found?.at ?? 0;
      ev.current = found ?? newEvening(day, st.settings.dailyGoalMinutes, st.xpTotal, now);
      setShown(ev.current);
      await open();
    })();
    return () => {
      on = false;
    };
  }, [learning, open, profileId, service]);

  // The evening went on on another device and came in with a sync: carry on from there.
  useEffect(
    () => {
      const stop = service.subscribe(() => {
        const e = loadEvening(profileId, learning.today(), Date.now());
        if (!ev.current || !e || e.at <= kept.current) return;
        kept.current = e.at;
        sinceKept.current = 0;
        ev.current = e;
        setShown(e);
        void open();
      });
      return () => void stop();
    },
    [learning, open, profileId, service],
  );

  usePracticeTime((ms) => {
    const e = ev.current;
    if (!e || e.done) return;
    ev.current = { ...e, ms: e.ms + ms };
    sinceKept.current += ms;
    if (sinceKept.current >= 5_000) update({});
  });

  if (!shown || view.kind === 'loading') return <p>Getting your evening ready…</p>;
  const stop = () => go({ name: 'home' });
  const top = <EveningTop e={shown} onStop={stop} />;
  const kind = blockOf(shown).kind;

  if (view.kind === 'wrap')
    return (
      <Wrap
        e={shown}
        onMore={() => {
          update(tenMore(ev.current!));
          void move(false);
        }}
      />
    );
  if (view.kind === 'break') return <Break top={top} onDone={() => void leaveBlock()} />;
  if (view.kind === 'chapter') {
    const on = (xp: number) => {
      update({ owed: ev.current!.owed + xp });
      void move(mustLeave(ev.current!, 'part'));
    };
    return (
      <section className="stack runner">
        {top}
        <ChapterPlayer
          key={view.chapter.id}
          chapter={view.chapter}
          inEvening
          onClose={() => {
            notReading.current = true;
            on(0);
          }}
          onDone={on}
        />
      </section>
    );
  }
  if (view.kind === 'lesson')
    return (
      <LessonRunner
        key={`${view.unitId}/${view.lessonId}/${view.n}`}
        unitId={view.unitId}
        lessonId={view.lessonId}
        evening={{
          top,
          leave: (at, nextMs) => mustLeave(ev.current!, at, nextMs),
          onStep: ({ id, ok }) => {
            const e = ev.current!;
            update({ answered: e.answered + 1, right: e.right + (ok ? 1 : 0), misses: ok ? e.misses : [...e.misses.filter((x) => x !== id), id].slice(-40) });
          },
          onFixed: (id) => update({ misses: ev.current!.misses.filter((x) => x !== id) }),
          onFinished: (id) => update({ lessons: [...ev.current!.lessons.filter((x) => x !== id), id] }),
          onLeave: () => void leaveBlock(),
          onCarryOn: () => void move(mustLeave(ev.current!, 'part')),
        }}
      />
    );

  const { items, i } = view;
  const item = items[i]!;
  const next = async (ok: boolean, extra?: { xp?: number; again?: Item; miss?: string; fixed?: string; uncounted?: boolean }) => {
    const e = ev.current!;
    let misses = e.misses;
    if (extra?.miss) misses = [...misses.filter((x) => x !== extra.miss), extra.miss].slice(-40);
    if (extra?.fixed) misses = misses.filter((x) => x !== extra.fixed);
    update({
      misses,
      owed: e.owed + (extra?.xp ?? 0),
      ...(!extra?.uncounted && { answered: e.answered + 1, right: e.right + (ok ? 1 : 0) }),
    });
    const all = extra?.again ? [...items, extra.again] : items;
    const to = all.findIndex((x, k) => k > i && fits(x, ev.current!));
    if (to < 0 || mustLeave(ev.current!, 'part')) return leaveBlock();
    setView({ kind: 'items', items: all, i: to });
    globalThis.scrollTo?.({ top: 0 });
  };

  const label =
    item.kind === 'deck' && item.trouble ? 'Words that keep slipping away' : item.kind === 'deck' ? (item.words[0]!.startsWith(`w:${PHRASE_UNIT}:`) ? 'Phrases for real conversations' : '') : item.kind === 'recall' ? 'From an earlier evening' : item.kind === 'exercise' && item.fixes ? 'You missed this one earlier' : item.kind === 'exercise' && item.tag ? GRAMMAR_TAGS[item.tag] : item.kind === 'card' ? (item.again ? 'Once more' : 'Review') : kind === 'lesson' || kind === 'more' || kind === 'extra' ? 'A mix of what you know' : '';
  return (
    <section className="stack runner">
      {top}
      <div className="between runner-title">
        <h1>
          {kind === 'lesson' || kind === 'more' || kind === 'extra' ? 'Practice' : BLOCK_NAMES[kind]} <span className="muted small">{label}</span>
        </h1>
        {kind === 'warm' && item.kind === 'card' && !item.again && <span className="small muted">{plural(items.slice(i).filter((x) => x.kind === 'card' && !x.again).length, 'word')} to go</span>}
      </div>
      <div key={i} className="step">
        <ItemView
          item={item}
          next={next}
          onMet={(id) => {
            const e = ev.current!;
            update({ owed: e.owed + XP.reviewCorrect, ...(!e.words.includes(id) && { words: [...e.words, id] }) });
          }}
        />
      </div>
    </section>
  );
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

type Next = (ok: boolean, extra?: { xp?: number; again?: Item; miss?: string; fixed?: string; uncounted?: boolean }) => Promise<void>;

function ItemView({ item, next, onMet }: { item: Item; next: Next; /** A new word or phrase was passed. */ onMet: (id: string) => void }) {
  const { learning, profileId, adapters } = useApp();
  // Each task is recorded once, however often its button is pressed.
  const taken = useRef(false);
  const saving = useRef(Promise.resolve());
  const once = async (record: () => Promise<void>, then: () => Promise<void>) => {
    if (taken.current) return;
    taken.current = true;
    await record();
    await then();
  };
  const skip = (
    <button type="button" onClick={() => void next(false, { uncounted: true })}>
      Skip (not found)
    </button>
  );
  if (item.kind === 'exercise') {
    const unit = learning.unit(item.unitId);
    const id = `${item.unitId}/${item.exercise.id}`;
    return (
      <ExercisePlayer
        exercise={item.exercise}
        level={unit.level}
        grammar={unit.grammar.find((g) => item.exercise.tags.includes(g.tag))}
        onDone={(o: ExerciseOutcome) =>
          void once(
            () => learning.attempt(profileId, { unitId: item.unitId, exercise: item.exercise, score: o.score, errorTags: o.errorTags, durationMs: o.durationMs, evaluator: o.evaluator }),
            () => next(o.correct, { xp: XP.attempt(o.score), ...(o.correct ? { fixed: item.fixes ?? id } : item.exercise.kind !== 'shadowing' && !item.fixes && { miss: id }) }),
          )
        }
      />
    );
  }
  if (item.kind === 'role') {
    const unit = learning.unit(item.unitId);
    return (
      <RolePart
        d={unit.dialogue}
        onDone={(o) =>
          void once(
            async () => {
              if (o) await learning.attempt(profileId, { unitId: unit.id, exercise: { id: roleId(unit), skill: 'speaking', tags: [] }, score: o.score, errorTags: [], durationMs: o.durationMs, evaluator: 'self' });
            },
            () => (o ? next(o.score >= 0.5, { xp: 4 }) : next(false, { uncounted: true })),
          )
        }
      />
    );
  }
  if (item.kind === 'play') {
    const unit = learning.unit(item.unitId);
    return (
      <LessonTalk
        unit={unit}
        onSkip={() => void next(false, { uncounted: true })}
        onDone={(o) =>
          void once(
            () => learning.attempt(profileId, { unitId: unit.id, exercise: { id: unit.roleplay.id, skill: 'speaking', tags: [] }, score: o.score, errorTags: [], durationMs: o.durationMs, evaluator: 'rule' }),
            () => next(true, { xp: 4 }),
          )
        }
      />
    );
  }
  if (item.kind === 'talk') {
    const talk = TALKS.find((t) => t.id === item.talkId)!;
    // It writes itself down, also when the learner stops after the last word.
    return <TalkPlayer talk={talk} inEvening onSkip={() => void next(false, { uncounted: true })} onDone={(xp) => void once(async () => {}, () => next(true, { xp }))} />;
  }
  if (item.kind === 'sound') {
    const lesson = earsById(item.soundId)!;
    return <EarsPlayer lesson={lesson} inEvening onClose={() => void next(false, { uncounted: true })} onDone={(xp) => void once(async () => {}, () => next(true, { xp }))} />;
  }
  if (item.kind === 'gym') {
    const ladder = LADDERS.find((l) => l.id === item.ladderId)!;
    return <LadderPlayer ladder={ladder} inEvening onClose={() => void next(false, { uncounted: true })} onDone={(xp, score) => void once(async () => {}, () => next(score >= 0.5, { xp }))} />;
  }
  if (item.kind === 'deck') {
    const cards = item.words.flatMap((id) => {
      const lexeme = lexemeOf(learning.units, id)?.lexeme;
      return lexeme ? [{ id, lexeme }] : [];
    });
    if (!cards.length) return skip;
    return (
      <Deck
        cards={cards}
        badge={(l) => (item.trouble ? 'Look at this one again' : l.pos === 'phrase' ? 'New phrase' : 'New word')}
        {...(item.trouble && { note: (l: LexemeEntry) => <MixUps l={l} /> })}
        onPassed={(id, again, ms) => {
          if (item.trouble) return;
          onMet(id);
          // Meeting a word is its first review: it is asked again tomorrow, sooner when it had to be shown twice.
          saving.current = saving.current.then(() => learning.review(profileId, `${id}:r`, again ? 2 : 3, ms));
        }}
        onDone={() => void once(() => saving.current, () => next(true, { uncounted: true }))}
      />
    );
  }
  if (item.kind === 'match') {
    const words = item.words.flatMap((id) => lexemeOf(learning.units, id)?.lexeme ?? []);
    const clear = words.filter((w, i) => !words.slice(0, i).some((x) => alike(x, w)));
    if (clear.length < 2) return skip;
    return <MatchBoard title="Put them together" words={clear} onDone={() => void once(async () => {}, () => next(true, { uncounted: true }))} />;
  }
  const cardId = item.kind === 'card' ? item.cardId : `${item.word}:p`;
  const found = lexemeForCard(learning.units, cardId);
  const ref = parseCardId(cardId);
  if (!found || !ref) return skip;
  const onRated = (g: 1 | 2 | 3 | 4, ms: number) => {
    // A word asked for the first time is never "easy" yet.
    const rating = item.kind === 'recall' && g === 4 ? 3 : g;
    const again = g === 1 && !(item.kind === 'card' && item.again);
    void once(() => learning.review(profileId, cardId, rating, ms), () => next(g >= 3, { xp: g >= 3 ? XP.reviewCorrect : 0, ...(again && { again: { kind: 'card', cardId, again: true } }) }));
  };
  // A word that was just missed comes as the plain card, to be remembered without help.
  const choice = item.kind === 'card' && (item.again || item.trouble) ? undefined : choiceFor(learning.units, cardId, found.lexeme, item.kind === 'card' ? (item.reviews ?? 0) : 0, adapters.tts.available({ text: lemmaLabel(found.lexeme) }));
  if (choice) return <ChoiceCard id={cardId.slice(0, -2)} lexeme={found.lexeme} choice={choice} onRated={onRated} />;
  return <WordCard id={cardId.slice(0, -2)} lexeme={found.lexeme} direction={ref.direction} onRated={onRated} />;
}

/** The words a trouble word is easily taken for, side by side with it. */
function MixUps({ l }: { l: LexemeEntry }) {
  const { learning, profileId } = useApp();
  const st = useLive((s) => s.profileState(profileId), [profileId]);
  const close = useMemo(() => (st ? mixUps(learning.units.flatMap((u) => u.lexicon.filter((x) => st.reviewsByCard[`w:${u.id}:${x.id}:r`]?.length)), l) : []), [st, learning, l]);
  if (!close.length) return null;
  return (
    <p className="mix-ups">
      Not the same as{' '}
      {close.map((x, i) => (
        <span key={x.id}>
          {i > 0 && ' or '}
          <strong lang="nl">{lemmaLabel(x)}</strong> ({x.en})
        </span>
      ))}
    </p>
  );
}

const PAUSES = ['Stand up and stretch.', 'Get a glass of water.', 'Look out of the window for a moment.', 'Tell each other one new word.'];

function Break({ top, onDone }: { top: ReactNode; onDone: () => void }) {
  const { profileId } = useApp();
  const [story] = useState(() => nextStory(profileId));
  const [watching, setWatching] = useState(false);
  const [tip] = useState(() => PAUSES[new Date().getDate() % PAUSES.length]);
  const [left, setLeft] = useState(120);
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  if (watching) return <StoryPlayer story={story} onClose={() => setWatching(false)} onDone={onDone} doneLabel="Carry on" />;
  return (
    <section className="stack runner">
      {top}
      <div className="card play">
        <div className="play-body stack center pause">
          <h1>Two minutes off</h1>
          <p className="big">{tip}</p>
          <p className="clock" role="timer">
            {left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'Ready when you are'}
          </p>
        </div>
        <div className="dock">
          <div className="dock-actions">
            <button type="button" onClick={() => setWatching(true)}>
              Watch a little story
            </button>
            <button type="button" className="primary" autoFocus onClick={onDone}>
              Carry on
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The end of the evening: what it brought, and a choice between stopping and ten minutes more. */
function Wrap({ e, onMore }: { e: Evening; onMore: () => void }) {
  const { learning, profileId, go } = useApp();
  const tonight = useLive(() => learning.tonight(profileId), [profileId]);
  const grown = useMemo(() => (tonight ? grownTonight(tonight) : []), [tonight]);
  if (!tonight) return <p>Loading…</p>;
  const { st } = tonight;
  const chapter = nextChapter(st);
  const words = e.words.flatMap((id) => {
    const l = lexemeOf(learning.units, id)?.lexeme;
    const missed = ['r', 'p'].some((d) => st.reviewsByCard[`${id}:${d}`]?.some((r) => r.rating === 1));
    return l ? [{ id, l, missed }] : [];
  });
  return (
    <section className="finish midway">
      <div className="finish-top">
        <h1>That was your evening</h1>
        <p>{e.lessons.length ? `${plural(e.lessons.length, 'lesson')} finished. ` : ''}Tomorrow starts with the words you met tonight.</p>
      </div>
      <Arrival />
      <div className="finish-facts">
        <div>
          <strong>{Math.max(1, Math.round(e.ms / MIN))}</strong>
          <span>minutes</span>
        </div>
        {e.answered > 0 && (
          <div>
            <strong>{e.right}</strong>
            <span>right answers</span>
          </div>
        )}
        <div>
          <strong>+{Math.max(0, st.xpTotal - e.startXp)}</strong>
          <span>XP</span>
        </div>
      </div>
      <div className="row middle">
        <button type="button" className="primary big" autoFocus onClick={() => go({ name: 'home' })}>
          Done for tonight
        </button>
        <button type="button" className="big" onClick={onMore}>
          Ten more minutes
        </button>
      </div>
      {grown.length > 0 && (
        <div className="misses">
          <h2>{plural(grown.length, 'word')} got stronger tonight</h2>
          <ul className="grown">
            {grown.slice(0, 12).map(({ id, to }) => {
              const l = lexemeOf(learning.units, id)?.lexeme;
              return (
                l && (
                  <li key={id} className={to}>
                    <Pic l={l} /> <Lemma l={l} /> <span className="small muted">{STRENGTH[to].toLowerCase()}</span>
                  </li>
                )
              );
            })}
            {grown.length > 12 && <li className="muted">and {grown.length - 12} more</li>}
          </ul>
        </div>
      )}
      <MissionCard st={st} dayStart={tonight.dayStart} tomorrow />
      <PlayAfter />
      {chapter && (
        <div className="card soft between together">
          <div>
            <strong>Something to read in bed?</strong>
            <p className="small muted">
              Chapter {CHAPTERS.indexOf(chapter) + 1}: <span lang="nl">{chapter.title}</span>
            </p>
          </div>
          <button type="button" onClick={() => go({ name: 'book', id: chapter.id })}>
            Read the chapter
          </button>
        </div>
      )}
      {words.length > 0 && (
        <div className="misses">
          <h2>New tonight</h2>
          <ul className="met-words">
            {words
              .sort((a, b) => Number(b.missed) - Number(a.missed))
              .map(({ id, l, missed }) => (
                <li key={id}>
                  <Star id={id} label={lemmaLabel(l)} />
                  <Pic l={l} />
                  <strong>
                    <Listen text={lemmaLabel(l)} /> <Lemma l={l} />
                  </strong>
                  <span className="muted">{l.en}</span>
                  {missed && <span className="small">will come back soon</span>}
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}
