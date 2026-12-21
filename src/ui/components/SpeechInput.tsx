import { useState } from 'react';
import type { SpeechResult } from '../../adapters/speech';
import { useApp } from '../context';
import { useRecorder } from './recorder';

/**
 * Say something in Dutch. Uses live browser recognition, or records and sends to Azure/OpenAI, depending on settings.
 * When neither is possible it says so, and the caller offers typing or self-rating instead.
 */
export function SpeechInput({ expected, onResult }: { expected?: string; onResult: (r: SpeechResult) => void }) {
  const { adapters } = useApp();
  const stt = adapters.stt;
  const rec = useRecorder();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!stt.available()) {
    return <p className="small muted">Speech recognition is not available here. Type your answer, or check Settings for speech options.</p>;
  }

  if (stt.listen) {
    return (
      <div className="row">
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              onResult(await stt.listen!({ expected }));
            } catch (e) {
              setErr((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? (
            <>
              <span className="recdot" /> Listening… speak now
            </>
          ) : (
            '🎙️ Say it'
          )}
        </button>
        {err && <span className="small" role="alert">{err}</span>}
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="row">
        {rec.state === 'recording' ? (
          <button type="button" className="primary" onClick={rec.stop}>
            <span className="recdot" /> Stop
          </button>
        ) : (
          <button type="button" className="primary" disabled={busy || rec.state === 'processing'} onClick={() => void rec.start()}>
            🎙️ Record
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
