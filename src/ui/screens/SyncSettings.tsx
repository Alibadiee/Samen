import { useState } from 'react';
import { useLive, useService } from '../useService';
import type { SyncIssue, SyncReport } from '../../sync/engine';

export function statusLabel(r: SyncReport | null, paired: boolean): string {
  if (!paired) return 'Not paired';
  if (!r) return 'Not synced yet';
  return { synced: 'Synced', needsAttention: 'Needs attention', offline: 'Offline', readOnly: 'Update needed', notConfigured: 'Not paired' }[r.status];
}

export function issueText(i: SyncIssue): string {
  switch (i.kind) {
    case 'auth':
      return 'The sync code was rejected. Pair this computer again with the current code.';
    case 'offline':
      return `Can't reach Supabase right now (${i.message}). Your work is saved here and will sync later.`;
    case 'corruptFile':
      return `A sync file is damaged (${i.path}, line ${i.line}). The other computer repairs it on its next sync.`;
    case 'wrongPlace':
      return `A sync file holds data that doesn't belong there (${i.path}). It was ignored.`;
    case 'sequenceGap':
      return `Some progress from the other computer is missing (${i.gap.missing.length} items). Open the app on that computer to re-upload it.`;
    case 'collision':
      return `Two different records share one id (${i.eventId}). One copy was kept on both computers.`;
    case 'error':
      return i.message;
  }
}

export function SyncSettings() {
  const service = useService();
  const relay = useLive((s) => s.store.getMeta('relay'));
  const lastSync = useLive((s) => s.store.getMeta('lastSyncAt'));
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const report = service.lastReport;

  const pair = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await service.pair({ url, key, code });
      setMsg('Paired with your Supabase project.');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Sync">
      <h2>Sync</h2>
      <p>
        Status: <strong>{statusLabel(report, service.isPaired)}</strong>
        {lastSync ? ` · last sync ${new Date(lastSync).toLocaleString()}` : ''}
      </p>
      {report?.issues.map((i, k) => (
        <p key={k} role="status">
          {issueText(i)}
        </p>
      ))}
      {report?.readOnlyReason && <p role="alert">{report.readOnlyReason}</p>}
      {relay ? (
        <>
          <button type="button" onClick={() => void service.syncNow()}>
            Sync now
          </button>
          <button type="button" onClick={() => void service.unpair()}>
            Unpair this computer
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void pair();
          }}
        >
          <p className="small muted">From your Supabase project: Project Settings, API. See docs/SUPABASE-SETUP.md.</p>
          <label>
            Supabase project URL
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcd1234.supabase.co" required autoComplete="off" />
          </label>
          <label>
            Publishable key
            <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="sb_publishable_…" required autoComplete="off" spellCheck={false} />
          </label>
          <label>
            Sync code
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? 'Checking…' : 'Pair this computer'}
          </button>
        </form>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
