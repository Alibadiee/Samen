import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';

/** A Dutch word as it is learnt. De and het each have their own colour, everywhere in the app. */
export function Lemma({ l }: { l: LexemeEntry }) {
  if (!l.article) return <span lang="nl">{lemmaLabel(l)}</span>;
  return (
    <span lang="nl">
      <span className={`art ${l.article}`}>{l.article}</span> {l.lemma}
    </span>
  );
}
