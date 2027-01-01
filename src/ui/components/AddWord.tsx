import { useState } from 'react';
import { glossaryFor, lookUp } from '../../learn/glossary';
import { sentencesWith, splitArticle } from '../../learn/ownWords';
import { useApp } from '../context';

const MAX = 60;

/** A word from outside, put in with the others. One the course has already is not made twice: it just comes sooner. */
export function AddWord({ word = '', sentence = '', met }: { word?: string; /** Where it was found. */ sentence?: string; /** Whether a course word (id without a direction) was learnt before. */ met: (id: string) => boolean }) {
  const { learning, profileId, notice } = useApp();
  const [nl, setNl] = useState(word);
  const [en, setEn] = useState('');
  const [example, setExample] = useState(sentence);
  const [exampleEn, setExampleEn] = useState('');
  /** The course word is not the one that was meant. */
  const [other, setOther] = useState(false);
  const { lemma, article } = splitArticle(nl);
  const gloss = lemma ? lookUp(glossaryFor(learning.units), lemma) : undefined;
  const known = other ? undefined : gloss?.word;
  const found = lemma.length > 2 ? sentencesWith(lemma, 1)[0] : undefined;
  const id = known && `w:${known.unitId}:${known.lexeme.id}`;

  const clear = (said: string) => {
    notice(said);
    setNl('');
    setEn('');
    setExample('');
    setExampleEn('');
    setOther(false);
  };
  const save = async () => {
    try {
      if (id) {
        await learning.star(profileId, id, true);
        return clear(met(id) ? `“${gloss!.label}” is in your saved words.` : `“${gloss!.label}” comes with your next new words.`);
      }
      if (!lemma || !en.trim()) return;
      await learning.addWord(profileId, { nl: lemma, en: en.trim(), ...(article && { article }), ...(example.trim() && { example: { nl: example.trim(), en: exampleEn.trim() || en.trim() } }) });
      clear(`“${nl.trim()}” comes with your next new words.`);
    } catch (e) {
      notice((e as Error).message);
    }
  };

  return (
    <form
      className="card stack add-word"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h2>Add a word of your own</h2>
      <p className="small muted">Heard it at work, or read it on a letter? It comes back in your evenings like all the others.</p>
      <label>
        Dutch word or phrase, with de or het if you know it
        <input type="text" lang="nl" autoFocus={!!word} autoComplete="off" spellCheck={false} maxLength={MAX} placeholder="de bezorger" value={nl} onChange={(e) => (setNl(e.target.value), setOther(false))} />
      </label>
      {known ? (
        <div className="note between" role="status">
          <p>
            <strong lang="nl">{gloss!.label}</strong>, {gloss!.en}. Samen has this one, in house {Number(known.unitId.slice(1))}.
          </p>
          <div className="row">
            <button type="submit" className="primary">
              {met(id!) ? 'Save it' : 'Learn it next'}
            </button>
            <button type="button" className="ghost" onClick={() => setOther(true)}>
              I mean another word
            </button>
          </div>
        </div>
      ) : (
        lemma && (
          <>
            <label>
              What it means, in English or Persian
              <input type="text" dir="auto" autoComplete="off" maxLength={120} placeholder={gloss?.en} value={en} onChange={(e) => setEn(e.target.value)} />
            </label>
            {found && !example ? (
              <p className="small muted">
                It gets this sentence: <span lang="nl">{found.nl}</span>
              </p>
            ) : (
              <label>
                The sentence you met it in (if you have it)
                <input type="text" lang="nl" autoComplete="off" maxLength={200} value={example} onChange={(e) => setExample(e.target.value)} />
              </label>
            )}
            {example.trim() && (
              <label>
                What that sentence means
                <input type="text" dir="auto" autoComplete="off" maxLength={200} value={exampleEn} onChange={(e) => setExampleEn(e.target.value)} />
              </label>
            )}
            <div className="row">
              <button type="submit" className="primary" disabled={!en.trim()}>
                Add it
              </button>
            </div>
          </>
        )
      )}
    </form>
  );
}
