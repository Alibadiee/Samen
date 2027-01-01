import { useEffect, useMemo, useRef, useState } from 'react';
import { bare, rounds, toSay, type Sound } from '../../content/sounds';
import { SOUND_UNIT } from '../../learn/sounds';
import { Listen, PersianNote, ProgressBar } from '../components/bits';
import { Continue, Dock } from '../components/Dock';
import { useApp } from '../context';
import { playSound } from '../sound';
import { countAnswer } from '../streak';

/** A word with the letters of its sound marked. */
export function Marked({ word }: { word: string }) {
  return (
    <span lang="nl">
      {word.split(/(\*[^*]+\*)/).map((p, i) => (p.startsWith('*') ? <b key={i} className="verb">{p.slice(1, -1)}</b> : <span key={i}>{p}</span>))}
    </span>
  );
}

/** Time to say a word after the voice. */
const TURN_MS = 1800;

/** One hard sound: how to make it, hearing it in many words and voices, and saying it after the voice. */
export function SoundPlayer({ sound, inEvening = false, onClose, onDone }: { sound: Sound; inEvening?: boolean; onClose: () => void; /** With the XP it earned. */ onDone: (xp: number) => void }) {
  const { adapters, learning, profileId } = useApp();
  const [start] = useState(() => Date.now());
  const quiz = useMemo(() => rounds(sound, `${sound.id}${start}`), [sound, start]);
  const say = useMemo(() => toSay(sound), [sound]);
  /** -1 explains, then the rounds, then saying them. */
  const [at, setAt] = useState(-1);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);
  const [turn, setTurn] = useState<{ i: number; you: boolean } | null>(null);
  const [said, setSaid] = useState(false);
  const round = quiz[at];
  const saying = at >= quiz.length;

  const hear = (word: string) => adapters.tts.speak(bare(word)).catch(() => {});
  const ahead = (to: number) => {
    setPicked(null);
    setAt(to);
    if (quiz[to]) void hear(quiz[to].word);
  };
  const pick = (g: number) => {
    if (picked !== null) return;
    const ok = g === round!.group;
    playSound(ok ? 'right' : 'wrong');
    countAnswer(ok);
    setPicked(g);
    if (ok) setRight(right + 1);
    else void hear(round!.word);
  };

  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      adapters.tts.stop();
    };
  }, [adapters.tts]);
  const repeat = async () => {
    for (const [i, w] of say.entries()) {
      if (!live.current) return;
      setTurn({ i, you: false });
      await hear(w);
      if (!live.current) return;
      setTurn({ i, you: true });
      await new Promise((r) => setTimeout(r, TURN_MS));
    }
    if (!live.current) return;
    setTurn(null);
    setSaid(true);
  };

  const saved = useRef(false);
  const xp = 4 + Math.round(right / 2);
  const finish = () => {
    if (saved.current) return;
    saved.current = true;
    playSound('done');
    const score = quiz.length ? right / quiz.length : 1;
    void learning
      .attempt(profileId, { unitId: SOUND_UNIT, exercise: { id: sound.id, skill: 'listening', tags: ['pronunciation'] }, score, errorTags: [], durationMs: Date.now() - start, evaluator: 'exact' })
      .then(() => (inEvening ? undefined : learning.awardXp(profileId, xp, 'Sounds')));
    onDone(xp);
  };

  return (
    <>
      {!inEvening && (
        <div className="runner-top">
          <button type="button" onClick={onClose}>
            Stop
          </button>
          <ProgressBar value={(at + 1) / (quiz.length + 1)} label="Sound" />
        </div>
      )}
      <div className="card play">
        <div className="play-body stack sound-play">
          <h1>
            {sound.title} <span className="muted small">{sound.level}</span>
          </h1>
          {at < 0 && (
            <>
              <PersianNote text={sound.fa} shown />
              <div className="sound-groups">
                {sound.groups.map((g) => (
                  <div key={g.sound} className="sound-group">
                    <strong className="sound-name" lang="nl">{g.sound}</strong>
                    <p>{g.how}</p>
                    <ul>
                      {g.words.slice(0, sound.groups.length > 1 ? 3 : 6).map((w) => (
                        <li key={w}>
                          <Listen text={bare(w)} /> <Marked word={w} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
          {round && (
            <div className="stack">
              <p className="muted">
                Which sound do you hear? {at + 1} of {quiz.length}
              </p>
              <div className="sound-word">
                <button type="button" className="big-listen" aria-label="Hear it again" onClick={() => void hear(round.word)}>
                  ▶
                </button>
                <span className="big">{picked === null ? '?' : <Marked word={round.word} />}</span>
              </div>
              <div className="sound-picks">
                {sound.groups.map((g, i) => (
                  <button key={g.sound} type="button" lang="nl" disabled={picked !== null} className={`option ${picked === null ? '' : i === round.group ? 'good' : i === picked ? 'bad' : ''}`} onClick={() => pick(i)}>
                    {g.sound}
                  </button>
                ))}
              </div>
            </div>
          )}
          {saying && (
            <div className="stack">
              <p>{said ? 'Once more, or go on.' : 'Now you: hear the word, and say it right after the voice. It goes on by itself, and nobody marks it.'}</p>
              <ol className="ladder">
                {say.map((w, i) => (
                  <li key={w} className={turn?.i === i ? 'now' : undefined}>
                    <Listen text={bare(w)} />
                    <Marked word={w} />
                    {turn?.i === i && <span className="badge">{turn.you ? 'Your turn' : 'Listen'}</span>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
        {at < 0 ? (
          <Dock
            actions={
              <>
                {inEvening && (
                  <button type="button" className="ghost" onClick={onClose}>
                    Not now
                  </button>
                )}
                <button type="button" className="primary" autoFocus onClick={() => ahead(0)}>
                  Start
                </button>
              </>
            }
          />
        ) : round ? (
          picked === null ? (
            <Dock actions={<button type="button" onClick={() => void hear(round.word)}>Hear it again</button>} />
          ) : (
            <Dock tone={picked === round.group ? 'good' : 'bad'} title={picked === round.group ? 'Goed gehoord!' : `It was ${sound.groups[round.group]!.sound}.`} actions={<Continue key={at} auto={picked === round.group} onPress={() => ahead(at + 1)} />}>
              {picked !== round.group && <p>{sound.groups[round.group]!.how}</p>}
            </Dock>
          )
        ) : (
          <Dock
            actions={
              <>
                <button type="button" className={said ? undefined : 'say'} disabled={turn !== null} onClick={() => void repeat()}>
                  {said ? 'Once more' : 'Say them with me'}
                </button>
                <button type="button" className={said ? 'primary' : 'ghost'} onClick={finish}>
                  {inEvening ? 'Carry on' : 'Finish'}
                </button>
              </>
            }
          >
          </Dock>
        )}
      </div>
    </>
  );
}
