import { useMemo, useRef, useState } from 'react';
import type { Real } from '../../content/real';
import { bare } from '../../content/sounds';
import { seededShuffle } from '../../learn/coop';
import { SOUND_UNIT } from '../../learn/sounds';
import { PersianNote, ProgressBar } from '../components/bits';
import { Continue, Dock } from '../components/Dock';
import { useApp } from '../context';
import { playSound } from '../sound';
import { countAnswer } from '../streak';
import { Marked, SayAfter } from './SayAfter';

/** One habit of spoken Dutch: what it is, six lines to understand by ear only, and then saying them yourself. */
export function RealPlayer({ real, inEvening = false, onClose, onDone }: { real: Real; inEvening?: boolean; onClose: () => void; /** With the XP it earned. */ onDone: (xp: number) => void }) {
  const { adapters, learning, profileId } = useApp();
  const [start] = useState(() => Date.now());
  const lines = useMemo(() => seededShuffle([...real.lines], `${real.id}${start}`).map((l) => ({ ...l, options: seededShuffle([l.en, ...l.wrong], `${l.nl}${start}`) })), [real, start]);
  const [at, setAt] = useState(-1);
  const [picked, setPicked] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const line = lines[at];
  const hear = (nl: string) => void adapters.tts.speak(bare(nl)).catch(() => {});
  const ahead = (to: number) => {
    setPicked(null);
    setAt(to);
    if (lines[to]) hear(lines[to].nl);
  };
  const pick = (o: string) => {
    if (picked !== null) return;
    const ok = o === line!.en;
    playSound(ok ? 'right' : 'wrong');
    countAnswer(ok);
    setPicked(o);
    if (ok) setRight(right + 1);
    hear(line!.nl);
  };

  const saved = useRef(false);
  const xp = 4 + right;
  const finish = () => {
    if (saved.current) return;
    saved.current = true;
    playSound('done');
    void learning
      .attempt(profileId, { unitId: SOUND_UNIT, exercise: { id: real.id, skill: 'listening', tags: [] }, score: right / lines.length, errorTags: [], durationMs: Date.now() - start, evaluator: 'exact' })
      .then(() => (inEvening ? undefined : learning.awardXp(profileId, xp, 'Real Dutch')));
    onDone(xp);
  };

  const top = !inEvening && (
    <div className="runner-top">
      <button type="button" onClick={onClose}>
        Stop
      </button>
      <ProgressBar value={(at + 1) / (lines.length + 1)} label="Real Dutch" />
    </div>
  );
  if (at >= lines.length) return <SayAfter title={real.title} sub="Real Dutch" lines={real.lines.map((l) => l.nl)} last={inEvening ? 'Carry on' : 'Finish'} onDone={finish} top={top} />;
  return (
    <>
      {top}
      <div className="card play">
        <div className="play-body stack sound-play">
          <h1>
            <span lang="nl">{real.title}</span> <span className="muted small">Real Dutch</span>
          </h1>
          {line ? (
            <div className="stack">
              <p className="muted">
                What does it mean? {at + 1} of {lines.length}
              </p>
              <div className="sound-word">
                <button type="button" className="big-listen" aria-label="Hear it again" onClick={() => hear(line.nl)}>
                  ▶
                </button>
                <span className="big">{picked === null ? '?' : <Marked word={line.nl} />}</span>
              </div>
              <div className="options">
                {line.options.map((o) => (
                  <button key={o} type="button" disabled={picked !== null} className={`option ${picked === null ? '' : o === line.en ? 'good' : o === picked ? 'bad' : ''}`} onClick={() => pick(o)}>
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <p className="big">{real.why}</p>
              <PersianNote text={real.fa} shown />
            </>
          )}
        </div>
        {!line ? (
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
        ) : picked === null ? (
          <Dock actions={<button type="button" onClick={() => hear(line.nl)}>Hear it again</button>} />
        ) : (
          <Dock tone={picked === line.en ? 'good' : 'bad'} title={picked === line.en ? 'Goed gehoord!' : line.en} actions={<Continue key={at} onPress={() => ahead(at + 1)} />}>
            <p>
              In plain Dutch: <span lang="nl">{line.full}</span>
            </p>
          </Dock>
        )}
      </div>
    </>
  );
}

