import { useEffect, useRef, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';
import { checkAnswer, goodEnough, retryHint, type CheckResult } from '../../learn/checker';
import { gradeFromResult, produceAnswers, type CardDirection } from '../../learn/srs';
import { Continue, Dock } from '../components/Dock';
import { Dutch } from '../components/Dutch';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { playSound } from '../sound';
import { countAnswer } from '../streak';
import { CardVoice, IssueList, Listen, Speak } from '../components/bits';
import { Star } from '../components/Star';
import { useApp } from '../context';
import { Teacher, teacherFor } from '../cast/Teacher';
import { FlipCard, type Push } from './FlipCard';

type Grade = 1 | 2 | 3 | 4;

/** A sentence with the word, its sound and its meaning. */
export function Examples({ l }: { l: LexemeEntry }) {
  return (
    <ul className="examples">
      {[l.example, ...(l.more ?? [])].map((x) => (
        <li key={x.nl}>
          <Listen text={x.nl} />
          <span>
            <Dutch className="example" text={x.nl} />
            <br />
            <span className="muted">{x.en}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What there is to know about a word: its forms, sentences and notes. */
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
      <Examples l={l} />
      {l.note && <p className="muted">{l.note}</p>}
    </div>
  );
}

/** The back of a flashcard: the word again, small, and everything about it. */
export function WordBack({ l }: { l: LexemeEntry }) {
  const { showPersian } = useApp();
  return (
    <>
      <p className="card-nl">
        <Pic l={l} /> <Lemma l={l} /> <Listen text={lemmaLabel(l)} />
      </p>
      <p className="big">{l.en}</p>
      {l.fa && showPersian && (
        <p className="card-fa" lang="fa" dir="rtl">
          {l.fa}
        </p>
      )}
      <WordDetails l={l} />
    </>
  );
}

/**
 * One card to review. Recognise cards: see the Dutch, think of the meaning, turn it over, rate. Produce cards: see the
 * English and type the Dutch (with de/het for nouns); the rating comes from the answer. Phrases are said aloud instead of
 * typed, because there is more than one good way to write most of them.
 */
export function WordCard({ id, lexeme: l, direction, onRated }: { /** Card id without a direction, for the star. */ id?: string; lexeme: LexemeEntry; direction: CardDirection; onRated: (g: Grade, ms: number) => void }) {
  const { adapters } = useApp();
  const [start] = useState(() => Date.now());
  const [flipped, setFlipped] = useState(false);
  const [turned, setTurned] = useState(false);
  const [typed, setTyped] = useState('');
  const [tried, setTried] = useState<{ text: string; hint: string } | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [row, setRow] = useState(0);
  const flips = direction === 'r' || l.pos === 'phrase';

  const rated = useRef(false);
  // A double click must not record the review twice.
  const rate = (g: Grade) => {
    if (rated.current) return;
    rated.current = true;
    onRated(g, Date.now() - start);
  };
  const flip = () => {
    setFlipped(!flipped);
    setTurned(true);
  };

  // 1 to 4 rate a card, as the buttons are ordered.
  useEffect(() => {
    if (!turned) return;
    const onKey = (e: KeyboardEvent) => {
      const g = Number(e.key);
      if (g >= 1 && g <= 4 && !e.ctrlKey && !e.metaKey && !e.altKey) rate(g as Grade);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const star = id && <Star id={id} label={lemmaLabel(l)} />;

  if (flips) {
    const face = teacherFor(adapters.tts, lemmaLabel(l));
    return (
      <div className="card play">
        <div className="play-body deck">
          <CardVoice value={face.gender}>
            <div className="teach">
              <Teacher tts={adapters.tts} face={face} word={lemmaLabel(l)} doing={flipped ? 'check' : 'ask'} />
          <div className="table" data-left={1}>
            <FlipCard
              flipped={flipped}
              onFlip={flip}
              // Pushing a card away before looking says nothing about knowing it.
              {...(turned && { onPush: (to: Push) => rate(to === 'on' ? 3 : 1) })}
              corner={star}
              front={
                <>
                  <h2>{direction === 'r' ? 'What does it mean?' : 'How do you say this in Dutch?'}</h2>
                  {direction === 'p' && <Pic l={l} size="m" />}
                  <p className={`headword${(direction === 'r' ? lemmaLabel(l) : l.en).length > 18 ? ' long' : ''}`}>{direction === 'r' ? <Lemma l={l} /> : l.en}</p>
                  {direction === 'r' && <Speak text={lemmaLabel(l)} autoPlay />}
                </>
              }
              back={<WordBack l={l} />}
            />
          </div>
            </div>
          </CardVoice>
          {turned && <p className="small muted center deck-help">Swipe right if you knew it, left if you did not.</p>}
        </div>
        <Dock
          actions={
            !turned ? (
              <button type="button" className="primary" autoFocus onClick={flip}>
                Show {direction === 'r' ? 'meaning' : 'the Dutch'}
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
  const check = (text: string, last = false) => {
    const r = checkAnswer(text, answers, [], 'nothing');
    // One more try after a wrong answer, unless nothing was changed.
    if (!goodEnough(r) && !last && !tried) return setTried({ text, hint: retryHint(text, r) });
    playSound(goodEnough(r) ? 'right' : 'wrong');
    setRow(countAnswer(goodEnough(r)));
    setResult(r);
  };
  const ok = !!result && goodEnough(result);
  // Right on the second try, or with a slip, still comes back soon.
  const go = () => result && rate(ok && (tried || result.slip) ? 2 : gradeFromResult(result.verdict, Date.now() - start, 'p'));
  return (
    <div className="card play">
      <div className="play-body stack word">
        {star && <div className="corner">{star}</div>}
        <h2>Say it in Dutch{l.pos === 'noun' ? ', with de or het' : ''}</h2>
        <Pic l={l} size="l" />
        <p className="headword">{l.en}</p>
        <input
          type="text"
          className={`answer ${result ? (ok ? 'good' : 'bad') : ''}`}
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
          {...(tried && { tone: 'warn' as const, title: 'Not yet. Try once more.', coach: { seed: l.id } })}
          actions={
            <>
              <button type="button" className="ghost" onClick={() => check(tried?.text ?? '', true)}>
                {tried ? 'Show the answer' : 'I don’t know'}
              </button>
              <button type="button" className="primary" disabled={!typed.trim()} onClick={() => check(typed)}>
                Check
              </button>
            </>
          }
        >
          {tried && <p>{tried.hint}</p>}
        </Dock>
      ) : (
        <Dock
          coach={{ seed: l.id, row }}
          tone={ok ? 'good' : 'bad'}
          title={!ok ? 'Not quite.' : result.slip ? 'Good, with a small slip' : 'Goed zo!'}
          actions={
            <>
              {!ok && typed.trim() && (
                <button type="button" className="ghost" onClick={() => rate(3)}>
                  I was right
                </button>
              )}
              <Continue auto={ok && !tried && !result.slip && result.verdict === 'correct'} onPress={go} />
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
