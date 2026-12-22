import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useState } from 'react';
import { builtInProject } from '../../sync/connect';
import type { SyncIssue, SyncReport } from '../../sync/engine';
import type { ConnectedDevice } from '../../sync/relay';
import { useLive, useService } from '../useService';

export function statusLabel(r: SyncReport | null, paired: boolean): string {
  if (!paired) return 'Not connected';
  if (!r) return 'Connecting…';
  return { synced: 'Up to date', needsAttention: 'Needs attention', offline: 'Offline, saved here', readOnly: 'Update needed', notConfigured: 'Not connected' }[r.status];
}

/** "just now", "5 minutes ago", "yesterday". */
export function ago(then: number, now: number): string {
  const min = Math.round((now - then) / 60_000);
  if (min < 1) return 'just now';
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (min < 60) return rtf.format(-min, 'minute');
  if (min < 24 * 60) return rtf.format(-Math.round(min / 60), 'hour');
  return rtf.format(-Math.round(min / 1440), 'day');
}

export function issueText(i: SyncIssue): string {
  switch (i.kind) {
    case 'auth':
      return 'The sync code was rejected, or this computer was disconnected. Disconnect here, then open a new connect link from the other computer.';
    case 'offline':
      return `Can't reach Supabase right now (${i.message}). Your work is saved here and will sync later. If this lasts after a break of a week or more, open supabase.com and resume the project.`;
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

function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

function Qr({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { size: n + 8, path: d };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code of the connect link" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

type Invitation = { url: string; words: string; expires: number };

function InviteComputer() {
  const service = useService();
  const now = useNow(5_000);
  const [inv, setInv] = useState<Invitation | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const make = async () => {
    setBusy(true);
    setErr(null);
    setCopied(false);
    try {
      setInv(await service.inviteComputer(location.origin + location.pathname));
    } catch (e) {
      setInv(null);
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const live = inv && inv.expires > now ? inv : null;
  return (
    <div className="card stack">
      <h3>Connect another computer</h3>
      {live ? (
        <>
          <p>Open this link on the other computer. It works once, for {Math.max(1, Math.ceil((live.expires - now) / 60_000))} more minutes.</p>
          <input type="text" readOnly aria-label="Connect link" value={live.url} onFocus={(e) => e.target.select()} />
          <div className="row">
            <button
              type="button"
              className="primary"
              onClick={() =>
                void navigator.clipboard.writeText(live.url).then(
                  () => setCopied(true),
                  () => setErr('Copying was blocked. Select the link and copy it yourself.'),
                )
              }
            >
              {copied ? 'Copied' : 'Copy the link'}
            </button>
            <a className="btn" href={`mailto:?subject=${encodeURIComponent('Connect to Samen')}&body=${encodeURIComponent(`Open this on your computer within 15 minutes:\n\n${live.url}`)}`}>
              Email it
            </a>
          </div>
          {builtInProject() && (
            <p>
              Or type this code there: <strong className="big">{live.words}</strong>
            </p>
          )}
          <details>
            <summary>Show a QR code</summary>
            <Qr text={live.url} />
          </details>
          {/^(localhost|127\.)/.test(location.hostname) && <p className="small muted">Samen runs on this computer only, so the link works on a computer that runs its own copy at the same address.</p>}
        </>
      ) : (
        <>
          <p>{inv ? 'That link has expired.' : 'Make a link, open it on the other computer, and it is connected.'} Nobody signs in.</p>
          <button type="button" className="primary" disabled={busy} onClick={() => void make()}>
            {busy ? 'Making the link…' : 'Make a connect link'}
          </button>
        </>
      )}
      {err && <p role="alert" className="feedback bad">{err}</p>}
    </div>
  );
}

function Computers() {
  const service = useService();
  const now = useNow(60_000);
  const [version, setVersion] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [list, setList] = useState<ConnectedDevice[]>([]);
  useEffect(() => {
    let alive = true;
    // An older Supabase setup has no list; the rest of the page still works.
    service.connectedComputers().then(
      (l) => alive && setList(l),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [service, version]);
  const others = list.filter((d) => !d.current);
  if (!others.length) return null;
  return (
    <div>
      <h3>Other computers</h3>
      <ul className="stack">
        {others.map((d) => (
          <li key={d.id}>
            <span className="row">
              {d.label} <span className="muted small">last connected {ago(d.lastSeen, now)}</span>
              {confirming === d.id ? (
                <>
                  <button
                    type="button"
                    className="danger"
                    onClick={() =>
                      void service.disconnectComputer(d.id).then(
                        () => (setConfirming(null), setVersion((v) => v + 1)),
                        (e: Error) => setErr(e.message),
                      )
                    }
                  >
                    Yes, disconnect it
                  </button>
                  <button type="button" onClick={() => setConfirming(null)}>
                    Keep it
                  </button>
                </>
              ) : (
                <button type="button" className="ghost" onClick={() => setConfirming(d.id)}>
                  Disconnect
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {err && <p role="alert">{err}</p>}
    </div>
  );
}

function ShortCode({ project }: { project: { url: string; key: string } }) {
  const service = useService();
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setErr(null);
        service
          .acceptInvite({ ...project, invite: words })
          .catch((x: Error) => setErr(x.message))
          .finally(() => setBusy(false));
      }}
    >
      <label>
        Code from the other computer
        <input type="text" value={words} onChange={(e) => setWords(e.target.value)} placeholder="fiets-tulp-048" autoComplete="off" spellCheck={false} required />
      </label>
      <button type="submit" className="primary" disabled={busy}>
        {busy ? 'Connecting…' : 'Connect'}
      </button>
      {err && <p role="alert" className="feedback bad">{err}</p>}
    </form>
  );
}

function FirstTime() {
  const service = useService();
  const project = builtInProject();
  const [url, setUrl] = useState(project?.url ?? '');
  const [key, setKey] = useState(project?.key ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const pair = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await service.pair({ url, key, code });
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void pair();
      }}
    >
      {!project && (
        <>
          <p className="small muted">From your Supabase project: Project Settings, API. See docs/SUPABASE-SETUP.md.</p>
          <label>
            Supabase project URL
            <input type="text" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcd1234.supabase.co" required autoComplete="off" />
          </label>
          <label>
            Publishable key
            <input type="text" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sb_publishable_…" required autoComplete="off" spellCheck={false} />
          </label>
        </>
      )}
      <label>
        Sync code
        <input type="text" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? 'Checking…' : 'Pair this computer'}
      </button>
      {msg && <p role="alert">{msg}</p>}
    </form>
  );
}

export function SyncSettings() {
  const service = useService();
  const now = useNow(30_000);
  const relay = useLive((s) => s.store.getMeta('relay'));
  const lastSync = useLive((s) => s.store.getMeta('lastSyncAt'));
  const project = builtInProject();
  const report = service.lastReport;

  return (
    <section aria-label="Sync" className="stack">
      <h2>Connection</h2>
      <p>
        <strong>{statusLabel(report, service.isPaired)}</strong>
        {relay && lastSync ? `, last synced ${ago(new Date(lastSync).getTime(), now)}` : ''}
      </p>
      {report?.issues.map((i, k) => (
        <p key={k} role="status">
          {issueText(i)}
        </p>
      ))}
      {report?.readOnlyReason && <p role="alert">{report.readOnlyReason}</p>}
      {relay ? (
        <>
          <InviteComputer />
          <Computers />
          <div className="row">
            <button type="button" onClick={() => void service.syncNow()}>
              Sync now
            </button>
            <button type="button" onClick={() => void service.unpair()}>
              Disconnect this computer
            </button>
          </div>
        </>
      ) : (
        <>
          <p>If the other computer is connected, open Settings there, make a connect link, and open it here.</p>
          {project && <ShortCode project={project} />}
          <details open={!project}>
            <summary>First computer: connect with the sync code</summary>
            <FirstTime />
          </details>
        </>
      )}
    </section>
  );
}
