import { useEffect, useMemo, useRef, useState } from 'react';
import { allAnswers, answersOf, plain, tilesOf, type Ladder } from '../../content/gym';
import { matchAnswer, normalizeAnswer } from '../../content/text';
import type { GrammarTag } from '../../content/taxonomy';
import { UNITS } from '../../content/load';
import { orderRule } from '../../learn/orderRule';
import { checkAnswer, goodEnough, retryHint } from '../../learn/checker';
import { seededShuffle } from '../../learn/coop';
import { GYM_UNIT } from '../../learn/gym';
import { Listen, ProgressBar } from '../components/bits';
import { Continue, Dock } from '../components/Dock';
import { SpeechInput } from '../components/SpeechInput';
import { useApp } from '../context';
import { playSound } from '../sound';
import { countAnswer } from '../streak';

/** A sentence with its verbs marked, so their places stand out under each other. */
export function Built({ nl }: { nl: string }) {
  return (
    <span lang="nl">
      {nl.split(/(\*[^*]+\*)/).map((p, i) => (p.startsWith('*') ? <b key={i} className="verb">{p.slice(1, -1)}</b> : <span key={i}>{p}</span>))}
    </span>
  );
}

const SCORE = { first: 1, second: 0.6, shown: 0 };

/** Builds one sentence step by step: put the words in order, or say or type it. The finished steps stay in view. */
export function LadderPlayer({ ladder, inEvening = false, onClose, onDone }: { ladder: Ladder; inEvening?: boolean; onClose: () => void; /** With the XP it earned. */ onDone: (xp: number, score: number) => void }) {
  const { adapters, learning, profileId } = useApp();
  const [start] = useState(() => Date.now());
  const [at, setAt] = useState(0);
  const [free, setFree] = useState(false);
  const [order, setOrder] = useState<number[]>([]);
  const [text, setText] = useState('');
  const [tries, setTries] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [scores, setScores] = useState<number[]>([]);
  const [answered, setAnswered] = useState<{ ok: boolean } | null>(null);
  /** The sentence has been heard to its end. */
  const [said, setSaid] = useState(true);
  const over = at >= ladder.steps.length;
  const step = ladder.steps[Math.min(at, ladder.steps.length - 1)]!;
  const words = useMemo(() => tilesOf(step), [step]);
  const tiles = useMemo(() => {
    const all = words.map((t, i) => ({ t, i }));
    const mixed = seededShuffle(all, `${ladder.id}${at}`);
    // Never already in order.
    return mixed.every((x, k) => x.i === k) ? [...mixed.slice(1), mixed[0]!] : mixed;
  }, [words, at, ladder]);
  const model = plain(step.nl);

  const settle = (score: number) => {
    playSound(score > 0 ? 'right' : 'wrong');
    countAnswer(score > 0);
    setScores([...scores, score]);
    setAnswered({ ok: score > 0 });
    setHint(null);
    setSaid(false);
    const done = () => setSaid(true);
    void Promise.race([adapters.tts.speak(model), new Promise((r) => setTimeout(r, 7000))]).then(done, done);
  };
  const check = (given: string) => {
    const ok = free ? goodEnough(checkAnswer(given, answersOf(step), ladder.tags, 'tags')) : matchAnswer(given, answersOf(step)) !== 'wrong';
    if (ok) return settle(tries ? SCORE.second : SCORE.first);
    if (tries) return settle(SCORE.shown);
    playSound('wrong');
    setTries(1);
    let kept = 0;
    if (!free) {
      // What is right from the start stays; the rest goes back to the words.
      const laid = normalizeAnswer(given).split(' ');
      kept = Math.max(...answersOf(step).map((a) => {
        const k = normalizeAnswer(a).split(' ').findIndex((w, i) => w !== laid[i]);
        return k < 0 ? laid.length : k;
      }));
      setOrder((o) => o.slice(0, kept));
    }
    if (step.cue && matchAnswer(given, allAnswers(step)) !== 'wrong') return setHint(`Good Dutch, but now: ${step.cue.toLowerCase()}.`);
    const marked = checkAnswer(given, answersOf(step), ladder.tags);
    setHint(free ? orderRule(given, marked.closest, UNITS)?.hint ?? retryHint(given, marked) : kept ? 'The start that was right is still there. What comes next?' : 'It starts with another word. Which one?');
  };
  const lay = (i: number) => {
    const next = [...order, i];
    setOrder(next);
    if (next.length < words.length) return;
    check(next.map((k) => words[k]).join(' '));
  };

  const saved = useRef(false);
  const mean = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const xp = Math.max(3, Math.round(8 * mean));
  const next = () => {
    setAnswered(null);
    setOrder([]);
    setText('');
    setTries(0);
    setAt(at + 1);
    if (at + 1 < ladder.steps.length || saved.current) return;
    saved.current = true;
    playSound('done');
    const errorTags: GrammarTag[] = mean < 0.6 ? [ladder.tags[0]!] : [];
    void learning
      .attempt(profileId, { unitId: GYM_UNIT, exercise: { id: ladder.id, skill: 'grammar', tags: ladder.tags }, score: mean, errorTags, durationMs: Date.now() - start, evaluator: 'rule' })
      .then(() => (inEvening ? undefined : learning.awardXp(profileId, xp, 'Sentence gym')));
  };
  const here = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (at) here.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [at, answered]);

  const top = !inEvening && (
    <div className="runner-top">
      <button type="button" onClick={onClose}>
        Stop
      </button>
      <ProgressBar value={at / ladder.steps.length} label="Ladder" />
    </div>
  );
  const done = ladder.steps.slice(0, answered ? at + 1 : at);
  return (
    <>
      {top}
      <div className="card play">
        <div className="play-body stack gym">
          <h1>
            <span lang="nl">{ladder.title}</span> <span className="muted small">{over ? '' : `Step ${at + 1} of ${ladder.steps.length}`}</span>
          </h1>
          {over && <p>See how the sentence grew, and where the verbs went. Say each one aloud once more.</p>}
          <ol className="ladder">
            {done.map((s, i) => (
              <li key={i} className={scores[i] === 0 ? 'missed' : undefined}>
                <Listen text={plain(s.nl)} />
                <span>
                  <Built nl={s.nl} />
                  {(over || (answered && i === at)) && <span className="muted small">{s.en}</span>}
                </span>
              </li>
            ))}
          </ol>
          {!over && !answered && (
            <div className="stack" ref={here}>
              <p className="big">{step.en}</p>
              {step.cue && <p className="cue">{step.cue}</p>}
              {free ? (
                <form
                  className="talk-input"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (text.trim()) check(text);
                  }}
                >
                  {adapters.stt.available() && <SpeechInput expected={model} onResult={(r) => setText(r.text)} />}
                  <input type="text" aria-label="The sentence in Dutch" placeholder="In Dutch" lang="nl" autoComplete="off" spellCheck={false} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
                </form>
              ) : (
                <>
                  <div className="tiles target" aria-label="Your sentence">
                    {order.map((i, k) => (
                      <button type="button" key={k} className="tile" onClick={() => setOrder(order.filter((_, x) => x !== k))}>
                        {words[i]}
                      </button>
                    ))}
                  </div>
                  <div className="tiles" aria-label="Words">
                    {tiles.map(({ t, i }) => (
                      <button type="button" key={i} className={`tile ${order.includes(i) ? 'used' : ''}`} disabled={order.includes(i)} onClick={() => lay(i)}>
                        {t}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        {over ? (
          <Dock
            actions={
              <button type="button" className="primary" autoFocus onClick={() => onDone(xp, mean)}>
                {inEvening ? 'Carry on' : 'All ladders'}
              </button>
            }
          />
        ) : answered ? (
          <Dock tone={answered.ok ? 'good' : 'bad'} title={answered.ok ? 'Goed zo!' : 'This is how it goes.'} coach={{ seed: ladder.id + at }} actions={<Continue key={at} auto={answered.ok && !step.rule} hold={!said} onPress={next} />}>
            {step.rule && <p>{step.rule}</p>}
          </Dock>
        ) : (
          <Dock
            {...(hint && { tone: 'warn' as const, title: 'Not yet. Try once more.' })}
            actions={
              <>
                {tries > 0 ? (
                  <button type="button" className="ghost" onClick={() => settle(SCORE.shown)}>
                    Show the answer
                  </button>
                ) : inEvening && at === 0 ? (
                  <button type="button" className="ghost" onClick={onClose}>
                    Not now
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setFree(!free);
                    setOrder([]);
                  }}
                >
                  {free ? 'Use tiles' : 'Say or type it'}
                </button>
                {free && (
                  <button type="button" className="primary" disabled={!text.trim()} onClick={() => check(text)}>
                    Check
                  </button>
                )}
              </>
            }
          >
            {hint && <p>{hint}</p>}
          </Dock>
        )}
      </div>
    </>
  );
}
