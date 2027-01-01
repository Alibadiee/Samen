import { useEffect, useRef, useState, type ReactNode } from 'react';
import { bare } from '../../content/sounds';
import { Listen } from '../components/bits';
import { Dock } from '../components/Dock';
import { useApp } from '../context';

/** A word with the letters of its sound marked. */
export function Marked({ word }: { word: string }) {
  return (
    <span lang="nl">
      {word.split(/(\*[^*]+\*)/).map((p, i) => (p.startsWith('*') ? <b key={i} className="verb">{p.slice(1, -1)}</b> : <span key={i}>{p}</span>))}
    </span>
  );
}

/** Time to say a word after the voice, and a little more for each letter of a sentence. */
const turnMs = (text: string) => 1500 + 45 * text.length;

/** The end of a lesson for the ears: say it after the voice, line by line. It runs by itself and nobody marks it. */
export function SayAfter({ title, sub, lines, last, top, onDone }: { title: string; sub: string; lines: string[]; /** What the button to go on says. */ last: string; top?: ReactNode; onDone: () => void }) {
  const { adapters } = useApp();
  const [turn, setTurn] = useState<{ i: number; you: boolean } | null>(null);
  const [said, setSaid] = useState(false);
  const hear = (word: string) => adapters.tts.speak(bare(word)).catch(() => {});
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      adapters.tts.stop();
    };
  }, [adapters.tts]);
  const repeat = async () => {
    for (const [i, w] of lines.entries()) {
      if (!live.current) return;
      setTurn({ i, you: false });
      await hear(w);
      if (!live.current) return;
      setTurn({ i, you: true });
      await new Promise((r) => setTimeout(r, turnMs(bare(w))));
    }
    if (!live.current) return;
    setTurn(null);
    setSaid(true);
  };

  return (
    <>
      {top}
      <div className="card play">
        <div className="play-body stack sound-play">
          <h1>
            {title} <span className="muted small">{sub}</span>
          </h1>
          <p>{said ? 'Once more, or go on.' : 'Now you: hear it, and say it right after the voice. It goes on by itself, and nobody marks it.'}</p>
          <ol className="ladder">
            {lines.map((w, i) => (
              <li key={w} className={turn?.i === i ? 'now' : undefined}>
                <Listen text={bare(w)} />
                <Marked word={w} />
                {turn?.i === i && <span className="badge">{turn.you ? 'Your turn' : 'Listen'}</span>}
              </li>
            ))}
          </ol>
        </div>
        <Dock
          actions={
            <>
              <button type="button" className={said ? undefined : 'say'} disabled={turn !== null} onClick={() => void repeat()}>
                {said ? 'Once more' : 'Say them with me'}
              </button>
              <button type="button" className={said ? 'primary' : 'ghost'} onClick={onDone}>
                {last}
              </button>
            </>
          }
        />
      </div>
    </>
  );
}
