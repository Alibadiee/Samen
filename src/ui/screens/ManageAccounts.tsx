import { useCallback, useEffect, useState } from 'react';
import type { AccountRow } from '../../account/client';
import { useAccount } from '../accountContext';
import { PasswordField, UsernameField } from '../components/LoginFields';
import { ago, useNow } from './SyncSettings';

/** Everyone's accounts, only for the person who manages Samen. The server checks that on every call. */
export function ManageAccounts() {
  const { client } = useAccount();
  const [people, setPeople] = useState<AccountRow[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => setPeople(await client.accounts()), [client]);
  useEffect(() => {
    void (async () => {
      // Not an admin, or no connection now: there is nothing to show.
      const me = await client.me().catch(() => null);
      if (me?.admin) await load().catch((e: unknown) => setErr((e as Error).message));
    })();
  }, [client, load]);

  if (!people) return err ? <p role="alert" className="feedback bad">{err}</p> : null;
  return (
    <section aria-label="Everyone’s accounts" className="stack">
      <h2>Everyone’s accounts ({people.length})</h2>
      <p>Only you see this. You can add someone, change a username, set a new password or delete an account. Nobody can look up an existing password.</p>
      <ul className="accounts">
        {people.map((p) => (
          <Row key={p.id} person={p} onDone={load} />
        ))}
      </ul>
      {adding ? (
        <Add
          onDone={async () => {
            await load();
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button type="button" className="primary" onClick={() => setAdding(true)}>
          Add an account
        </button>
      )}
      {err && <p role="alert" className="feedback bad">{err}</p>}
    </section>
  );
}

/** Runs one change at a time and shows what went wrong. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (what: () => Promise<void>) => {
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
  return { busy, err, run };
}

function Row({ person: p, onDone }: { person: AccountRow; onDone: () => Promise<void> }) {
  const { client } = useAccount();
  const now = useNow(30_000);
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null);
  const [username, setUsername] = useState(p.username ?? '');
  const [password, setPassword] = useState('');
  const { busy, err, run } = useAction();
  const close = async () => {
    await onDone();
    setPassword('');
    setOpen(null);
  };
  return (
    <li className="card stack" aria-label={p.name}>
      <div>
        <h3>{p.name}</h3>
        <p className="muted">
          {p.username ?? 'no username'}
          {p.me ? ' · you, manages Samen' : p.admin ? ' · manages Samen' : ''}
        </p>
        <p className="small muted">
          Since {new Date(p.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} · {p.started ? `last here ${ago(p.lastSeen, now)}` : 'has not started yet'}
        </p>
      </div>
      {!p.me && !open && (
        <div className="row">
          <button type="button" onClick={() => setOpen('edit')}>
            Change
          </button>
          <button type="button" className="ghost" onClick={() => setOpen('delete')}>
            Delete
          </button>
        </div>
      )}
      {open === 'edit' && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await client.editAccount(p.id, username, password);
              await close();
            });
          }}
        >
          <UsernameField value={username} onChange={setUsername} hint someoneElse />
          <PasswordField label="New password (leave empty to keep it)" value={password} onChange={setPassword} isNew optional />
          <div className="row">
            <button type="submit" className="primary" disabled={busy}>
              Save
            </button>
            <button type="button" onClick={() => setOpen(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {open === 'delete' && (
        <div className="card soft stack" role="alert">
          <p>
            Delete {p.name}’s account for good? Their progress, friends and games go too, and this cannot be undone.
          </p>
          <div className="row">
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await client.deleteAccount(p.id);
                  await onDone();
                })
              }
            >
              Delete {p.name}’s account
            </button>
            <button type="button" onClick={() => setOpen(null)}>
              Keep it
            </button>
          </div>
        </div>
      )}
      {err && <p role="alert" className="feedback bad">{err}</p>}
    </li>
  );
}

function Add({ onDone, onCancel }: { onDone: () => Promise<void>; onCancel: () => void }) {
  const { client } = useAccount();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { busy, err, run } = useAction();
  return (
    <form
      className="card stack"
      aria-label="New account"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await client.addAccount(name, username, password);
          await onDone();
        });
      }}
    >
      <h3>New account</h3>
      <label>
        Name
        <input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" required />
      </label>
      <UsernameField value={username} onChange={setUsername} hint someoneElse />
      <PasswordField label="First password" value={password} onChange={setPassword} isNew />
      <p className="small muted">Give them the username and password yourself. They can change both under Settings. You two are friends in Samen from the start.</p>
      <div className="row">
        <button type="submit" className="primary" disabled={busy}>
          Add account
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      {err && <p role="alert" className="feedback bad">{err}</p>}
    </form>
  );
}
