import { useState } from 'react';
import { useLive, useService } from '../useService';

export function ProfilePicker({ onPick }: { onPick: (id: string) => void }) {
  const service = useService();
  const profiles = useLive((s) => s.profiles());
  const [name, setName] = useState('');
  return (
    <section aria-label="Profiles">
      <h1>Who is learning tonight?</h1>
      <ul>
        {profiles?.map((p) => (
          <li key={p.profileId}>
            <button type="button" onClick={() => onPick(p.profileId)}>
              {p.displayName}
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onPick(await service.createProfile(name.trim(), 'tulip'));
          setName('');
        }}
      >
        <label>
          New learner
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <button type="submit">Add</button>
      </form>
    </section>
  );
}
