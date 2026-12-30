import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Auth } from '../account/auth';
import type { AccountClient } from '../account/client';
import { AccountHub, scopedStorage } from '../account/hub';
import { moveHistory } from '../account/move';
import type { ListableStorage } from '../account/places';
import { Learning } from '../app/learning';
import type { SamenService } from '../app/service';
import { UNITS } from '../content/load';
import { RelayError } from '../sync/relay';
import { AccountContext, type AccountActions } from './accountContext';
import { App, Shell } from './App';
import { PasswordField, UsernameField } from './components/LoginFields';
import { House, isWinter, Rider, riderLook, Scene, Tree } from './street/Scene';
import { Portrait } from './street/Portrait';
import { ServiceContext } from './useService';

export interface AccountDeps {
  auth: Auth;
  client: AccountClient;
  storage: ListableStorage;
  /** This device's storage from before accounts; null when there is none. */
  openOlder: () => Promise<SamenService | null>;
  openAccount: (userId: string, hub: AccountHub) => Promise<SamenService>;
  /** Close one of the above; `erase` also removes its data from this device. */
  close: (s: SamenService, erase?: boolean) => Promise<void>;
}

const JOIN = 'samen.join';
const KEYS = 'samen.providers.v1';
const NEW = 'samen.newlearner';
function newLearner(storage: ListableStorage, profileId: string): string | null {
  const n = JSON.parse(storage.getItem(NEW) ?? 'null') as { id: string; name: string } | null;
  return n?.id === profileId ? n.name : null;
}
const movedKey = (profileId: string) => `samen.moved.${profileId}`;

/** An invite link waits here until its receiver has an account or is signed in. */
export function rememberInvite(storage: ListableStorage, hash: string): boolean {
  const secret = /^#join=([0-9a-f]{32})$/.exec(hash)?.[1];
  if (secret) storage.setItem(JOIN, secret);
  return !!secret;
}

/** How long opening waits for what was done on another device. */
const NEWEST_WAIT_MS = 2_500;

const connected = (friend: string) => `You and ${friend} are connected. Find ${friend} under Play together.`;

interface OlderLearner {
  profileId: string;
  displayName: string;
  xp: number;
  lessons: number;
}

type Stage =
  | { name: 'busy'; text: string }
  | { name: 'signIn'; error?: string; olderHere: boolean; invited: boolean; code?: string }
  | { name: 'whichOne'; learners: OlderLearner[] }
  | { name: 'stillAway' }
  | { name: 'trouble'; error: string }
  | { name: 'ready'; service: SamenService; profileId: string; welcome?: string }
  | { name: 'older'; service: SamenService };

const REASONS: Record<string, string> = {
  invite: 'This invite link was already used or is more than 14 days old. Ask your friend for a new one.',
  'own-invite': 'That is your own invite link. Send it to a friend.',
  code: 'This computer’s older connection is no longer valid. Ask for an invite link.',
  uninvited: 'You need an invite link to make an account.',
};

function Frame({ children }: { children: ReactNode }) {
  const [now] = useState(() => new Date());
  const winter = isWinter(now);
  return (
    <main className="main narrow">
      <section className="stack">
        <Scene width={1000} height={370} now={now} className="welcome-art" front={<><Rider x={390} y={296} look={riderLook('Ali', false)} scale={0.95} arrive /><Rider x={510} y={296} look={riderLook('Negar', true)} scale={0.95} arrive /></>}>
          <Tree x={130} y={286} winter={winter} scale={0.8} />
          <Tree x={880} y={286} winter={winter} scale={0.8} />
          {[1, 2, 3, 4, 5].map((n) => (
            <House key={n} h={{ unitId: `w${n}`, number: n, lit: 7 - (n % 3), lessons: 7, lantern: n % 2 === 0, flowers: n === 2 || n === 4, skipped: false, current: false, built: true }} x={200 + n * 104 - 104} base={286} w={94} snow={winter} />
          ))}
        </Scene>
        {children}
      </section>
    </main>
  );
}

/** Samen with accounts: signs people in, brings older progress along, and opens the app. */
export function AccountRoot({ deps }: { deps: AccountDeps }) {
  const { auth, client, storage } = deps;
  const [stage, setStage] = useState<Stage>({ name: 'busy', text: 'Loading…' });
  const older = useRef<SamenService | null>(null);

  const openOlder = useCallback(async () => (older.current ??= await deps.openOlder()), [deps]);
  const closeOlder = useCallback(async () => {
    const s = older.current;
    older.current = null;
    if (s) await deps.close(s);
  }, [deps]);

  /** Copy a learner from this device's older storage if it holds anything the account has not had from here. */
  const bringAlong = useCallback(
    async (profileId: string) => {
      const from = await openOlder();
      if (!from) return;
      const count = (await from.store.eventsForProfile(profileId)).length;
      if (!count || storage.getItem(movedKey(profileId)) === String(count)) return;
      setStage({ name: 'busy', text: 'Moving your progress to your account…' });
      const { events } = await moveHistory(from, client, profileId);
      storage.setItem(movedKey(profileId), String(events));
      // Keys for Claude and voices were typed on this device by the same person.
      const mine = scopedStorage(storage, auth.session!.user.id);
      const keys = storage.getItem(KEYS);
      if (keys && !mine.getItem(KEYS)) mine.setItem(KEYS, keys);
    },
    [auth, client, openOlder, storage],
  );

  const openApp = useCallback(
    async (profileId: string, opts: { create?: string; welcome?: string } = {}) => {
      const hub = new AccountHub(client, profileId, UNITS, storage);
      const service = await deps.openAccount(auth.session!.user.id, hub);
      hub.attach(service, new Learning(service, UNITS));
      const has = async () => (await service.profileState(profileId)).exists;
      try {
        if (opts.create && !(await has())) await service.createProfile(opts.create, 'tulip', profileId);
        if (!(await has())) {
          setStage({ name: 'busy', text: 'Getting your progress…' });
          const r = await service.syncNow();
          if (!(await has())) {
            await deps.close(service);
            const problem = r?.issues.find((i) => i.kind === 'offline' || i.kind === 'auth' || i.kind === 'error');
            return setStage(problem && 'message' in problem ? { name: 'trouble', error: problem.message } : { name: 'stillAway' });
          }
        } else {
          // Start from the newest progress when the connection is quick; otherwise open with what is here.
          await Promise.race([service.syncNow(), new Promise((r) => setTimeout(r, NEWEST_WAIT_MS))]);
        }
      } catch (e) {
        await deps.close(service);
        throw e;
      }
      auth.rememberProfile(profileId);
      storage.removeItem(NEW);
      await closeOlder();
      setStage({ name: 'ready', service, profileId, ...(opts.welcome && { welcome: opts.welcome }) });
    },
    [auth, client, closeOlder, deps, storage],
  );

  const signInStage = useCallback(
    async (error?: string) => {
      const from = await openOlder();
      // A laptop that shared the older storage may make accounts without an invite.
      const code = (await from?.store.getMeta('relay'))?.code;
      setStage({ name: 'signIn', olderHere: !!from && (await from.profiles()).length > 0, invited: !!storage.getItem(JOIN), ...(code && { code }), ...(error && { error }) });
    },
    [openOlder, storage],
  );

  /** Everything after signing in. Safe to start again at any point. */
  const enter = useCallback(
    async (greeting?: string) => {
      const session = auth.session;
      const secret = storage.getItem(JOIN);
      if (!session || (session.ended && (!session.profileId || secret))) return signInStage();
      try {
        // The usual evening: this device knows who you are, so Samen opens at once, also offline.
        if (session.profileId && !secret) {
          if (!session.ended) {
            const from = await openOlder();
            if (from) await bringAlong(session.profileId).catch((e: unknown) => {
              // Offline tonight: it is tried again next time.
              if (!(e instanceof RelayError)) throw e;
            });
          }
          return await openApp(session.profileId);
        }
        setStage({ name: 'busy', text: 'Opening your account…' });
        let welcome = greeting;
        if (secret) {
          const r = await client.join(session.user.name, { invite: secret });
          storage.removeItem(JOIN);
          if (r.ok && r.friend) welcome = connected(r.friend);
          if (!r.ok) welcome = REASONS[r.reason];
        }
        const me = await client.me();
        if (!me.member) {
          await auth.signOut();
          return signInStage('This account is not in Samen any more.');
        }
        if (me.profileId) {
          await bringAlong(me.profileId);
          // A new learner whose first start was interrupted.
          const create = newLearner(storage, me.profileId);
          return await openApp(me.profileId, { ...(welcome && { welcome }), ...(create && { create }) });
        }
        const from = await openOlder();
        if (from?.isPaired) await from.syncNow();
        const free = from ? (await from.profiles()).filter((p) => !me.taken?.includes(p.profileId)) : [];
        const learners = await Promise.all(
          free.map(async (p) => {
            const st = await from!.profileState(p.profileId);
            return { ...p, xp: st.xpTotal, lessons: Object.keys(st.lessons).length };
          }),
        );
        setStage({ name: 'whichOne', learners });
      } catch (e) {
        setStage({ name: 'trouble', error: (e as Error).message });
      }
    },
    [auth, bringAlong, client, openApp, openOlder, signInStage, storage],
  );

  // Once, also in React's strict mode.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void enter();
  }, [enter]);

  const service = stage.name === 'ready' ? stage.service : null;
  useEffect(() => {
    if (!service) return;
    // Leaving sends what you did; coming back brings what you did elsewhere.
    const sync = () => void service.syncNow();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [service]);

  const signIn = async (username: string, password: string) => {
    await auth.signIn(username, password);
    await enter();
  };
  const register = async (username: string, password: string, code?: string) => {
    const secret = storage.getItem(JOIN);
    const r = await auth.register(username, password, secret ? { invite: secret } : { ...(code && { code }) });
    if (!r.ok) throw new Error(REASONS[r.reason]);
    storage.removeItem(JOIN);
    try {
      await auth.signIn(username, password);
    } catch {
      return signInStage('Your account is ready, but signing in did not work yet. Sign in with your new username and password.');
    }
    await enter(r.friend && connected(r.friend));
  };
  const actions = useMemo<AccountActions | null>(
    () =>
      service && {
        username: auth.session?.user.username ?? '',
        client,
        signInAgain: async (password) => {
          await auth.signIn(auth.session!.user.username, password);
          await service.syncNow();
        },
        changeLogin: async (current, username, password) => {
          await client.changeLogin(current, username, password);
          auth.rememberUsername(username);
        },
        signOut: async ({ everywhere, evenIfUnsent } = {}) => {
          await service.syncNow();
          const unsent = await service.store.hasUnsent();
          if (unsent && !evenIfUnsent) return false;
          await auth.signOut(everywhere);
          // Nothing personal stays behind on a shared device, except work that still has to be sent.
          await deps.close(service, !unsent);
          await signInStage();
          return true;
        },
        deleteAccount: async () => {
          await client.deleteMe();
          auth.forget();
          await deps.close(service, true);
          await signInStage('Your account and everything in it is deleted.');
        },
      },
    [auth, client, deps, service, signInStage],
  );
  const keyStorage = useMemo(() => (service && auth.session ? scopedStorage(storage, auth.session.user.id) : undefined), [auth, service, storage]);

  const claim = async (learner: OlderLearner | null, name?: string) => {
    setStage({ name: 'busy', text: 'Setting up your account…' });
    try {
      const id = learner?.profileId ?? crypto.randomUUID();
      if (!learner) storage.setItem(NEW, JSON.stringify({ id, name }));
      await client.setProfile(id);
      if (learner) await bringAlong(id);
      await openApp(id, learner ? {} : { create: name ?? 'Learner' });
    } catch (e) {
      setStage({ name: 'trouble', error: (e as Error).message });
    }
  };

  switch (stage.name) {
    case 'ready':
      return (
        <ServiceContext.Provider value={stage.service}>
          <AccountContext.Provider value={actions}>
            <Shell key={stage.profileId} service={stage.service} profileId={stage.profileId} storage={keyStorage} {...(stage.welcome && { welcome: stage.welcome })} />
          </AccountContext.Provider>
        </ServiceContext.Provider>
      );
    case 'older':
      return <App service={stage.service} onSignIn={() => void signInStage()} />;
    case 'busy':
      return (
        <main className="main narrow">
          <p role="status">{stage.text}</p>
        </main>
      );
    case 'signIn':
      return (
        <Frame>
          <h1>Welkom bij Samen</h1>
          <p className="welcome-line">{stage.invited ? 'You are invited to learn Dutch together.' : 'Learn Dutch together, one lit window at a time.'}</p>
          <SignIn key={`${stage.invited} ${stage.error}`} error={stage.error} canCreate={stage.invited || !!stage.code} startCreating={stage.invited} onSignIn={signIn} onCreate={(u, p) => register(u, p, stage.code)} />
          <p className="small muted">Your progress is saved to your own account, on every laptop and phone where you sign in. <a href="/privacy.html">Privacy</a></p>
          {stage.olderHere && (
            <>
              <p>The progress already on this computer comes along: after signing in, Samen asks which learner is you.</p>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  const s = older.current;
                  if (s) setStage({ name: 'older', service: s });
                }}
              >
                Not now, carry on without an account
              </button>
            </>
          )}
        </Frame>
      );
    case 'whichOne':
      return (
        <Frame>
          <WhichOne learners={stage.learners} suggested={auth.session?.user.name.split(' ')[0] ?? ''} onPick={(l) => void claim(l)} onNew={(n) => void claim(null, n)} />
        </Frame>
      );
    case 'stillAway':
      return (
        <Frame>
          <h1>Your progress is not here yet</h1>
          <p>Open Samen on the device where you first signed in, wait until it says Up to date, and try again here.</p>
          <button type="button" className="primary" onClick={() => void enter()}>
            Try again
          </button>
        </Frame>
      );
    case 'trouble':
      return (
        <Frame>
          <h1>That did not work yet</h1>
          <p role="alert">{stage.error}</p>
          <div className="row">
            <button type="button" className="primary" onClick={() => void enter()}>
              Try again
            </button>
            <button type="button" onClick={() => void auth.signOut().then(() => signInStage())}>
              Use another account
            </button>
          </div>
        </Frame>
      );
  }
}

function SignIn(p: { error?: string; canCreate: boolean; startCreating: boolean; onSignIn: (username: string, password: string) => Promise<void>; onCreate: (username: string, password: string) => Promise<void> }) {
  const [creating, setCreating] = useState(p.startCreating);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(p.error);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card stack sign-in"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(undefined);
        void (creating ? p.onCreate : p.onSignIn)(username, password)
          .catch((err: unknown) => setError((err as Error).message))
          .finally(() => setBusy(false));
      }}
    >
      <h2>{creating ? 'Make your account' : 'Sign in'}</h2>
      {error && <p role="alert" className="feedback bad">{error}</p>}
      <UsernameField value={username} onChange={setUsername} hint={creating} />
      <PasswordField label="Password" value={password} onChange={setPassword} isNew={creating} />
      <button type="submit" className="primary" disabled={busy}>
        {creating ? 'Make my account' : 'Sign in'}
      </button>
      {p.canCreate ? (
        <button
          type="button"
          className="ghost"
          onClick={() => {
            setCreating(!creating);
            setError(undefined);
          }}
        >
          {creating ? 'I already have an account' : 'I am new, make an account'}
        </button>
      ) : (
        <p className="small muted">New here, or forgot your password? Ask the person who invited you to Samen.</p>
      )}
    </form>
  );
}

function WhichOne({ learners, suggested, onPick, onNew }: { learners: OlderLearner[]; suggested: string; onPick: (l: OlderLearner) => void; onNew: (name: string) => void }) {
  const [picked, setPicked] = useState<OlderLearner | null>(null);
  const [name, setName] = useState(suggested);
  if (picked) {
    return (
      <>
        <h1>You are {picked.displayName}?</h1>
        <p>
          {picked.displayName}’s progress ({picked.xp} XP, {picked.lessons} lessons) moves to your account. This choice is final, so be sure it is you. The copy on this computer stays as it is.
        </p>
        <div className="row">
          <button type="button" className="primary" onClick={() => onPick(picked)}>
            Yes, I am {picked.displayName}
          </button>
          <button type="button" onClick={() => setPicked(null)}>
            Go back
          </button>
        </div>
      </>
    );
  }
  const form = (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onNew(name.trim());
      }}
    >
      <label>
        Your name
        <input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="submit" className="primary">
        Start learning
      </button>
    </form>
  );
  if (!learners.length)
    return (
      <>
        <h1>What shall we call you?</h1>
        {form}
      </>
    );
  return (
    <>
      <h1>Which one is you?</h1>
      <ul className="people">
        {learners.map((l) => (
          <li key={l.profileId}>
            <button type="button" className="person" onClick={() => setPicked(l)}>
              <Portrait name={l.displayName} size={120} />
              {l.displayName}
            </button>
          </li>
        ))}
      </ul>
      <details>
        <summary>None of these, I am new</summary>
        {form}
      </details>
    </>
  );
}
