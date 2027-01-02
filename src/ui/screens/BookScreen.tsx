import { BOOK, CHAPTERS, type Chapter } from '../../content/book';
import { chapterKey, nextChapter } from '../../learn/chapters';
import { Stage } from '../cast/Stage';
import { useApp } from '../context';
import { chapterCast, ChapterPlayer, chapterVoices } from '../players/ChapterPlayer';
import { useLive } from '../useService';

export function ChapterPicture({ chapter }: { chapter: Chapter }) {
  return (
    <div className="still">
      <Stage place={chapter.place} cast={chapterCast(chapter)} voices={chapterVoices(chapter)} label="" />
    </div>
  );
}

/** The book: its chapters in order, with the bookmark at the first one not read. */
export function BookScreen({ id }: { id?: string }) {
  const { go, profileId } = useApp();
  const st = useLive((s) => s.profileState(profileId), [profileId]);
  const chapter = CHAPTERS.find((c) => c.id === id);
  const all = () => go({ name: 'book' });
  if (chapter)
    return (
      <section className="stack runner">
        <ChapterPlayer chapter={chapter} onClose={all} onDone={all} />
      </section>
    );
  if (!st) return <p>Loading…</p>;
  const next = nextChapter(st);
  const read = CHAPTERS.filter((c) => st.exerciseLastWall[chapterKey(c.id)] !== undefined).length;
  return (
    <section className="wide levels">
      <h1 lang="nl">{BOOK.title}</h1>
      <p className="lead">
        {BOOK.about} {CHAPTERS.length} short chapters that grow with your Dutch.
      </p>
      {next ? (
        <div className="card bookmark">
          <ChapterPicture chapter={next} />
          <div className="stack">
            <p className="muted">{read ? `You have read ${read} of ${CHAPTERS.length} chapters.` : 'About five minutes for a chapter.'}</p>
            <h2>
              Chapter {CHAPTERS.indexOf(next) + 1}: <span lang="nl">{next.title}</span>
            </h2>
            <div className="row">
              <button type="button" className="primary big" onClick={() => go({ name: 'book', id: next.id })}>
                {read ? 'Read on' : 'Start the book'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <p className="big">You read the whole book. Read a chapter again any time.</p>
      )}
      {read > 0 && (
        <div>
          <button type="button" className="say" onClick={() => go({ name: 'listen', book: true })}>
            Hear the chapters you read again
          </button>
        </div>
      )}
      <ol className="chapters">
        {CHAPTERS.map((c, i) => {
          const done = st.exerciseLastWall[chapterKey(c.id)] !== undefined;
          return (
            <li key={c.id}>
              <button type="button" className={done ? 'done' : c === next ? 'next' : ''} onClick={() => go({ name: 'book', id: c.id })}>
                <span className="count">{i + 1}</span>
                <span lang="nl">{done || c === next ? c.title : '…'}</span>
                <span className="badge">{c.level}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
