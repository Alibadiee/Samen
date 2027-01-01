import { STORIES, type Story } from '../../content/stories';
import { stageAt } from '../cast/act';
import { Stage } from '../cast/Stage';
import { useApp } from '../context';
import { StoryPlayer } from '../players/StoryPlayer';
import { watched } from '../watched';

/** A moment from the middle of a story, standing still. */
export function StoryPicture({ story }: { story: Story }) {
  return (
    <div className="still">
      <Stage place={story.place} rain={story.rain} cast={stageAt(story, 2)} label="" />
    </div>
  );
}

/** Someone with headphones on, out for a walk. */
export function EarsPicture() {
  return (
    <div className="still">
      <Stage place="bikes" cast={[{ name: 'Negar', x: 300, pose: 'rest', mood: 'happy', wear: 'headphones', look: 0 }]} label="" />
    </div>
  );
}

/** The little animated stories: pick one, watch it, answer a few questions. */
export function Stories({ id }: { id?: string }) {
  const { go, profileId } = useApp();
  const story = STORIES.find((s) => s.id === id);
  const all = () => go({ name: 'stories' });
  if (story) return <StoryPlayer story={story} onClose={all} onDone={all} />;
  const seen = watched(profileId);
  return (
    <section className="wide">
      <h1>Little stories</h1>
      <p className="lead">Short, funny conversations from everyday life in the Netherlands. Watch, listen and read along.</p>
      <ul className="story-list">
        {STORIES.map((s) => (
          <li key={s.id}>
            <button type="button" className="story-card" onClick={() => go({ name: 'stories', id: s.id })}>
              <StoryPicture story={s} />
              <strong lang="nl">{s.title}</strong>
              <span className="muted">{s.titleEn}</span>
              <span className="row">
                <span className="badge">{s.level}</span>
                {seen.includes(s.id) && <span className="badge good">Watched</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
