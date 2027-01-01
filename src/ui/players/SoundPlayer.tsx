import { useMemo, useRef, useState } from 'react';
import { bare, rounds, toSay, type Sound } from '../../content/sounds';
import { SOUND_UNIT } from '../../learn/sounds';
import { Listen, PersianNote, ProgressBar } from '../components/bits';
import { Continue, Dock } from '../components/Dock';
import { useApp } from '../context';
import { Marked, SayAfter } from './SayAfter';
import { playSound } from '../sound';
import { countAnswer } from '../streak';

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
  const round = quiz[at];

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

  const top = !inEvening && (
        <div className="runner-top">
          <button type="button" onClick={onClose}>
            Stop
          </button>
          <ProgressBar value={(at + 1) / (quiz.length + 1)} label="Sound" />
        </div>
      );
  if (at >= quiz.length) return <SayAfter title={sound.title} sub={sound.level} lines={say} last={inEvening ? 'Carry on' : 'Finish'} onDone={finish} top={top} />;
  return (
    <>
      {top}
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
        ) : null}
      </div>
    </>
  );
}
