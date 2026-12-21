/**
 * One writer per computer. Two tabs on the same computer share one database but each keeps its own
 * event counter in memory, so both writing at once could hand out the same sequence number twice.
 * Only the tab holding the lock runs the app; another tab can ask for it, and the holder stops cleanly
 * (finishes writes, closes the database) before handing over.
 */

export const LOCK_NAME = 'samen-writer';
const CHANNEL = 'samen-tabs';

export interface LockLike {
  request(name: string, options: { ifAvailable?: boolean }, cb: (lock: unknown) => Promise<unknown>): Promise<unknown>;
}

export interface ChannelLike {
  postMessage(msg: unknown): void;
  addEventListener(type: 'message', fn: (e: { data: unknown }) => void): void;
  close(): void;
}

export interface TabLockHandlers {
  /** This tab owns the data: start the app. */
  onAcquired: () => void | Promise<void>;
  /** Another tab owns it. Call `takeOver` to move the app here. */
  onBlocked: (takeOver: () => void) => void;
  /** Another tab asked to take over. Stop writing and close the database; the lock is released when this resolves. */
  onReleasing: () => Promise<void>;
}

export interface TabLockDeps {
  locks?: LockLike | undefined;
  channel?: ChannelLike | undefined;
}

/** Returns false when the browser has no Web Locks (the app then runs without the guard, as before). */
export function acquireTabLock(h: TabLockHandlers, deps: TabLockDeps = {}): boolean {
  const locks = deps.locks ?? (globalThis.navigator as { locks?: LockLike } | undefined)?.locks;
  if (!locks) {
    void h.onAcquired();
    return false;
  }
  const channel = deps.channel ?? (typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(CHANNEL));
  let release: (() => void) | null = null;
  let holding = false;

  channel?.addEventListener('message', (e) => {
    if (e.data === 'release' && holding && release) {
      const done = release;
      release = null;
      void h.onReleasing().finally(done);
    }
  });

  const hold = async () => {
    holding = true;
    await h.onAcquired();
    await new Promise<void>((r) => (release = r));
    holding = false;
  };

  void locks.request(LOCK_NAME, { ifAvailable: true }, async (lock) => {
    if (lock) return hold();
    h.onBlocked(() => {
      // Wait in line, then ask the holder to let go.
      void locks.request(LOCK_NAME, {}, hold);
      channel?.postMessage('release');
    });
  });
  return true;
}
