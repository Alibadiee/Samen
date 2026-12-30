import { useState } from 'react';
import { useAccount } from '../accountContext';
import { PasswordField, UsernameField } from '../components/LoginFields';
import { useLive, useService } from '../useService';
import { ManageAccounts } from './ManageAccounts';
import { ago, issueText, savedLabel, useNow } from './SyncSettings';

const OFFLINE_TEXT =
  'Samen cannot reach your account right now. Your work is safe on this device and is sent by itself later. If your internet works and nobody opened Samen for a week, its free database may be asleep: the person who manages Samen can wake it on supabase.com.';

export function AccountPanel() {
  const service = useService();
  const account = useAccount();
  const now = useNow(30_000);
  const lastSync = useLive((s) => s.store.getMeta('lastSyncAt'));
  const [username, setUsername] = useState(account.username);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [unsent, setUnsent] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const report = service.lastReport;
  const ended = report?.issues.some((i) => i.kind === 'auth');
  const run = async (what: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await what();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="Account" className="stack">
      <h2>Your account</h2>
      <p>
        Signed in as <strong>{username}</strong>. Sign in with the same username and password on any phone or laptop, and you carry on where you stopped. This browser stays signed in.
      </p>
      <p>
        <strong>{savedLabel(report)}</strong>
        {lastSync ? `, ${ago(lastSync, now)}` : ''}
      </p>
      {report?.issues.map((i, k) => (
        <p key={k} role="status">
          {i.kind === 'auth' ? i.message : i.kind === 'offline' ? OFFLINE_TEXT : issueText(i)}
        </p>
      ))}
      {report?.readOnlyReason && <p role="alert">{report.readOnlyReason}</p>}
      {ended && (
        <form
          className="card soft stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await account.signInAgain(password);
              setPassword('');
            });
          }}
        >
          <PasswordField label="Password" value={password} onChange={setPassword} />
          <button type="submit" className="primary" disabled={busy}>
            Sign in again
          </button>
        </form>
      )}
      <div className="row">
        <button type="button" disabled={busy} onClick={() => void run(async () => setUnsent(!(await account.signOut())))}>
          Switch account or sign out
        </button>
      </div>
      {unsent && (
        <div className="card soft stack" role="alert">
          <p>Some of your practice has not been sent yet. It stays on this device and is sent the next time you sign in here.</p>
          <button type="button" onClick={() => void run(() => account.signOut({ evenIfUnsent: true }))}>
            Sign out anyway
          </button>
        </div>
      )}
      {!ended && <ChangeLogin username={username} onChanged={setUsername} />}
      <details>
        <summary>Lost a device, or leaving Samen?</summary>
        <div className="stack">
          <button type="button" disabled={busy} onClick={() => void run(async () => setUnsent(!(await account.signOut({ everywhere: true }))))}>
            Sign out on all devices
          </button>
          {deleting ? (
            <div className="card soft stack" role="alert">
              <p>This deletes your progress, friends and games for good, on the server and on this device. Download a backup first if you may want it back.</p>
              <div className="row">
                <button type="button" className="danger" disabled={busy} onClick={() => void run(account.deleteAccount)}>
                  Delete my account for good
                </button>
                <button type="button" onClick={() => setDeleting(false)}>
                  Keep my account
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="ghost" onClick={() => setDeleting(true)}>
              Delete my account
            </button>
          )}
        </div>
      </details>
      {err && <p role="alert" className="feedback bad">{err}</p>}
      <ManageAccounts />
    </section>
  );
}

function ChangeLogin({ username, onChanged }: { username: string; onChanged: (username: string) => void }) {
  const account = useAccount();
  const [name, setName] = useState(username);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setSaid(null);
    try {
      await account.changeLogin(current, name, password);
      onChanged(name.trim().toLowerCase());
      setSaid({ ok: true, text: password ? 'Saved. Your other devices ask for the new password.' : 'Saved.' });
      setCurrent('');
      setPassword('');
    } catch (e) {
      setSaid({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <details>
      <summary>Change username or password</summary>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <UsernameField value={name} onChange={setName} hint />
        <PasswordField label="Current password" value={current} onChange={setCurrent} />
        <PasswordField label="New password (leave empty to keep it)" value={password} onChange={setPassword} isNew optional />
        <button type="submit" disabled={busy}>
          Save
        </button>
        {said && <p role={said.ok ? 'status' : 'alert'} className={`feedback ${said.ok ? 'good' : 'bad'}`}>{said.text}</p>}
      </form>
    </details>
  );
}
