import { useState } from 'react';
import { House, isWinter, Rider, riderLook, Scene, Tree } from '../street/Scene';
import { useLive, useService } from '../useService';
import { Portrait } from '../street/Portrait';
import { BackupPanel } from './BackupPanel';
import { SyncSettings } from './SyncSettings';

export function ProfilePicker({ onPick }: { onPick: (id: string) => void }) {
  const service = useService();
  const profiles = useLive((s) => s.profiles());
  const last = useLive((s) => s.store.getMeta('activeProfileId'));
  const [now] = useState(() => new Date());
  const winter = isWinter(now);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const form = (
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
        <input type="text" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      </label>
      <button type="submit" className="primary">
        Add
      </button>
      {err && <p role="alert">{err}</p>}
    </form>
  );
  return (
    <section aria-label="Profiles" className="stack">
      <Scene width={1000} height={370} now={now} className="welcome-art" front={<><Rider x={390} y={296} look={riderLook('Ali', false)} scale={0.95} arrive /><Rider x={510} y={296} look={riderLook('Negar', true)} scale={0.95} arrive /></>}>
        <Tree x={130} y={286} winter={winter} scale={0.8} />
        <Tree x={880} y={286} winter={winter} scale={0.8} />
        {[1, 2, 3, 4, 5].map((n) => (
          <House key={n} h={{ unitId: `w${n}`, number: n, lit: 7 - (n % 3), lessons: 7, lantern: n % 2 === 0, flowers: n === 2 || n === 4, skipped: false, current: false, built: true }} x={200 + n * 104 - 104} base={286} w={94} snow={winter} />
        ))}
      </Scene>
      {profiles?.length === 0 && <p className="welcome-line">Welkom bij Samen. Learn Dutch together, one lit window at a time.</p>}
      <h1>Who are you?</h1>
      {profiles && last !== undefined && profiles.length > 0 && (
        <ul className="people">
          {profiles.map((p) => (
            <li key={p.profileId}>
              <button type="button" className="person" autoFocus={p.profileId === last} onClick={() => onPick(p.profileId)}>
                <Portrait name={p.displayName} size={120} />
                {p.displayName}
              </button>
            </li>
          ))}
        </ul>
      )}
      {profiles && profiles.length > 1 ? (
        <details>
          <summary>Someone else is learning too</summary>
          {form}
        </details>
      ) : (
        form
      )}
      <details className="card soft">
        <summary>Already learning on another computer, or restoring?</summary>
        <p className="small muted">Connect this computer to bring your learners back, or import a backup file.</p>
        <SyncSettings />
        <BackupPanel />
      </details>
    </section>
  );
}
