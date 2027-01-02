import { useEffect, useRef, useState } from 'react';
import type { SpeechResult } from '../../adapters/speech';
import type { Dialogue } from '../../content/schema';
import { Dock } from '../components/Dock';
import { Dutch } from '../components/Dutch';
import { Speak } from '../components/bits';
import { PronunciationView, SpeechInput } from '../components/SpeechInput';
import { useApp } from '../context';
import { Portrait } from '../street/Portrait';

/** At most this many lines of your own in one go. */
const MY_LINES = 6;

/** The person whose lines suit best: someone with enough to say. The two learners' own characters come first. */
function parts(d: Dialogue): string[] {
  const lines = (name: string) => d.lines.filter((l) => l.speaker === name).length;
  const all = d.speakers.map((s) => s.name).filter((n) => lines(n) >= 3);
  return (all.length ? all : d.speakers.map((s) => s.name)).sort((a, b) => lines(b) - lines(a));
}

/**
 * Act out one side of a conversation you know from its lesson. The other lines are spoken; yours is given in English,
 * you say it in Dutch, then hear and see how it goes. You judge yourself, or the microphone helps where there is one.
 */
export function RolePart({ d, onDone }: { d: Dialogue; /** Null when it was skipped. */ onDone: (o: { score: number; durationMs: number } | null) => void }) {
  const { adapters, profileId, service } = useApp();
  const roles = parts(d);
  const [start] = useState(() => Date.now());
  const [role, setRole] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const [heard, setHeard] = useState<SpeechResult | null>(null);
  const [marks, setMarks] = useState<number[]>([]);
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void service.profileState(profileId).then((s) => on && setMine(s.settings.displayName));
    return () => {
      on = false;
    };
  }, [service, profileId]);
  const voiceOf = (name: string) => d.speakers.find((s) => s.name === name)?.voice ?? 'female';
  // Stop after the last line that has something to say before it, or when there were enough.
  const myIndexes = role ? d.lines.flatMap((l, i) => (l.speaker === role ? [i] : [])).slice(0, MY_LINES) : [];
  const last = myIndexes.at(-1) ?? 0;
  const line = d.lines[at];
  const isMine = !!role && line?.speaker === role;
  const over = !!role && at > last;

  // The other lines are spoken and go on by themselves; without a voice there is time to read them.
  const run = useRef(0);
  const tts = adapters.tts;
  useEffect(() => {
    if (!role || isMine || over || !line) return;
    const id = ++run.current;
    const began = Date.now();
    const go = () => run.current === id && setAt((x) => x + 1);
    let t: ReturnType<typeof setTimeout>;
    void tts.speak(line.nl, { voice: voiceOf(line.speaker), speaker: line.speaker }).then(
      () => {
        t = setTimeout(go, 350);
      },
      () => {
        t = setTimeout(go, Math.max(0, 900 + line.nl.length * 45 - (Date.now() - began)));
      },
    );
    const turn = run;
    return () => {
      turn.current++;
      clearTimeout(t);
    };
    // One effect per line.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, at, over]);
  useEffect(() => () => tts.stop(), [tts]);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.lastElementChild?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [at, open]);

  const mark = (m: number) => {
    setMarks([...marks, m]);
    setOpen(false);
    setHeard(null);
    setAt(at + 1);
  };
  const score = marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : 0;

  if (!role)
    return (
      <div className="card play">
        <div className="play-body stack">
          <div>
            <h2>Say a part: {d.title}</h2>
            <p className="muted">{d.setting}</p>
          </div>
          <p>You know this conversation. Now you are in it. You see your line in English, and say it aloud in Dutch.</p>
          <div className="options">
            {roles.map((r) => (
              <button type="button" key={r} className="option role" autoFocus={r === (roles.find((x) => x === mine) ?? roles[0])} onClick={() => setRole(r)}>
                <Portrait name={r} voice={voiceOf(r)} size={48} />
                <span>Be {r}</span>
              </button>
            ))}
          </div>
        </div>
        <Dock
          actions={
            <button type="button" className="ghost" onClick={() => onDone(null)}>
              Can’t speak now
            </button>
          }
        />
      </div>
    );

  return (
    <div className="card play">
      <div className="play-body stack">
        <h2>{d.title}</h2>
        <div className="dialogue" ref={box}>
          {d.lines.slice(0, over ? last + 1 : at + 1).map((l, i) => {
            const me = l.speaker === role;
            const hide = me && i === at && !open;
            return (
              <div className={`line${me ? ' right' : ''}${i === at ? ' now' : ''}`} key={i}>
                <Portrait name={l.speaker} voice={voiceOf(l.speaker)} />
                <div className={`bubble ${me ? 'me' : 'them'}`}>
                  <div className="who">{me ? 'You' : l.speaker}</div>
                  {hide ? <strong>{l.en}</strong> : <Dutch text={l.nl} />}
                  {me && !hide && <div className="en">{l.en}</div>}
                </div>
                {!hide && <Speak text={l.nl} voice={voiceOf(l.speaker)} speaker={l.speaker} autoPlay={me && i === at} showTextOnFail={false} label="" />}
              </div>
            );
          })}
        </div>
        {heard && <PronunciationView result={heard} />}
      </div>
      <Dock
        input={isMine && !over && !open && adapters.stt.available() && <SpeechInput expected={line!.nl} onResult={(r) => (setHeard(r), setOpen(true))} />}
        actions={
          over ? (
            <button type="button" className="primary" autoFocus onClick={() => onDone({ score, durationMs: Date.now() - start })}>
              Continue
            </button>
          ) : !isMine ? (
            <span className="muted">{line?.speaker} is speaking…</span>
          ) : !open ? (
            <button type="button" className="primary" autoFocus onClick={() => setOpen(true)}>
              I said it, show me
            </button>
          ) : (
            <div className="rate three" role="group" aria-label="How did it go?">
              <button type="button" onClick={() => mark(0)}>
                Not yet
              </button>
              <button type="button" onClick={() => mark(0.6)}>
                Nearly
              </button>
              <button type="button" className="primary" autoFocus onClick={() => mark(1)}>
                Said it
              </button>
            </div>
          )
        }
      />
    </div>
  );
}
