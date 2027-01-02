import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeyStore, type KeyValueStorage } from '../adapters/keys';
import { OfflineLlm } from '../adapters/llm';
import { buildAdapters, type Adapters } from '../adapters/registry';
import { WebSpeechStt, WebSpeechTts } from '../adapters/speech';
import { Learning } from '../app/learning';
import type { SamenService } from '../app/service';
import { UNITS } from '../content/load';
import { Notice } from './components/bits';
import { Mishap } from './components/Mishap';
import { GameInvite } from './components/GameInvite';
import { AppContext, type AppCtx, type Route } from './context';
import { readRoute, writeRoute } from './history';
import type { ConnectInvite } from '../sync/connect';
import { ConnectScreen } from './screens/ConnectScreen';
import { BookScreen } from './screens/BookScreen';
import { Coop } from './screens/Coop';
import { Friends } from './screens/Friends';
import { Gym } from './screens/Gym';
import { Home } from './screens/Home';
import { LessonRunner } from './screens/LessonRunner';
import { ListenAlong } from './screens/ListenAlong';
import { Placement } from './screens/Placement';
import { ProfilePicker } from './screens/ProfilePicker';
import { Report } from './screens/Report';
import { EveningRunner } from './screens/EveningRunner';
import { Saved } from './screens/Saved';
import { Settings } from './screens/Settings';
import { Stories } from './screens/Stories';
import { Sounds } from './screens/Sounds';
import { Street } from './screens/Street';
import { Talks } from './screens/Talks';
import { Trouble } from './screens/Trouble';
import { Words } from './screens/Words';
import { withMouths } from './cast/live';
import { ServiceContext, useLive } from './useService';

const NAV: { route: Route; label: string; /** On a phone, where five have to fit. */ short?: string; /** Its picture, drawn in lines on 24 by 24. */ icon: string }[] = [
  { route: { name: 'home' }, label: 'Tonight', icon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5ZM16 4v4M14 6h4' },
  { route: { name: 'units' }, label: 'Lessons', icon: 'M4 21V10l5-5 5 5v11M14 12l3-3 3 3v9M2 21h20M8 21v-5h2v5M8 12h2' },
  { route: { name: 'words' }, label: 'Words', icon: 'M8 3h11a1 1 0 0 1 1 1v13M4 7h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM7 17l2.5-6 2.5 6M8 15h3' },
  { route: { name: 'coop' }, label: 'Play together', short: 'Together', icon: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.4M18 14a6.5 6.5 0 0 1 3.5 6' },
  { route: { name: 'report' }, label: 'Progress', icon: 'M4 20V13M10 20V9M16 20V5M22 20H2' },
];

/** Screens reached from the nav stay highlighted while you are inside them. */
function navSection(r: Route): Route['name'] {
  if (r.name === 'session' || r.name === 'placement' || r.name === 'stories' || r.name === 'talks' || r.name === 'book' || r.name === 'gym' || r.name === 'sounds' || r.name === 'listen') return 'home';
  if (r.name === 'lesson') return 'units';
  if (r.name === 'trouble' || r.name === 'saved') return 'words';
  return r.name;
}

function memoryStorage(): KeyValueStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

export function browserStorage(): KeyValueStorage {
  try {
    const s = globalThis.localStorage;
    s.setItem('samen.probe', '1');
    s.removeItem('samen.probe');
    return s;
  } catch {
    // Private windows can refuse storage. Keys then last only for this tab.
    return memoryStorage();
  }
}

const OFFLINE: Adapters = { llm: new OfflineLlm(), tts: withMouths(new WebSpeechTts()), stt: new WebSpeechStt() };

function Screen({ route, signedIn }: { route: Route; signedIn: boolean }) {
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'session':
      return <EveningRunner />;
    case 'units':
      return <Street />;
    case 'lesson':
      return <LessonRunner key={`${route.unitId}/${route.lessonId}`} unitId={route.unitId} lessonId={route.lessonId} />;
    case 'placement':
      return <Placement />;
    case 'report':
      return <Report />;
    case 'coop':
      return signedIn ? <Friends key={route.join ?? route.play} join={route.join} play={route.play} evening={route.evening} /> : <Coop key={route.join} join={route.join} />;
    case 'words':
      return <Words key={route.add} add={route.add} sentence={route.sentence} />;
    case 'trouble':
      return <Trouble />;
    case 'saved':
      return <Saved />;
    case 'stories':
      return <Stories key={route.id} id={route.id} />;
    case 'talks':
      return <Talks key={route.id} id={route.id} />;
    case 'book':
      return <BookScreen key={route.id} id={route.id} />;
    case 'gym':
      return <Gym key={route.id} id={route.id} />;
    case 'sounds':
      return <Sounds key={route.id} id={route.id} />;
    case 'listen':
      return <ListenAlong key={`${!!route.book}${route.mode ?? ''}`} onlyBook={route.book} mode={route.mode} />;
    case 'settings':
      return <Settings />;
  }
}

export function Shell({ service, profileId, storage, welcome, onSwitch, onSignIn }: { service: SamenService; profileId: string; storage?: KeyValueStorage; welcome?: string; onSwitch?: () => void; onSignIn?: () => void }) {
  const [route, setRoute] = useState<Route>(() => readRoute(globalThis.history?.state, profileId) ?? { name: 'home' });
  const at = useRef(route);
  const [notes, setNotes] = useState<string[]>(welcome ? [welcome] : []);
  const [keys] = useState(() => new KeyStore(storage ?? browserStorage()));
  const [adapters, setAdapters] = useState<Adapters>(OFFLINE);
  const learning = useMemo(() => new Learning(service, UNITS), [service]);
  const signedIn = !!service.account;
  const st = useLive((s) => s.profileState(profileId), [profileId]);

  const notice = useCallback((text: string) => setNotes((n) => (n.includes(text) ? n : [...n, text].slice(-3))), []);

  const reloadAdapters = useCallback(async () => {
    try {
      const built = await buildAdapters(keys.config, {
        units: UNITS,
        storage: browserStorage(),
        onAiFallback: (_task, err) => notice(`Claude was not available (${err.reason}), so this was marked offline.`),
      });
      setAdapters({ ...built, tts: withMouths(built.tts) });
    } catch (e) {
      setAdapters(OFFLINE);
      notice(`AI and voice settings could not load: ${(e as Error).message}. Using offline marking and browser voices.`);
    }
  }, [keys, notice]);

  useEffect(() => {
    // Build once on mount; the KeysPanel calls reloadAdapters after each change.
    const t = setTimeout(() => void reloadAdapters(), 0);
    return () => clearTimeout(t);
  }, [reloadAdapters]);

  const go = useCallback(
    (r: Route) => {
      writeRoute(at.current, r, profileId);
      at.current = r;
      setRoute(r);
      globalThis.scrollTo?.({ top: 0 });
    },
    [profileId],
  );
  useEffect(() => {
    writeRoute(at.current, at.current, profileId);
    const onPop = (e: PopStateEvent) => {
      const r = readRoute(e.state, profileId) ?? { name: 'home' };
      at.current = r;
      setRoute(r);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [profileId]);

  const starred = useMemo(() => new Set(Object.keys(st?.starred ?? {})), [st]);

  if (!st) return <p>Loading…</p>;
  const ctx: AppCtx = { service, learning, adapters, keys, reloadAdapters, profileId, showPersian: st.settings.showPersianNotes, starred, go, notice, ...(onSignIn && { onSignIn }) };
  const section = navSection(route);

  return (
    <AppContext.Provider value={ctx}>
      <div className="app">
        <nav className="nav" aria-label="Main">
          <span className="brand">Samen</span>
          <div className="tabs">
            {NAV.map((n) => (
              <button key={n.route.name} type="button" aria-label={n.label} aria-current={section === n.route.name ? 'page' : undefined} onClick={() => go(n.route)}>
                <svg viewBox="0 0 24 24" aria-hidden="true" className="tab-icon">
                  <path d={n.icon} />
                </svg>
                <span className={n.short ? 'long' : undefined}>{n.label}</span>
                {n.short && <span className="short">{n.short}</span>}
              </button>
            ))}
          </div>
          <span className="spacer" />
          <span className="who">
            {st.settings.displayName} · {st.xpTotal} XP
          </span>
          <button type="button" aria-current={section === 'settings' ? 'page' : undefined} onClick={() => go({ name: 'settings' })}>
            Settings
          </button>
          {onSwitch && (
            <button type="button" onClick={onSwitch}>
              Switch learner
            </button>
          )}
        </nav>
        <main className="main">
          {notes.map((t) => (
            <Notice key={t} text={t} onClose={() => setNotes((n) => n.filter((x) => x !== t))} />
          ))}
          {signedIn && route.name !== 'home' && route.name !== 'coop' && <GameInvite />}
          <Mishap at={route} onHome={() => (route.name === 'home' ? location.reload() : go({ name: 'home' }))}>
            <Screen route={route} signedIn={signedIn} />
          </Mishap>
        </main>
      </div>
    </AppContext.Provider>
  );
}

/** The learner chosen in this tab. Opening Samen again asks "Who are you?"; a reload does not. */
const tabLearner = {
  get: () => {
    try {
      return sessionStorage.getItem('samen.learner');
    } catch {
      return null;
    }
  },
  set: (id: string | null) => {
    try {
      if (id) sessionStorage.setItem('samen.learner', id);
      else sessionStorage.removeItem('samen.learner');
    } catch {
      // Storage refused: a reload asks again.
    }
  },
};

export function App({ service, invite, onSignIn }: { service: SamenService; invite?: ConnectInvite | 'broken' | null; /** Set where accounts exist: the way to one, instead of the older sync code. */ onSignIn?: () => void }) {
  // A private address on a connected computer has nothing left to do.
  const [pending, setPending] = useState(() => (invite && invite !== 'broken' && invite.permanent && service.isPaired ? null : (invite ?? null)));
  const [auto, setAuto] = useState(false);
  const connected = useCallback(() => setPending(null), []);
  const [profileId, setProfileId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void service.profiles().then((all) => {
      if (!live) return;
      // A learner that no longer exists (e.g. after an import) goes back to the picker.
      const id = tabLearner.get();
      setProfileId(all.some((p) => p.profileId === id) ? id : null);
      // With learners already here, joining someone else's data needs a yes.
      setAuto(all.length === 0);
    });
    const onVisible = () => document.visibilityState === 'visible' && void service.syncNow();
    document.addEventListener('visibilitychange', onVisible);
    void service.syncNow();
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [service]);
  const pick = (id: string | null) => {
    setProfileId(id);
    tabLearner.set(id);
    void service.store.setMeta('activeProfileId', id);
  };
  return (
    <ServiceContext.Provider value={service}>
      {profileId === undefined ? (
        <p>Loading…</p>
      ) : pending ? (
        <main className="main narrow">
          <ConnectScreen invite={pending} auto={auto && pending !== 'broken' && !!pending.permanent} onDone={connected} />
        </main>
      ) : profileId ? (
        <Shell key={profileId} service={service} profileId={profileId} onSwitch={() => pick(null)} {...(onSignIn && { onSignIn })} />
      ) : (
        <main className="main narrow">
          <ProfilePicker onPick={pick} />
        </main>
      )}
    </ServiceContext.Provider>
  );
}
