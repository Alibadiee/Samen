import { createContext, useContext, useEffect, useState } from 'react';
import type { CheckIssue } from '../../learn/checker';
import { useApp } from '../context';

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}

/** "+12 XP" rising over the screen. */
export function XpBurst({ amount, onDone }: { amount: number; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 1200);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="burst" aria-live="polite">
      <span>+{amount} XP</span>
    </div>
  );
}

/** The voice of the character beside a flashcard, for everything on that card. */
export const CardVoice = createContext<'female' | 'male' | undefined>(undefined);

/** A small round button that says a line, for places with several of them. */
export function Listen({ text, voice: own, speaker }: { text: string; voice?: 'female' | 'male'; speaker?: string }) {
  const { adapters } = useApp();
  const voice = useContext(CardVoice);
  return (
    <button type="button" className="listen" aria-label={`Listen: ${text}`} onClick={() => void adapters.tts.speak(text, { voice: own ?? voice, speaker }).catch(() => {})}>
      <SoundIcon />
    </button>
  );
}

const SoundIcon = () => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 9v6h4l6 5V4L7 9zM16 8.2v7.6a4.5 4.5 0 0 0 0-7.6zM16 3.6v2.2a6.9 6.9 0 0 1 0 12.4v2.2a9 9 0 0 0 0-16.8z" />
  </svg>
);

/** Play Dutch text aloud. Shows the text as a fallback when no voice is available. */
export function Speak({ big = false, text, voice, speaker, label = 'Listen', autoPlay = false, showTextOnFail = true, onPlay }: { text: string; /** A large round button, for tasks that are about listening. */ big?: boolean; voice?: 'female' | 'male'; speaker?: string; label?: string; autoPlay?: boolean; showTextOnFail?: boolean; onPlay?: () => void }) {
  const { adapters } = useApp();
  const cardVoice = useContext(CardVoice);
  const [failed, setFailed] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const play = async (rate: number) => {
    onPlay?.();
    setPlaying(true);
    try {
      await adapters.tts.speak(text, { voice: voice ?? cardVoice, rate, speaker });
      setFailed(null);
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setPlaying(false);
    }
  };
  useEffect(() => {
    if (!autoPlay) return;
    // Play once the screen has shown the exercise; stop if it moves on.
    const t = setTimeout(() => void play(1), 150);
    return () => {
      clearTimeout(t);
      adapters.tts.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, autoPlay]);
  return (
    <span className={`row speak${big ? ' big-speak' : ''}${playing ? ' playing' : ''}`}>
      <button type="button" onClick={() => void play(1)} disabled={playing} aria-label={`${label}: play`}>
        <SoundIcon />
        {label && ` ${label}`}
      </button>
      <button type="button" className="chip" onClick={() => void play(0.7)} disabled={playing} aria-label={`${label}: play slowly`}>
        Slow
      </button>
      {failed && (
        <span className="small muted" role="status">
          {failed}
          {showTextOnFail && (
            <>
              {' '}
              Text: <em>{text}</em>
            </>
          )}
        </span>
      )}
    </span>
  );
}

export function PersianNote({ text, shown = false }: { text?: string; /** Always there, without a button. */ shown?: boolean }) {
  const { showPersian } = useApp();
  const [open, setOpen] = useState(false);
  if (!text || !showPersian) return null;
  const note = (
    <div className="persian" lang="fa">
      {/* Dutch words inside keep their own direction, and short ones stay on one line. */}
      {text.split(/([A-Za-zÀ-ÿ’'][A-Za-zÀ-ÿ’' ,?-]*[A-Za-zÀ-ÿ?])/).map((t, i) => (i % 2 ? <bdi key={i} lang="nl" className={t.length < 22 ? 'word' : undefined}>{t}</bdi> : t))}
    </div>
  );
  if (shown) return note;
  return (
    <div>
      <button type="button" className="chip" aria-expanded={open} onClick={() => setOpen(!open)}>
        فارسی note
      </button>
      {open && note}
    </div>
  );
}

export function IssueList({ issues }: { issues: CheckIssue[] }) {
  if (!issues.length) return null;
  return (
    <ul>
      {issues.map((i, k) => (
        <li key={k}>{i.message}</li>
      ))}
    </ul>
  );
}

const SKILL_LABEL: Record<string, string> = { listening: 'Listening', speaking: 'Speaking', reading: 'Reading', writing: 'Writing', grammar: 'Grammar' };

/** Five-axis skill radar; values are unit positions 0 to 32. */
export function SkillRadar({ values }: { values: { skill: string; position: number }[] }) {
  const size = 240;
  const c = size / 2;
  const r = 85;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / values.length;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v] as const;
  };
  const poly = (v: (i: number) => number) => values.map((_, i) => pt(i, v(i)).join(',')).join(' ');
  return (
    <svg className="radar" viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={`Skills: ${values.map((v) => `${v.skill} unit ${v.position}`).join(', ')}`}>
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <polygon key={g} className="grid-line" points={poly(() => g)} />
      ))}
      <polygon className="area" points={poly((i) => Math.max(0.04, Math.min(1, values[i]!.position / 32)))} />
      {values.map((v, i) => {
        const [x, y] = pt(i, 1.2);
        return (
          <text key={v.skill} x={x} y={y} textAnchor="middle" dominantBaseline="middle">
            {SKILL_LABEL[v.skill] ?? v.skill}
          </text>
        );
      })}
    </svg>
  );
}

export function Notice({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="feedback warn row" role="status">
      <span style={{ flex: 1 }}>{text}</span>
      <button type="button" className="ghost" onClick={onClose}>
        Close
      </button>
    </div>
  );
}
