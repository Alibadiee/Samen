import { useEffect, useRef, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';
import { checkAnswer } from '../../learn/checker';
import { gradeFromResult, produceAnswers, type CardDirection } from '../../learn/srs';
import { Dock } from '../components/Dock';
import { Dutch } from '../components/Dutch';
import { Lemma } from '../components/Lemma';
import { playSound } from '../sound';
import { IssueList, PersianNote, Speak } from '../components/bits';

type Grade = 1 | 2 | 3 | 4;

export function WordDetails({ l }: { l: LexemeEntry }) {
  return (
    <div className="stack small">
      {l.plural && <p>Plural: {l.plural}</p>}
      {l.verb && (
        <p>
          {l.verb.present3} · {l.verb.pastSg}/{l.verb.pastPl} · {l.verb.aux === 'zijn' ? 'is' : l.verb.aux === 'hebben' ? 'heeft' : 'heeft of is'} {l.verb.participle}
          {l.verb.separablePrefix && <span className="badge" style={{ marginLeft: 6 }}>separable</span>}
          {l.verb.irregular && <span className="badge warn" style={{ marginLeft: 6 }}>irregular</span>}
        </p>
      )}
      <p>
        <Dutch className="example" text={l.example.nl} />
        <br />
        <span className="muted">{l.example.en}</span>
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

  // 1 to 4 rate a card, as the buttons are ordered.
  useEffect(() => {
    if (stage !== 'reveal') return;
    const onKey = (e: KeyboardEvent) => {
      const g = Number(e.key);
      if (g >= 1 && g <= 4 && !e.ctrlKey && !e.metaKey && !e.altKey) rate(g as Grade);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (stage === 'intro') {
    return (
      <div className="card play">
        <div className="play-body stack word">
          <span className="badge accent">New word</span>
          <p className="headword">
            <Lemma l={l} />
          </p>
          <p className="big">{l.en}</p>
          <Speak text={lemmaLabel(l)} autoPlay />
          <WordDetails l={l} />
        </div>
        <Dock
          actions={
            <button type="button" className="primary" autoFocus onClick={() => { start.current = Date.now(); setStage('ask'); }}>
              Got it
            </button>
          }
        />
      </div>
    );
  }

  if (direction === 'r') {
    return (
      <div className="card play">
        <div className="play-body stack word">
          <h2>What does it mean?</h2>
          <p className="headword">
            <Lemma l={l} />
          </p>
          <Speak text={lemmaLabel(l)} />
          {stage === 'reveal' && (
            <>
              <p className="big">{l.en}</p>
              <WordDetails l={l} />
            </>
          )}
        </div>
        <Dock
          actions={
            stage === 'ask' ? (
              <button type="button" className="primary" autoFocus onClick={() => setStage('reveal')}>
                Show meaning
              </button>
            ) : (
              <div className="rate" role="group" aria-label="How well did you know it?">
                <button type="button" onClick={() => rate(1)}>Didn’t know</button>
                <button type="button" onClick={() => rate(2)}>Hard</button>
                <button type="button" className="primary" autoFocus onClick={() => rate(3)}>Knew it</button>
                <button type="button" onClick={() => rate(4)}>Easy</button>
              </div>
            )
          }
        />
      </div>
    );
  }

  const answers = produceAnswers(l);
  const check = (text: string) => {
    const r = checkAnswer(text, answers);
    playSound(r.verdict === 'wrong' ? 'wrong' : 'right');
    setResult(r);
  };
  const go = () => result && rate(gradeFromResult(result.verdict, Date.now() - start.current, 'p'));
  return (
    <div className="card play">
      <div className="play-body stack word">
        <h2>Say it in Dutch{l.pos === 'noun' ? ', with de or het' : ''}</h2>
        <p className="headword">{l.en}</p>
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
            if (!result && typed.trim()) check(typed);
          }}
        />
      </div>
      {!result ? (
        <Dock
          actions={
            <>
              <button type="button" className="ghost" onClick={() => check('')}>
                I don’t know
              </button>
              <button type="button" className="primary" disabled={!typed.trim()} onClick={() => check(typed)}>
                Check
              </button>
            </>
          }
        />
      ) : (
        <Dock
          tone={result.verdict === 'wrong' ? 'bad' : 'good'}
          title={result.verdict === 'wrong' ? 'Not quite.' : 'Goed zo!'}
          actions={
            <>
              {result.verdict === 'wrong' && typed.trim() && (
                <button type="button" className="ghost" onClick={() => rate(3)}>
                  I was right
                </button>
              )}
              <button type="button" className="primary" autoFocus onClick={go}>
                Continue
              </button>
            </>
          }
        >
          <p className="nl">
            <Lemma l={l} /> <Speak text={lemmaLabel(l)} autoPlay label="" />
          </p>
          {result.verdict === 'accentOnly' && <p>Mind the accents.</p>}
          {typed.trim() && <IssueList issues={result.issues} />}
        </Dock>
      )}
    </div>
  );
}
