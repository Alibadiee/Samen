import { useRef, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { checkAnswer } from '../../learn/checker';
import { gradeFromResult, produceAnswers, type CardDirection } from '../../learn/srs';
import { IssueList, PersianNote, Speak } from '../components/bits';

type Grade = 1 | 2 | 3 | 4;

function lemmaLabel(l: LexemeEntry): string {
  return l.article ? `${l.article} ${l.lemma}` : l.lemma;
}

function Details({ l }: { l: LexemeEntry }) {
  return (
    <div className="stack small">
      {l.plural && <p>Plural: {l.plural}</p>}
      {l.verb && (
        <p>
          {l.verb.present3} · {l.verb.pastSg}/{l.verb.pastPl} · {l.verb.aux === 'zijn' ? 'is' : 'heeft'} {l.verb.participle}
          {l.verb.separablePrefix && <span className="badge" style={{ marginLeft: 6 }}>separable</span>}
          {l.verb.irregular && <span className="badge warn" style={{ marginLeft: 6 }}>irregular</span>}
        </p>
      )}
      <p>
        <em lang="nl">{l.example.nl}</em> <span className="muted">— {l.example.en}</span>
      </p>
      {l.note && <p className="muted">{l.note}</p>}
      <PersianNote text={l.fa} />
    </div>
  );
}

/**
 * One word card. New words are shown first, then rated. Recognise cards: see the Dutch, think of the meaning, reveal, rate.
 * Produce cards: see the English, type the Dutch (with de/het for nouns); the rating comes from the answer.
 */
export function WordCard({ lexeme: l, direction, isNew, onRated }: { lexeme: LexemeEntry; direction: CardDirection; isNew: boolean; onRated: (g: Grade, ms: number) => void }) {
  const [shown] = useState(() => Date.now());
  const start = useRef(shown);
  const [stage, setStage] = useState<'intro' | 'ask' | 'reveal'>(isNew ? 'intro' : 'ask');
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<ReturnType<typeof checkAnswer> | null>(null);

  const rated = useRef(false);
  // A double click must not record the review twice.
  const rate = (g: Grade) => {
    if (rated.current) return;
    rated.current = true;
    onRated(g, Date.now() - start.current);
  };

  if (stage === 'intro') {
    return (
      <div className="card stack">
        <span className="badge accent">New word</span>
        <p className="nl" style={{ fontSize: '1.8rem' }} lang="nl">
          {lemmaLabel(l)}
        </p>
        <p className="big">{l.en}</p>
        <Speak text={lemmaLabel(l)} autoPlay />
        <Details l={l} />
        <button type="button" className="primary" autoFocus onClick={() => { start.current = Date.now(); setStage('ask'); }}>
          Got it
        </button>
      </div>
    );
  }

  if (direction === 'r') {
    return (
      <div className="card stack">
        <span className="badge">What does it mean?</span>
        <p className="nl" style={{ fontSize: '1.8rem' }} lang="nl">
          {lemmaLabel(l)}
        </p>
        <Speak text={lemmaLabel(l)} />
        {stage === 'ask' ? (
          <button type="button" className="primary" autoFocus onClick={() => setStage('reveal')}>
            Show meaning
          </button>
        ) : (
          <>
            <p className="big">{l.en}</p>
            <Details l={l} />
            <div className="row" role="group" aria-label="How well did you know it?">
              <button type="button" onClick={() => rate(1)}>Didn’t know</button>
              <button type="button" onClick={() => rate(2)}>Hard</button>
              <button type="button" className="primary" autoFocus onClick={() => rate(3)}>Knew it</button>
              <button type="button" onClick={() => rate(4)}>Easy</button>
            </div>
          </>
        )}
      </div>
    );
  }

  const answers = produceAnswers(l);
  return (
    <div className="card stack">
      <span className="badge">Say it in Dutch{l.pos === 'noun' ? ' (with de/het)' : ''}</span>
      <p className="big">{l.en}</p>
      <input
        type="text"
        className={`answer ${result ? (result.verdict === 'wrong' ? 'bad' : 'good') : ''}`}
        aria-label="Dutch word"
        lang="nl"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        value={typed}
        disabled={!!result}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (!result && typed.trim()) setResult(checkAnswer(typed, answers));
          else if (result) rate(gradeFromResult(result.verdict, Date.now() - start.current, 'p'));
        }}
      />
      {!result ? (
        <div className="row">
          <button type="button" className="primary" disabled={!typed.trim()} onClick={() => setResult(checkAnswer(typed, answers))}>
            Check
          </button>
          <button type="button" className="ghost" onClick={() => setResult(checkAnswer('', answers))}>
            I don’t know
          </button>
        </div>
      ) : (
        <div className={`feedback ${result.verdict === 'wrong' ? 'bad' : 'good'}`} role="status">
          <p className="nl">{lemmaLabel(l)}</p>
          {result.verdict === 'accentOnly' && <p>Mind the accents.</p>}
          {typed.trim() && <IssueList issues={result.issues} />}
          <Speak text={lemmaLabel(l)} autoPlay />
          <div className="row">
            <button type="button" className="primary" autoFocus onClick={() => rate(gradeFromResult(result.verdict, Date.now() - start.current, 'p'))}>
              Continue
            </button>
            {result.verdict === 'wrong' && typed.trim() && (
              <button type="button" className="ghost" onClick={() => rate(3)}>
                I was right
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
