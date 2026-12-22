import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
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
window.addEventListener('hashchange', () => readConnectHash(location.hash) && location.reload());

const root = createRoot(document.getElementById('root')!);
let service: SamenService | null = null;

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
    root.render(<p className="main">Opening Samen…</p>);
    try {
      service = await SamenService.start();
      root.render(
        <StrictMode>
          <App service={service} invite={invite} />
        </StrictMode>,
      );
      invite = null;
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
    if (service) {
      await service.shutdown();
      service = null;
    }
  },
});
