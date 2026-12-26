import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConnectInvite } from '../../sync/connect';
import { useService } from '../useService';

/** Shown when Samen is opened from a connect link. Nothing is sent until the person presses Connect, unless `auto`. */
export function ConnectScreen({ invite, auto, onDone }: { invite: ConnectInvite | 'broken'; auto?: boolean; onDone: () => void }) {
  const service = useService();
  const [already] = useState(() => service.isPaired);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const problem = already ? 'This computer is already connected, so there is nothing to do.' : invite === 'broken' ? 'This link is incomplete. Copy the whole link from the other computer.' : null;
  const connect = useCallback(async () => {
    if (invite === 'broken') return;
    setBusy(true);
    setErr(null);
    try {
      await service.acceptInvite(invite);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }, [invite, onDone, service]);
  const started = useRef(false);
  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    void Promise.resolve().then(connect);
  }, [auto, connect]);
  return (
    <section className="card stack center">
      <h1>{already ? 'Already connected' : 'Connect this computer'}</h1>
      <p>{problem ?? 'Your progress here and on the other computer will stay in step. You don’t need to sign in.'}</p>
      {!problem && invite !== 'broken' && (
        <>
          <button
            type="button"
            className="primary big"
            disabled={busy}
            onClick={() => void connect()}
          >
            {busy ? 'Connecting…' : 'Connect'}
          </button>
          <p className="small muted">Progress is stored at {new URL(invite.url).host}. Only continue if you were expecting this link.</p>
        </>
      )}
      {err && <p role="alert" className="feedback bad">{err}</p>}
      <button type="button" className="ghost" disabled={busy} onClick={onDone}>
        {problem ? 'Open Samen' : 'Not now'}
      </button>
    </section>
  );
}
