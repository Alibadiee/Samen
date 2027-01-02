import { useEffect, useRef, useState } from 'react';
import type { SpeechResult } from '../../adapters/speech';
import { useSpeaking } from '../cast/live';
import { useApp } from '../context';
import { useRecorder } from './recorder';

interface SpeechInputProps {
  expected?: string;
  onResult: (r: SpeechResult) => void;
  /** Starts to listen by itself, for who is already speaking in a conversation. */
  auto?: boolean;
  /** They are typing: stop listening. */
  off?: boolean;
  /** The words so far; an empty text when listening starts. Without it they stand beside the button. */
  onWords?: (text: string) => void;
}

/**
 * Say something in Dutch. Uses live browser recognition, or records and sends to Azure/OpenAI, depending on settings.
 * When neither is possible it says so, and the caller offers typing or self-rating instead.
 */
export function SpeechInput(props: SpeechInputProps) {
  const { stt } = useApp().adapters;
  if (!stt.available()) {
    return <p className="small muted">Speech recognition is not available here. Type your answer, or check Settings for speech options.</p>;
  }
  return stt.listen ? <LiveInput {...props} /> : <RecordInput {...props} />;
}

/** The browser listens: the words appear while they are said, and a second press means "that was it". */
function LiveInput({ expected, onResult, auto = false, off = false, onWords }: SpeechInputProps) {
  const { stt, tts } = useApp().adapters;
  const speaking = useSpeaking();
  const [listening, setListening] = useState(false);
  const [words, setWords] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const run = useRef<AbortController>(undefined);
  const finish = useRef<() => void>(undefined);

  const start = async (byItself: boolean) => {
    run.current?.abort();
    const { signal } = (run.current = new AbortController());
    const show = (t: string) => (setWords(t), onWords?.(t));
    if (!byItself) tts.stop();
    setListening(true);
    setErr(null);
    show('');
    try {
      const r = await stt.listen!({ signal, onWords: show, onStart: (f) => (finish.current = f), ...(expected !== undefined && { expected }) });
      if (!signal.aborted) onResult(r);
    } catch (e) {
      // Nobody asked for it, so silence is no mistake: the button is still there.
      if (!signal.aborted && !byItself) setErr((e as Error).message);
    }
    // Also when it was stopped, unless it has started anew.
    if (run.current?.signal === signal) setListening(false);
  };
  const first = useRef(() => void start(true));
  useEffect(() => {
    if (auto) first.current();
    return () => run.current?.abort();
    // Only when it appears: turning it on later is not a reason to start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The microphone would hear the voice of the app.
  useEffect(() => {
    if ((speaking || off) && listening) run.current?.abort();
  }, [speaking, off, listening]);

  return (
    <div className="row live">
      <button type="button" className={`say${listening ? ' on' : ''}`} aria-label={listening ? 'Listening. Press when you are done' : undefined} onClick={() => (listening ? finish.current?.() : void start(false))}>
        {listening ? (
          <>
            <span className="recdot" /> Listening…
          </>
        ) : (
          <>
            <Mic /> Say it
          </>
        )}
      </button>
      {listening && !onWords && words && <span lang="nl">{words}</span>}
      {err && (
        <span className="small" role="alert">
          {err}
        </span>
      )}
    </div>
  );
}

const Mic = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
    <path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15Zm6.5-3.5a1 1 0 0 0-2 0 4.5 4.5 0 0 1-9 0 1 1 0 0 0-2 0 6.5 6.5 0 0 0 5.5 6.42V20.5a1 1 0 0 0 2 0v-2.58a6.5 6.5 0 0 0 5.5-6.42Z" />
  </svg>
);

/** Records first, and sends it to be written out. */
function RecordInput({ expected, onResult }: SpeechInputProps) {
  const stt = useApp().adapters.stt;
  const rec = useRecorder();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <div className="stack">
      <div className="row">
        {rec.state === 'recording' ? (
          <button type="button" className="primary" onClick={rec.stop}>
            <span className="recdot" /> Stop
          </button>
        ) : (
          <button type="button" className="say" disabled={busy || rec.state === 'processing'} onClick={() => void rec.start()}>
            Record yourself
          </button>
        )}
        {rec.url && <audio src={rec.url} controls aria-label="Your recording" />}
        {rec.wav && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                onResult(await stt.transcribe!(rec.wav!, { expected }));
              } catch (e) {
                setErr((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Checking…' : 'Check'}
          </button>
        )}
      </div>
      {(rec.error || err) && (
        <p className="small" role="alert">
          {rec.error ?? err}
        </p>
      )}
    </div>
  );
}

export function PronunciationView({ result }: { result: SpeechResult }) {
  const p = result.pronunciation;
  return (
    <div className="small">
      <p>
        Heard: <em>{result.text || '(nothing)'}</em>
      </p>
      {p && (
        <>
          <p>
            Accuracy {p.accuracy} · completeness {p.completeness}
            {p.fluency !== undefined && <> · fluency {Math.round(p.fluency)}</>}{' '}
            <span className="muted">({p.source === 'azure' ? 'Azure pronunciation score' : 'word match'})</span>
          </p>
          <p>
            {p.words.map((w, i) => (
              <span key={i} className={`badge ${w.error === 'none' ? 'good' : w.error === 'mispronounced' ? 'warn' : 'bad'}`} style={{ marginRight: 4 }} title={w.error}>
                {w.word}
              </span>
            ))}
          </p>
        </>
      )}
    </div>
  );
}
