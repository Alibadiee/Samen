import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Dexie from 'dexie';
import { Auth, readGoogleReturn } from './account/auth';
import { AccountClient } from './account/client';
import { accountConfig, type AccountConfig } from './account/config';
import type { ListableStorage } from './account/places';
import { AccountRoot, rememberInvite, type AccountDeps } from './ui/AccountRoot';
import { App, browserStorage } from './ui/App';
import { SamenService } from './app/service';
import { readConnectHash } from './sync/connect';
import { acquireTabLock } from './app/tabLock';
import '@fontsource-variable/figtree/wght.css';
import '@fontsource-variable/figtree/wght-italic.css';
import '@fontsource-variable/gabarito/wght.css';
import './ui/base.css';

// Offline support in the built app (not in dev, where it would cache stale modules).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

// A connect link: take the invitation and remove it from the address bar and history at once.
let invite = readConnectHash(location.hash);
if (invite) history.replaceState(null, '', location.pathname + location.search);
// Opening a link in a tab that already runs Samen only changes the hash, so load it afresh.
window.addEventListener('hashchange', () => (readConnectHash(location.hash) || location.hash.startsWith('#join=')) && location.reload());

const kept = browserStorage();
const storage: ListableStorage = {
  getItem: (k) => kept.getItem(k),
  setItem: (k, v) => kept.setItem(k, v),
  removeItem: (k) => kept.removeItem(k),
  keys: () => {
    try {
      return Object.keys(localStorage);
    } catch {
      return [];
    }
  },
};
// Coming back from Google, or opened from a friend's invite link: also out of the address bar at once.
let google = readGoogleReturn(location.hash);
if (google || rememberInvite(storage, location.hash)) history.replaceState(null, '', location.pathname + location.search);

function accountDeps(config: AccountConfig): AccountDeps {
  const auth = new Auth(config, storage);
  const open = async (name: string, opts: Parameters<typeof SamenService.start>[1]) => {
    const s = await SamenService.start(name, opts);
    running.add(s);
    return s;
  };
  return {
    auth,
    client: new AccountClient(auth),
    storage,
    openOlder: async () => ((await Dexie.exists('samen')) || invite ? open('samen', {}) : null),
    openAccount: (userId, hub) => open(`samen-${userId}`, { account: hub }),
    close: async (s, erase) => {
      running.delete(s);
      const { name } = s.store.db;
      await s.shutdown();
      if (erase) await Dexie.delete(name);
    },
    goTo: (url) => location.assign(url),
    home: `${location.origin}/`,
  };
}

const root = createRoot(document.getElementById('root')!);
/** Every open database, closed before another tab takes over. */
const running = new Set<SamenService>();

function Message({ title, text, action }: { title: string; text: string; action?: { label: string; run: () => void } }) {
  return (
    <main className="main narrow">
      <section className="card stack center">
        <h1>{title}</h1>
        <p>{text}</p>
        {action && (
          <button type="button" className="primary" onClick={action.run}>
            {action.label}
          </button>
        )}
      </section>
    </main>
  );
}

acquireTabLock({
  async onAcquired() {
    try {
      const config = accountConfig();
      if (config) {
        root.render(
          <StrictMode>
            <AccountRoot deps={accountDeps(config)} google={google} invite={invite} />
          </StrictMode>,
        );
      } else {
        const service = await SamenService.start();
        running.add(service);
        root.render(
          <StrictMode>
            <App service={service} invite={invite} />
          </StrictMode>,
        );
      }
      invite = null;
      google = null;
    } catch (err) {
      root.render(<p role="alert">Samen could not open its local database: {(err as Error).message}</p>);
    }
  },
  onBlocked(takeOver) {
    root.render(
      <Message
        title="Samen is open in another tab"
        text="To keep your progress safe, Samen runs in one tab at a time on this computer."
        action={{ label: 'Use Samen here instead', run: () => (root.render(<p className="main">Switching…</p>), takeOver()) }}
      />,
    );
  },
  async onReleasing() {
    root.render(<Message title="Samen moved to another tab" text="You can close this tab. Your progress is saved." action={{ label: 'Reload here', run: () => location.reload() }} />);
    for (const s of running) await s.shutdown();
    running.clear();
  },
});
