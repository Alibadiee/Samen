import { useState } from 'react';
import { useAccount } from '../accountContext';
import { useLive, useService } from '../useService';
import { ago, issueText, statusLabel, useNow } from './SyncSettings';

export function AccountPanel() {
  const service = useService();
  const account = useAccount();
  const now = useNow(30_000);
  const lastSync = useLive((s) => s.store.getMeta('lastSyncAt'));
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
        Signed in as <strong>{account.email}</strong>. Sign in with the same Google account on your phone or another laptop, and your progress is there too.
      </p>
      <p>
        <strong>{statusLabel(report, true)}</strong>
        {lastSync ? `, last synced ${ago(lastSync, now)}` : ''}
      </p>
      {report?.issues.map((i, k) => (
        <p key={k} role="status">
          {i.kind === 'auth' ? i.message : i.kind === 'offline' ? `No connection right now (${i.message}). Your work is saved here and will be sent later.` : issueText(i)}
        </p>
      ))}
      {report?.readOnlyReason && <p role="alert">{report.readOnlyReason}</p>}
      <div className="row">
        {ended ? (
          <button type="button" className="primary" onClick={() => void run(account.signInAgain)}>
            Sign in again
          </button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run(() => service.syncNow())}>
            Sync now
          </button>
        )}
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
    </section>
  );
}
