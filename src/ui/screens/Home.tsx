import { useEffect, useState } from 'react';
import { GRAMMAR_TAGS } from '../../content/taxonomy';
import { questionOf, treatOf } from '../../content/together';
import { localDay } from '../../core/days';
import { coupleStreak, profileStreak } from '../../core/fold';
import { COOP_INFO } from '../../learn/coop';
import { LONG_FROM, newEvening, outline, QUICK_MINUTES, resize, roomForNew, tenMore, totalMinutes } from '../../learn/evening';
import { currentLesson, decorations, houses, weekEvenings, weekGoal } from '../../learn/street';
import { Listen } from '../components/bits';
import { Fridge } from '../components/Fridge';
import { MissionCard } from '../components/MissionCard';
import { Pic } from '../components/Pic';
import { HomeScreenTip } from '../components/HomeScreenTip';
import { loadEvening, openLesson, storeEvening, takeOwed } from '../lessonPlace';
import { useApp } from '../context';
import { House, isWinter, Rider, riderLook, Scene, timeOfDay, Tree } from '../street/Scene';
import { Week } from '../street/Week';
import { useFriends } from '../useFriends';
import { useOpenGame } from '../useOpenGame';
import { useLive } from '../useService';
import { ConflictCenter } from './ConflictCenter';
import { CHAPTERS, BOOK } from '../../content/book';
import { chapterTonight, nextChapter } from '../../learn/chapters';
import { earsFor } from '../../learn/sounds';
import { SOUNDS } from '../../content/sounds';
import { ladderFor } from '../../learn/gym';
import { talkFor } from '../../learn/talk';
import { nextStory } from '../watched';
import { ChapterPicture } from './BookScreen';
import { LadderPicture } from './Gym';
import { MouthPicture } from './Sounds';
import { PocketAudio } from '../players/PocketPlayer';
import { EarsPicture, StoryPicture } from './Stories';
import { TalkPicture } from './Talks';
import { savedLabel, statusLabel } from './SyncSettings';

const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Tonight: one picture of where you are, one button to begin. */
export function Home() {
  const { adapters, learning, profileId, go, service, onSignIn } = useApp();
  const [now] = useState(() => new Date());
  const [story] = useState(() => nextStory(profileId));
  const tz = -now.getTimezoneOffset();
  const today = localDay(now.getTime(), tz);
  useEffect(() => void learning.awardXp(profileId, takeOwed(profileId), 'Evening practice'), [learning, profileId]);
  const [heard, setHeard] = useState('');
  const [minutes, setMinutes] = useState<number | null>(null);
  const data = useLive(
    async (s) => {
      const state = await s.profileState(profileId);
      return { state, partner: await s.partnerState(profileId), tonight: await learning.tonight(profileId) };
    },
    [profileId],
  );
  const open = useOpenGame(profileId, 15_000, !service.account);
  const { games } = useFriends(15_000);
  const waiting = games.find((g) => !g.hosting && !g.mine?.done);
  if (!data) return <p>Loading…</p>;
  const { state, partner, tonight } = data;
  const goal = state.settings.dailyGoalMinutes;
  const evening = loadEvening(profileId, today, now.getTime());
  const length = minutes ?? evening?.minutes ?? goal;
  const plan = outline(tonight, length);
  const lengths = [...new Set([QUICK_MINUTES, 20, 30, 45, 60, length])].sort((a, b) => a - b);
  const quick = length === QUICK_MINUTES;
  /** The length is remembered for the next evenings too, but a quick one is only for tonight. */
  const choose = (m: number) => {
    setMinutes(m);
    if (evening && !evening.done) storeEvening(profileId, resize(evening, m));
    // Two devices can disagree about it; the question about that is on this screen already, and tonight goes on with this length.
    if (m !== QUICK_MINUTES) service.changeSetting(profileId, 'dailyGoalMinutes', m).catch(() => {});
  };
  const begin = () => {
    storeEvening(profileId, evening ? (evening.done ? tenMore(evening) : evening) : newEvening(today, length, state.xpTotal, now.getTime()));
    go({ name: 'session' });
  };
  const lesson = currentLesson(learning.units, state);
  const street = houses(learning.units, state, partner);
  const at = lesson ? lesson.unit.number - 1 : street.length - 1;
  const house = street[at]!;
  const partnerAt = partner ? houses(learning.units, partner).findIndex((h) => h.current) : -1;
  // Five houses with the current one fourth, so there is always something finished and something to come.
  const from = Math.min(Math.max(0, at - 3), street.length - 5);
  const view = street.slice(from, from + 5);
  const left = house.lessons - house.lit;
  const headline = !lesson ? 'Every house on the street is lit' : house.lit === 0 ? `House ${house.number} is ready to build` : `${NUMBER[left] ?? left} ${left === 1 ? 'window' : 'windows'} left on this house`;

  const mineStreak = profileStreak(state, today);
  const together = partner ? coupleStreak(state, partner, today) : null;
  const fresh = !state.placement && state.xpTotal === 0 && Object.keys(state.reviewsByCard).length === 0;
  const minutesToday = Math.round(Math.max(state.minutesByDay[today] ?? 0, evening ? evening.ms / 60_000 : 0));
  const learners = partner ? [state, partner] : [state];
  const evenings = weekEvenings(learners, today);
  const target = weekGoal(learners.length);
  const treat = treatOf(today);
  const question = questionOf(today);
  const winter = isWinter(now);
  const begun = lesson ? openLesson(profileId, lesson.unit, lesson.lesson.id) : null;
  const place = begun?.place;
  const steps = begun?.steps.length ?? 0;

  const { work, parts } = plan;
  const level = lesson?.unit.level ?? 'B1';
  const ladder = ladderFor(state, level, tonight.weak)!;
  const sound = earsFor(state, level) ?? SOUNDS[0]!;
  const bookmark = nextChapter(state);
  const reading = length >= LONG_FROM && chapterTonight(tonight);
  const talk = plan.talk ?? talkFor(state, level)!;
  const ride = [
    { title: 'Warm up', what: plan.reviews ? `${plural(plan.reviews, 'word')} to review` : 'Nothing to review yet', min: parts.warm },
    { title: 'New words', what: plan.words || plan.phrases ? [plan.words && plural(plan.words, 'new word'), plan.phrases && plural(plan.phrases, 'phrase')].filter(Boolean).join(', ') : roomForNew(tonight, length) < 1 ? 'First the words that are waiting' : 'You had them all today', min: parts.words },
    { title: 'Lesson', what: !work ? 'A mix of what you know' : work.lessonId === 'test' ? `Test of unit ${work.unit.number}` : work.lesson!.title, min: parts.lesson },
    { title: 'Speak', what: plan.talk ? `A conversation: ${plan.talk.titleEn.toLowerCase()}` : plan.role ? 'Act out a conversation' : 'Say it aloud', min: parts.speak },
    { title: 'Fix mistakes', what: plan.weak.length ? plan.weak.map((w) => GRAMMAR_TAGS[w]).join(', ') : 'What goes wrong tonight', min: parts.fix },
  ];
  if (reading) ride[2]!.what += `, then chapter ${CHAPTERS.indexOf(reading) + 1} of the book`;
  const gone = evening ? Math.round(evening.ms / 60_000) : 0;
  const startLabel = !evening ? quick ? 'Start ten quick minutes' : length === 60 ? 'Start tonight’s hour' : `Start tonight’s ${length} minutes` : evening.done ? 'Ten more minutes' : 'Carry on with tonight';

  return (
    <>
      <header className="hero" data-time={timeOfDay(now)}>
        <Scene
          width={1280}
          height={460}
          now={now}
          align={at < 2 ? 'xMidYMax slice' : 'xMaxYMax slice'}
          className="hero-art"
          decor={decorations(state).earned}
          front={
            <>
              {partnerAt >= from && partnerAt < from + 5 && <Rider x={530 + (partnerAt - from) * 146 + (partnerAt === at ? 74 : 40)} y={360} look={riderLook(partner!.settings.displayName, true)} />}
              <Rider x={530 + (at - from) * 146 + (partnerAt === at ? -22 : 40)} y={360} look={riderLook(state.settings.displayName, false)} />
            </>
          }
        >
          <Tree x={486} y={350} winter={winter} scale={0.95} />
          {view.map((h, i) => (
            <House key={h.unitId} h={h} x={530 + i * 146} base={350} w={132} snow={winter} />
          ))}
        </Scene>
        <div className="hero-text">
          <h1 className="hello">Hoi {state.settings.displayName}!</h1>
          <p className="headline">{fresh ? 'Your street starts here' : headline}</p>
          <p>{fresh ? 'Each lesson lights a window. Seven lessons light a house, and 32 houses take you to B1.' : lesson ? `Unit ${lesson.unit.number}, ${lesson.unit.title}. Next up: ${lesson.lesson.title}.` : 'Reviews keep your Dutch strong from here.'}</p>
          <button type="button" className="primary big" onClick={begin}>
            {startLabel}
          </button>
          {evening && <p className="small">{evening.done ? `You practised ${gone} minutes tonight. Mooi!` : `${gone} of ${totalMinutes(evening)} minutes done.`}</p>}
        </div>
      </header>

      <section className="stack below-hero">
        {open && (
          <div className="card soft between" role="status">
            <strong>
              {open.hostName} started a game: {COOP_INFO[open.mode].title}
            </strong>
            <button type="button" className="primary" onClick={() => go({ name: 'coop', join: open.code })}>
              Join {open.hostName}
            </button>
          </div>
        )}
        {waiting && (
          <div className="card soft between" role="status">
            <strong>
              {waiting.friendName} wants to play {COOP_INFO[waiting.meta.mode].title}
            </strong>
            <button type="button" className="primary" onClick={() => go({ name: 'coop', join: waiting.id })}>
              Join {waiting.friendName}
            </button>
          </div>
        )}
        {state.conflicts.length > 0 && <ConflictCenter profileId={profileId} conflicts={state.conflicts} />}
        {fresh && (
          <div className="start">
            <button type="button" className="way" onClick={() => go({ name: 'lesson', unitId: lesson!.unit.id, lessonId: lesson!.lesson.id })}>
              <strong>Start at the first house</strong>
              <span>Meet your new neighbours. Good if you know a little Dutch or none.</span>
            </button>
            <button type="button" className="way" onClick={() => go({ name: 'placement' })}>
              <strong>Find my house</strong>
              <span>A 4-minute check, or choose it yourself. You skip what you already know.</span>
            </button>
          </div>
        )}
        {!state.placement && !fresh && street.every((h) => h.done < h.lessons) && (
          <div className="card soft between">
            <div>
              <strong>Find your starting point</strong>
              <p className="small">Too easy or too hard? A 4-minute check, or choose the house yourself. Nothing you did is lost.</p>
            </div>
            <button type="button" onClick={() => go({ name: 'placement' })}>
              Find my house
            </button>
          </div>
        )}

        <div className="between">
          <h2>Tonight’s ride</h2>
          <div className="row chips-length" role="group" aria-label="Session length">
            {lengths.map((m) => (
              <button
                type="button"
                key={m}
                className="chip"
                aria-pressed={length === m}
                onClick={() => choose(m)}
              >
                {m} min
              </button>
            ))}
          </div>
        </div>
        <ol className="ride">
          {(quick ? ride.filter((r) => r.title !== 'Lesson' && r.title !== 'Speak') : ride).map((r) => (
            <li key={r.title}>
              <strong>{r.title}</strong>
              <span>{r.what}</span>
              {r.min > 0 && <span className="time">{r.min} min</span>}
            </li>
          ))}
        </ol>
        {quick && <p className="muted">For a busy night: the words that are due and a few new ones. Your street and your row of days stay alive, and tomorrow has its usual length.</p>}
        <div className="row">
          {lesson && (
            <button type="button" className="ghost" onClick={() => go({ name: 'lesson', unitId: lesson.unit.id, lessonId: lesson.lesson.id })}>
              {place ? `Carry on with ${lesson.lesson.title}, step ${Math.min(place.step + 1, steps)} of ${steps}` : 'Go straight to the lesson'}
            </button>
          )}
          {tonight.leeches.length > 0 && (
            <button type="button" className="ghost" onClick={() => go({ name: 'trouble' })}>
              Practise {plural(tonight.leeches.length, 'trouble word')}
            </button>
          )}
        </div>

        <div className="us">
          <div>
            <h2>This week</h2>
            <p>{evenings >= target ? `You reached ${target} evenings${partner ? ' between you' : ''}. Mooi!` : `${evenings} of ${target} evenings${partner ? ' between you' : ''}.`}</p>
            <Week learners={learners} today={today} />
            <div className={`treat${evenings >= target ? ' earned' : ''}`}>
              <Pic l={treat} />
              {evenings >= target ? (
                <p>
                  <strong>You earned {treat.name}.</strong> Say it in Dutch: <span lang="nl">{treat.nl}</span> <Listen text={treat.nl} />
                </p>
              ) : (
                <p>
                  {plural(target - evenings, 'more evening')}, and it is time for <strong>{treat.name}</strong>.
                </p>
              )}
            </div>
          </div>
          <div>
            <h2>{together ? 'The two of you' : 'Your streak'}</h2>
            <p>
              {together && together.current > 0 && <>{plural(together.current, 'day')} in a row together. </>}
              You: {plural(mineStreak.current, 'day')} in a row{mineStreak.frozenDays.length > 0 && `, ${plural(mineStreak.frozenDays.length, 'rest day')} covered`}.
              {!mineStreak.practisedToday && mineStreak.current > 0 && ' Practise tonight to keep it.'}
            </p>
            {minutesToday > 0 && (
              <p>
                Today: {plural(minutesToday, 'minute')}, {state.xpByDay[today] ?? 0} XP.
              </p>
            )}
            <p className="muted">
              {partner
                ? `${partner.settings.displayName} ${partner.practisedDays.has(today) ? `practised today, ${partner.xpByDay[today] ?? 0} XP.` : 'has not practised yet today.'}`
                : service.account
                  ? 'Invite someone under Play together to build the street with a partner.'
                  : 'Add your partner with Switch learner to build the street together.'}
            </p>
          </div>
          <div>
            <h2>{partner ? `Ask ${partner.settings.displayName} tonight` : 'A question for tonight'}</h2>
            <p className="ask">
              <span lang="nl">{question.nl}</span> <Listen text={question.nl} />
            </p>
            <p className="muted">{question.en}</p>
            <p>
              {partner ? 'The answer can begin with' : 'Say your answer aloud. It can begin with'} <em lang="nl">{question.start}</em>
            </p>
          </div>
        </div>

        {partner && <Fridge st={state} partner={partner} dayStart={tonight.dayStart} />}

        {!fresh && <MissionCard st={state} dayStart={tonight.dayStart} />}

        <form
          className="card soft heard"
          onSubmit={(e) => {
            e.preventDefault();
            go({ name: 'words', add: heard.trim() });
          }}
        >
          <label htmlFor="heard">
            <strong>Heard a new word today?</strong>
          </label>
          <input id="heard" type="text" lang="nl" autoComplete="off" spellCheck={false} maxLength={60} placeholder="de bezorger" value={heard} onChange={(e) => setHeard(e.target.value)} />
          <button type="submit" disabled={!heard.trim()}>
            Add it
          </button>
        </form>

        <h2>A few minutes extra</h2>
        <div className="two-ways">
          <div className="card">
            <EarsPicture />
            <h3>Hands free</h3>
            <p>
              <strong>In the gym, in the car</strong>
              <span>. It says your words, waits for you and repeats. No reading, no pressing.</span>
            </p>
            <div className="row">
              <button type="button" className="say" onClick={() => (PocketAudio.arm(adapters.tts), go({ name: 'listen', mode: 'gym' }))}>
                Gym
              </button>
              <button type="button" className="say" onClick={() => (PocketAudio.arm(adapters.tts), go({ name: 'listen', mode: 'drive' }))}>
                Driving
              </button>
              <button type="button" className="ghost" onClick={() => go({ name: 'listen' })}>
                More
              </button>
            </div>
          <div className="card">
            <TalkPicture talk={talk} />
            <h3>Just talk</h3>
            <p>
              <strong lang="nl">{talk.title}</strong><span>. Answer {talk.who.name} in your own words. There is no single right answer.</span>
            </p>
            <div className="row">
              <button type="button" className="say" onClick={() => go({ name: 'talks', id: talk.id })}>
                Start talking
              </button>
              <button type="button" className="ghost" onClick={() => go({ name: 'talks' })}>
                All talks
              </button>
            </div>
          </div>
          <div className="card">
            <ChapterPicture chapter={bookmark ?? CHAPTERS[0]!} />
            <h3>The book</h3>
            <p>
              <strong lang="nl">{BOOK.title}</strong>
              <span>. {bookmark && bookmark !== CHAPTERS[0] ? `You are at chapter ${CHAPTERS.indexOf(bookmark) + 1} of ${CHAPTERS.length}.` : BOOK.about}</span>
            </p>
            <div className="row">
              <button type="button" className="say" onClick={() => go({ name: 'book', ...(bookmark && { id: bookmark.id }) })}>
                {bookmark && bookmark !== CHAPTERS[0] ? 'Read on' : 'Start reading'}
              </button>
              <button type="button" className="ghost" onClick={() => go({ name: 'book' })}>
                All chapters
              </button>
            </div>
          </div>
          <div className="card">
            <LadderPicture ladder={ladder} />
            <h3>Sentence gym</h3>
            <p>
              <strong lang="nl">{ladder.title}</strong>
              <span>. Build one sentence from two words to ten, and feel where the verb goes. Two minutes.</span>
            </p>
            <div className="row">
              <button type="button" className="say" onClick={() => go({ name: 'gym', id: ladder.id })}>
                Build a sentence
              </button>
              <button type="button" className="ghost" onClick={() => go({ name: 'gym' })}>
                All ladders
              </button>
            </div>
          </div>
          <div className="card">
            <StoryPicture story={story} />
            <h3>A little story</h3>
            <p>
              <strong lang="nl">{story.title}</strong>
              <span>. {story.setting}</span>
            </p>
            <div className="row">
              <button type="button" className="say" onClick={() => go({ name: 'stories', id: story.id })}>
                Watch the story
              </button>
              <button type="button" className="ghost" onClick={() => go({ name: 'stories' })}>
                All stories
              </button>
            </div>
          </div>
          <div className="card">
            <MouthPicture />
            <h3>Train your ears</h3>
            <p>
              <strong lang="nl">{sound.title}</strong>
              <span>. {'lines' in sound ? 'What people really say, and what it means.' : 'Hear the difference in many voices, then say it.'}</span>
            </p>
            <div className="row">
              <button type="button" className="say" onClick={() => go({ name: 'sounds', id: sound.id })}>
                Train my ears
              </button>
              <button type="button" className="ghost" onClick={() => go({ name: 'sounds' })}>
                All of them
              </button>
            </div>
          </div>
          </div>
        </div>
        {service.account && <HomeScreenTip />}
        <button type="button" className="ghost small" onClick={() => (onSignIn ? onSignIn() : go({ name: 'settings' }))}>
          {service.account ? savedLabel(service.lastReport) : onSignIn ? 'Sign in to keep your progress on every device' : service.isPaired ? `Connection: ${statusLabel(service.lastReport, true)}` : 'Connect your computers'}
        </button>
      </section>
    </>
  );
}
