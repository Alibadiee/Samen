import { useState } from 'react';
import { useLive, useService } from '../useService';
import { BackupPanel } from './BackupPanel';
import { SyncSettings } from './SyncSettings';

export function ProfilePicker({ onPick }: { onPick: (id: string) => void }) {
  const service = useService();
  const profiles = useLive((s) => s.profiles());
  const last = useLive((s) => s.store.getMeta('activeProfileId'));
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <section aria-label="Profiles" className="stack">
      <h1>Who are you?</h1>
      {profiles && last !== undefined && profiles.length > 0 && (
        <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
          {profiles.map((p) => (
            <li key={p.profileId}>
              <button type="button" className="option" autoFocus={p.profileId === last} onClick={() => onPick(p.profileId)}>
                {p.displayName}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setErr(null);
          try {
            onPick(await service.createProfile(name.trim(), 'tulip'));
            setName('');
          } catch (x) {
            setErr((x as Error).message);
          }
        }}
      >
        <label>
          New learner
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <button type="submit" className="primary">
          Add
        </button>
        {err && <p role="alert">{err}</p>}
      </form>
      <details className="card soft">
        <summary>Already learning on another computer, or restoring?</summary>
        <p className="small muted">Connect this computer to bring your learners back, or import a backup file.</p>
        <SyncSettings />
        <BackupPanel />
      </details>
    </section>
  );
}
