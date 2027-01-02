import { useEffect, useRef, useState } from 'react';
import type { SpeechResult } from '../../adapters/speech';
import { sorryOf, type Talk, type Turn } from '../../content/talks';
import { beginning, closestSay, TALK_UNIT, turnScore, turnsLeft, understand, withName, wordsOf, type Help, type Understood } from '../../learn/talk';
import type { Placed } from '../cast/act';
import { mime, useSpeaking } from '../cast/live';
import { Stage } from '../cast/Stage';
import { Marks } from '../components/Marks';
import { proofread } from '../../learn/proofread';
import { Listen, ProgressBar } from '../components/bits';
import { Dock } from '../components/Dock';
import { Dutch } from '../components/Dutch';
import { SpeechInput } from '../components/SpeechInput';
import { useApp } from '../context';
import { playSound } from '../sound';
import { useLive } from '../useService';
import { Bubble, wait } from './StoryPlayer';

const XP = 10;
/** Learners with a character of their own in the stories. */
const OWN = ['Ali', 'Negar'];

/** Who stands where: the other person, and the learner too when Samen has a figure for them and they are in one place. */
export function talkCast(t: Talk, turn: Pick<Turn, 'pose' | 'mood' | 'hold'>, me: string | undefined, over: Partial<Placed> = {}): Placed[] {
  const both = me !== undefined && OWN.includes(me) && me !== t.who.name && !t.phone;
  const them: Placed = { name: t.who.name, x: both ? 420 : 320, pose: turn.pose ?? (t.phone ? 'phone' : 'rest'), mood: turn.mood ?? 'happy', look: both ? -1 : 0, ...(turn.hold && { hold: turn.hold }), ...over };
  return both ? [{ name: me, x: 220, pose: 'rest', mood: 'happy', look: 1 }, them] : [them];
}

/** What a lesson adds to a conversation. */
export interface RoleStep {
  /** The other person's name on the screen, when it is not the one their voice goes by. */
  label: string;
  /** The same at the start of an English sentence. */
  they: string;
  intro: string;
  goals: readonly string[];
  hears: (turn: Turn, heard: readonly string[]) => Understood;
  saved?: { id: string; said: Said[] };
  onKeep: (at: { id: string; said: Said[] }) => void;
  onDone: (o: { score: number; durationMs: number; errorTags: string[] }) => void;
}

export interface Said {
  asked: string;
  /** What the learner said, and how a Dutch person could say it. */
  mine: string;
  better: string;
  score: number;
}

const since = (t: number) => Date.now() - t;

/** Whether the two are the same words, so there is nothing to show beside it. */
const same = (a: string, b: string) => wordsOf(a).join(' ') === wordsOf(b).join(' ');

/**
 * A conversation in the learner's own words, spoken or typed. What counts is being understood: then the other person
 * answers and it goes on, with a natural way to say the same thing shown beside it. Help comes in steps, and only when asked.
 */
export function TalkPlayer({ talk, inEvening = false, lesson, onSkip, onDone }: { talk: Talk; inEvening?: boolean; /** As a step of a lesson, which keeps the score and the place itself. */ lesson?: RoleStep; onSkip?: () => void; /** With the XP it earned, which the evening adds up itself. */ onDone?: (xp: number) => void }) {
  const { adapters, learning, profileId } = useApp();
  const tts = adapters.tts;
  const me = useLive((s) => s.profileState(profileId), [profileId])?.settings.displayName;
  const [start] = useState(() => Date.now());
  const them = lesson?.label ?? talk.who.name;
  const they = lesson?.they ?? talk.who.name;
  const kept = lesson?.saved && talk.turns[lesson.saved.id] ? lesson.saved : undefined;
  const [id, setId] = useState<string | null>(kept?.id ?? null);
  const [said, setSaid] = useState<Said[]>(kept?.said ?? []);
  const [line, setLine] = useState(kept ? talk.turns[kept.id]!.nl : '');
  const [talking, setTalking] = useState(false);
  const [lost, setLost] = useState(false);
  const [misses, setMisses] = useState(0);
  const [help, setHelp] = useState<Help>(0);
  const [text, setText] = useState('');
  const [hidden, setHidden] = useState(false);
  const [english, setEnglish] = useState(false);
  const [end, setEnd] = useState<number | null>(null);
  const speaking = useSpeaking();
  const turn = id === null ? undefined : talk.turns[id]!;
  const voices = { [talk.who.name]: talk.who.voice };
  const silent = tts.name === 'silent';

  const run = useRef<AbortController>(undefined);
  useEffect(
    () => () => {
      run.current?.abort();
      tts.stop();
    },
    [tts],
  );
  useEffect(() => {
    const lines = Object.values(talk.turns).map((t) => ({ text: t.nl, speaker: talk.who.name, voice: talk.who.voice }));
    void tts.prepare?.(lines);
  }, [tts, talk]);

  /** They say something; then it is the learner's turn. */
  const speak = async (lines: string[], rate = 1) => {
    run.current?.abort();
    tts.stop();
    const { signal } = (run.current = new AbortController());
    setTalking(true);
    for (const nl of lines) {
      setLine(nl);
      await wait(250, signal);
      if (signal.aborted) return;
      try {
        if (silent) throw new Error('no voice');
        // Some browsers never say that a line has ended.
        await Promise.race([tts.speak(nl, { voice: talk.who.voice, speaker: talk.who.name, rate }), wait(5000 + (nl.length * 200) / rate, signal)]);
      } catch {
        if (!signal.aborted) await mime(nl, talk.who.name, rate, signal);
      }
      if (signal.aborted) return;
    }
    setTalking(false);
  };
  const goTo = (to: string) => {
    setId(to);
    setLost(false);
    setMisses(0);
    setHelp(0);
    setText('');
    setTyping(false);
    void speak([talk.turns[to]!.nl]);
  };

  const accept = (to: string, mine: string, better: string, score: number) => {
    playSound('right');
    const all = [...said, { asked: turn!.nl, mine, better, score }];
    setSaid(all);
    if (!to) return void finish(all);
    lesson?.onKeep({ id: to, said: all });
    goTo(to);
  };
  const answer = (heard: string[]) => {
    if (!turn?.replies || !heard.some((h) => h.trim())) return;
    const u = (lesson?.hears ?? understand)(turn, heard);
    if (u === 'again') {
      setText('');
      setLost(false);
      return void speak([turn.nl], 0.7);
    }
    if (u) return accept(u.reply.to, u.text.trim(), closestSay(u.reply, u.text, me ?? ''), turnScore(help, misses));
    setText(heard[0]!);
    setLost(true);
    setMisses(misses + 1);
    // Twice not understood: the first words come by themselves.
    if (misses >= 1 && help === 0) setHelp(1);
    // They ask, and then say their own line again, so it is on the screen to answer.
    void speak([sorryOf(talk), turn.nl]);
  };
  const example = withName(turn?.replies?.[0]?.say[0] ?? '', me ?? '');

  /** They answer aloud: then the microphone opens by itself on every turn, as in a real conversation. */
  const [aloud, setAloud] = useState(false);
  const [typing, setTyping] = useState(false);
  const [hearing, setHearing] = useState(false);

  // On a small screen the task comes into view by itself.
  const answerBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!talking && id) answerBox.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [talking, id, help]);

  const paid = useRef(0);
  const finish = async (all = said) => {
    const score = all.reduce((n, s) => n + s.score, 0) / all.length;
    setEnd(score);
    playSound('done');
    if (lesson) return;
    await learning.attempt(profileId, { unitId: TALK_UNIT, exercise: { id: talk.id, skill: 'speaking', tags: [] }, score, errorTags: [], durationMs: since(start), evaluator: 'rule' });
    if (paid.current) return;
    paid.current = Math.max(4, Math.round(XP * score));
    if (!inEvening) await learning.awardXp(profileId, paid.current, 'Conversation');
  };
  const again = () => {
    setEnd(null);
    setSaid([]);
    goTo(talk.start);
  };

  const left = id === null ? turnsLeft(talk, talk.start) : turnsLeft(talk, id);
  const top = !inEvening && !lesson && (
    <div className="runner-top">
      <button type="button" onClick={onSkip}>
        Stop
      </button>
      <ProgressBar value={end !== null ? 1 : said.length / Math.max(1, said.length + left + 1)} label="Conversation" />
    </div>
  );

  // What is heard has no capitals of its own, so only the grammar counts.
  const slips = (text: string) => proofread(learning.units, text).filter((e) => e.tag !== 'spelling');

  if (end !== null)
    return (
      <>
        {top}
        <div className="card play">
          <div className="play-body stack talk">
            <Stage place={talk.place} cast={talkCast(talk, { pose: 'wave' }, me)} voices={voices} label={`${they} waves`} />
            <h1>{end >= 0.85 ? 'Goed gesproken!' : 'Je hebt het gedaan!'}</h1>
            <p className="muted">
              {they} understood you {said.length} times. Listen to how it can sound, and say it once more.
            </p>
            <ul className="recap">
              {said.map((s, i) => (
                <li key={i}>
                  <Listen text={s.better} />
                  <span>
                    <span className="muted small" lang="nl">
                      {s.asked}
                    </span>
                    {!same(s.mine, s.better) && (
                      <span className="mine">
                        You: <Marks text={s.mine} edits={slips(s.mine)} />
                        {slips(s.mine)[0] && <span className="small muted"> {slips(s.mine)[0]!.explanation}</span>}
                      </span>
                    )}
                    <Dutch className="example" text={s.better} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Dock
            actions={
              <>
                <button type="button" className="ghost" onClick={again}>
                  Talk again
                </button>
                <button type="button" className="primary" autoFocus onClick={() => (lesson ? lesson.onDone({ score: end, durationMs: since(start), errorTags: said.flatMap((s) => slips(s.mine).map((e) => e.tag)) }) : onDone?.(paid.current))}>
                  {lesson ? 'Continue' : inEvening ? 'Carry on' : 'All talks'}
                </button>
              </>
            }
          />
        </div>
      </>
    );

  const before = said.at(-1);
  const mine = turn?.replies && !talking;
  const cast = talkCast(talk, turn ?? talk.turns[talk.start]!, me, lost && talking ? { pose: 'think', mood: 'surprised' } : {});
  return (
    <>
      {top}
      <div className="card play">
        <div className="play-body stack story talk">
          <div className="between">
            {lesson ? (
              <span className="muted small">{turn ? `Line ${said.length + 1} of ${Object.keys(talk.turns).length}` : 'A conversation'}</span>
            ) : (
              <h1>
                <Dutch text={talk.title} /> <span className="muted small">{talk.titleEn}</span>
              </h1>
            )}
            {turn && (
              <div className="row">
                <button type="button" className="chip" disabled={talking} onClick={() => void speak([turn.nl], 0.7)}>
                  Say it slowly
                </button>
                {!silent && (
                  <button type="button" className="chip" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
                    Only listen
                  </button>
                )}
                <button type="button" className="chip" aria-pressed={english} onClick={() => setEnglish(!english)}>
                  English
                </button>
              </div>
            )}
          </div>
          <Stage place={talk.place} cast={cast} voices={voices} line={speaking} label={talk.setting} />
          {!turn ? (
            <div className="stack">
              <p className="story-intro">{talk.setting}</p>
              <p>
                {lesson ? (
                  lesson.intro
                ) : (
                  <>
                    {talk.you === 'yourself' ? 'Be yourself' : `You are ${talk.you}`}. You talk with <strong>{talk.who.name}</strong>, {talk.who.role}.
                  </>
                )}{' '}
                Answer in your own words, aloud or typed. Small mistakes don’t matter.
              </p>
              {lesson && (
                <ul className="goals">
                  {lesson.goals.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              {before && (
                <div className="i-said" key={said.length}>
                  <p>
                    <span className="who">You</span> <span lang="nl">{before.mine}</span>
                  </p>
                  {!same(before.mine, before.better) && (
                    <p className="better">
                      <Listen text={before.better} /> <span className="small muted">You can say</span> <Dutch text={before.better} />
                    </p>
                  )}
                </div>
              )}
              {hidden && !silent && !lost ? (
                <div className="says">
                  <span className="who">{them}</span>
                  <p className="nl muted">{talking ? '…' : 'Did you get it?'}</p>
                </div>
              ) : (
                <Bubble key={line} text={line} speaker={them} x={cast.at(-1)!.x} {...(english && line === turn.nl && { en: turn.en })} />
              )}
              {mine && (
                <div className="my-turn stack" ref={answerBox}>
                  <p>
                    <strong>{turn.task}</strong>
                  </p>
                  {lost && <p className="small">{they} did not get that. Say it another way, or ask for help.</p>}
                  {help === 1 && (
                    <p className="hint">
                      Begin with: <strong lang="nl">{beginning(example)}</strong>
                    </p>
                  )}
                  {help === 2 && (
                    <div className="hint">
                      {turn.replies!.map((r) => [r, withName(r.say[0]!, me ?? '')] as const).map(([r, s]) => (
                        <p key={s} className="say-one">
                          <Listen text={s} /> <Dutch text={s} />
                          {turn.replies!.length > 1 && (
                            <button type="button" onClick={() => accept(r.to, s, s, turnScore(2, misses))}>
                              I said it
                            </button>
                          )}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        <Dock
          input={
            mine && (
              <form
                className="talk-input"
                onSubmit={(e) => {
                  e.preventDefault();
                  setAloud(false);
                  answer([text]);
                }}
              >
                {adapters.stt.available() && (
                  <SpeechInput
                    key={`${id}-${misses}`}
                    auto={aloud}
                    off={typing}
                    onWords={(t) => {
                      setAloud(true);
                      setTyping(false);
                      setHearing(true);
                      setText(t);
                    }}
                    onResult={(r: SpeechResult) => {
                      setHearing(false);
                      answer(r.alternatives ?? [r.text]);
                    }}
                  />
                )}
                <input type="text" aria-label="Your answer" placeholder={adapters.stt.available() ? 'or type it' : 'Type your answer in Dutch'} lang="nl" autoComplete="off" spellCheck={false} value={text} onFocus={() => (setTyping(true), setHearing(false))} onChange={(e) => (setHearing(false), setText(e.target.value))} />
                {text.trim() && !hearing && (
                  <button type="submit" className="primary">
                    Answer
                  </button>
                )}
              </form>
            )
          }
          actions={
            !turn ? (
              <>
                {inEvening && (
                  <button type="button" className="ghost" onClick={onSkip}>
                    Not now
                  </button>
                )}
                <button type="button" className="primary" autoFocus onClick={() => goTo(talk.start)}>
                  Start
                </button>
              </>
            ) : talking ? (
              <span className="muted">{they} is speaking…</span>
            ) : !turn.replies ? (
              <button type="button" className="primary" autoFocus onClick={() => void finish()}>
                Finish
              </button>
            ) : help === 0 ? (
              <button type="button" className="ghost" onClick={() => setHelp(1)}>
                Help me
              </button>
            ) : help === 1 ? (
              <button type="button" className="ghost" onClick={() => setHelp(2)}>
                Show a whole sentence
              </button>
            ) : turn.replies.length > 1 ? (
              <span className="muted">Say one of them aloud.</span>
            ) : (
              <button type="button" onClick={() => accept(turn.replies![0]!.to, example, example, turnScore(2, misses))}>
                I said it
              </button>
            )
          }
        />
      </div>
    </>
  );
}
