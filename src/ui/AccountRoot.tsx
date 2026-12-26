import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Auth, GoogleReturn } from '../account/auth';
import type { AccountClient } from '../account/client';
import { AccountHub, scopedStorage } from '../account/hub';
import { moveHistory } from '../account/move';
import type { ListableStorage } from '../account/places';
import { Learning } from '../app/learning';
import type { SamenService } from '../app/service';
import { UNITS } from '../content/load';
import { RelayError } from '../sync/relay';
import type { ConnectInvite } from '../sync/connect';
import { AccountContext, type AccountActions } from './accountContext';
import { App, Shell } from './App';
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
  goTo: (url: string) => void;
  /** Samen's own address, as registered with Google. */
  home: string;
}

const JOIN = 'samen.join';
const KEYS = 'samen.providers.v1';
const NEW = 'samen.newlearner';
function newLearner(storage: ListableStorage, profileId: string): string | null {
  const n = JSON.parse(storage.getItem(NEW) ?? 'null') as { id: string; name: string } | null;
  return n?.id === profileId ? n.name : null;
}
const movedKey = (profileId: string) => `samen.moved.${profileId}`;

/** An invite link waits here while its owner is away at Google. */
export function rememberInvite(storage: ListableStorage, hash: string): boolean {
  const secret = /^#join=([0-9a-f]{32})$/.exec(hash)?.[1];
  if (secret) storage.setItem(JOIN, secret);
  return !!secret;
}

interface OlderLearner {
  profileId: string;
  displayName: string;
  xp: number;
  lessons: number;
}

type Stage =
  | { name: 'busy'; text: string }
  | { name: 'signIn'; error?: string; olderHere: boolean; invited: boolean }
  | { name: 'notInvited'; reason: string | null }
  | { name: 'whichOne'; learners: OlderLearner[] }
  | { name: 'stillAway' }
  | { name: 'trouble'; error: string }
  | { name: 'ready'; service: SamenService; profileId: string; welcome?: string }
  | { name: 'older'; service: SamenService };

const REASONS: Record<string, string> = {
  invite: 'This invite link was already used or is more than 14 days old. Ask your friend for a new one.',
  'own-invite': 'That is your own invite link. Send it to a friend.',
  code: 'That sync code is not right.',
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
export function AccountRoot({ deps, google, invite }: { deps: AccountDeps; google: GoogleReturn | null; invite?: ConnectInvite | 'broken' | null }) {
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
        } else void service.syncNow();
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
      setStage({ name: 'signIn', olderHere: !!from && (await from.profiles()).length > 0, invited: !!storage.getItem(JOIN), ...(error && { error }) });
    },
    [openOlder, storage],
  );

  /** Everything after signing in. Safe to start again at any point. */
  const enter = useCallback(
    async (typedCode?: string) => {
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
        let welcome: string | undefined;
        if (secret) {
          const r = await client.join(session.user.name, { invite: secret });
          storage.removeItem(JOIN);
          if (r.ok && r.friend) welcome = `You and ${r.friend} are connected. Find ${r.friend} under Play together.`;
          if (!r.ok) {
            const me = await client.me();
            if (!me.member) return setStage({ name: 'notInvited', reason: REASONS[r.reason] ?? null });
            welcome = REASONS[r.reason];
          }
        }
        let me = await client.me();
        if (!me.member) {
          const from = await openOlder();
          const code = typedCode ?? (await from?.store.getMeta('relay'))?.code;
          const r = await client.join(session.user.name, code ? { code } : {});
          if (!r.ok) return setStage({ name: 'notInvited', reason: typedCode ? (REASONS[r.reason] ?? null) : null });
          me = await client.me();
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

  // Once, also in React's strict mode: Google's answer can be used only one time.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      if (google) {
        setStage({ name: 'busy', text: 'Signing you in…' });
        try {
          await auth.finishGoogle(google);
        } catch (e) {
          if (!auth.session) return signInStage((e as Error).message);
        }
      }
      await enter();
    })();
  }, [auth, enter, google, signInStage]);

  const service = stage.name === 'ready' ? stage.service : null;
  useEffect(() => {
    if (!service) return;
    // Leaving sends what you did; coming back brings what you did elsewhere.
    const sync = () => void service.syncNow();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [service]);

  const toGoogle = useCallback(async () => deps.goTo(await auth.googleUrl(deps.home)), [auth, deps]);
  const actions = useMemo<AccountActions | null>(
    () =>
      service && {
        email: auth.session?.user.email ?? '',
        signInAgain: toGoogle,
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
    [auth, client, deps, service, signInStage, toGoogle],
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
      return <App service={stage.service} invite={invite} />;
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
          <p className="welcome-line">{stage.invited ? 'You are invited to learn Dutch together. Sign in to begin.' : 'Learn Dutch together, one lit window at a time.'}</p>
          {stage.error && <p role="alert" className="feedback bad">{stage.error}</p>}
          <button type="button" className="google" onClick={() => void toGoogle()}>
            <GoogleMark />
            Continue with Google
          </button>
          <p className="small muted">Your progress is saved to your own account, on every laptop and phone where you sign in. Samen gets only your name, email address and profile picture. <a href="/privacy.html">Privacy</a></p>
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
    case 'notInvited':
      return (
        <Frame>
          <NotInvited reason={stage.reason} email={auth.session?.user.email ?? ''} onCode={(c) => void enter(c)} onOther={() => void auth.signOut().then(() => signInStage())} />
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

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 32 47 24.6z" />
      <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6l8-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z" />
    </svg>
  );
}

function NotInvited({ reason, email, onCode, onOther }: { reason: string | null; email: string; onCode: (code: string) => void; onOther: () => void }) {
  const [code, setCode] = useState('');
  return (
    <>
      <h1>You need an invite</h1>
      {reason && <p role="alert" className="feedback bad">{reason}</p>}
      <p>
        {email} is not in Samen yet. Ask a friend who uses Samen for an invite link: they find it under <strong>Play together</strong>.
      </p>
      <p>Already learning with Samen on a laptop? Sign in on that laptop first. After that, this device works too.</p>
      <button type="button" onClick={onOther}>
        Use another Google account
      </button>
      <details>
        <summary>I have the old sync code</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCode(code.trim());
          }}
        >
          <label>
            Sync code
            <input type="text" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} required />
          </label>
          <button type="submit">Continue</button>
        </form>
      </details>
    </>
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
