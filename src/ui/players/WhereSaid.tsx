import { useEffect, useRef } from 'react';
import { Listen } from '../components/bits';
import { Dutch } from '../components/Dutch';
import { useApp } from '../context';

export interface SaidLine {
  nl: string;
  en?: string;
  speaker?: string;
  voice?: 'female' | 'male';
}

/** After a wrong answer: the lines that held the right one, heard once more where they were heard before. */
export function WhereSaid({ lines, aloud }: { lines: SaidLine[]; aloud: boolean }) {
  const { tts } = useApp().adapters;
  const first = useRef({ lines, tts });
  useEffect(() => {
    if (!aloud) return;
    const { lines: all, tts: voice } = first.current;
    let gone = false;
    const say = async () => {
      for (const l of all) if (!gone) await voice.speak(l.nl, { voice: l.voice, speaker: l.speaker });
    };
    // After the sound of the answer.
    const t = setTimeout(() => void say().catch(() => {}), 700);
    return () => {
      gone = true;
      clearTimeout(t);
      voice.stop();
    };
  }, [aloud]);
  return (
    <ul className="where-said" aria-label={aloud ? 'You heard it here' : 'It was here'}>
      {lines.map((l, i) => (
        <li key={i}>
          {aloud && <Listen text={l.nl} voice={l.voice} speaker={l.speaker} />}
          <span>
            <Dutch text={l.nl} />
            {l.en && <span className="en">{l.en}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
