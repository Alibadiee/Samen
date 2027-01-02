import type { Edit } from '../../learn/proofread';

/** The text as it was written, with what to change in its place. */
export function Marks({ text, edits }: { text: string; edits: readonly Edit[] }) {
  const parts = edits.map((e, i) => (
    <span key={e.from}>
      {text.slice(edits[i - 1]?.to ?? 0, e.from)}
      {e.maybe ? (
        <mark>{e.original}</mark>
      ) : (
        <>
          <s>{e.original}</s> <ins>{e.corrected}</ins>
        </>
      )}
    </span>
  ));
  return (
    <span lang="nl" className="marks">
      {parts}
      {text.slice(edits.at(-1)?.to ?? 0)}
    </span>
  );
}

/** The same changes in a list, with each reason once. */
export function EditList({ edits }: { edits: readonly Edit[] }) {
  const reasons = [...new Set(edits.map((e) => e.explanation))];
  return (
    <ul className="edits">
      {reasons.map((why) => (
        <li key={why}>
          {edits
            .filter((e) => e.explanation === why)
            .map((e) => (
              <span key={e.from} lang="nl" className="edit">
                {e.original} → <strong>{e.corrected}</strong>
                {e.maybe && '?'}
              </span>
            ))}
          <span className="small">{why}</span>
        </li>
      ))}
    </ul>
  );
}
