import { acquireTabLock, LOCK_NAME, type ChannelLike, type LockLike } from '../../src/app/tabLock';

/** A small in-memory Web Locks + BroadcastChannel pair, shared by several "tabs". */
function fakeBrowser() {
  let held = false;
  const queue: (() => void)[] = [];
  const locks: LockLike = {
    async request(name, opts, cb) {
      expect(name).toBe(LOCK_NAME);
      if (held && opts.ifAvailable) return cb(null);
      if (held) await new Promise<void>((r) => queue.push(r));
      held = true;
      try {
        return await cb({ name });
      } finally {
        held = false;
        queue.shift()?.();
      }
    },
  };
  const listeners: ((e: { data: unknown }) => void)[] = [];
  const channel = (): ChannelLike => {
    let mine: ((e: { data: unknown }) => void) | null = null;
    return {
      postMessage: (data) => listeners.filter((l) => l !== mine).forEach((l) => l({ data })),
      addEventListener: (_t, fn) => {
        mine = fn;
        listeners.push(fn);
      },
      close: () => {},
    };
  };
  return { locks, channel };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('one tab at a time', () => {
  it('the first tab runs, the second is blocked until it takes over, and the first stops before handing over', async () => {
    const b = fakeBrowser();
    const log: string[] = [];
    acquireTabLock(
      {
        onAcquired: () => void log.push('A runs'),
        onBlocked: () => log.push('A blocked'),
        onReleasing: async () => {
          await tick();
          log.push('A stopped');
        },
      },
      { locks: b.locks, channel: b.channel() },
    );
    await tick();
    let takeOver: (() => void) | null = null;
    acquireTabLock(
      {
        onAcquired: () => void log.push('B runs'),
        onBlocked: (t) => {
          log.push('B blocked');
          takeOver = t;
        },
        onReleasing: async () => void log.push('B stopped'),
      },
      { locks: b.locks, channel: b.channel() },
    );
    await tick();
    expect(log).toEqual(['A runs', 'B blocked']);
    takeOver!();
    for (let i = 0; i < 5; i++) await tick();
    expect(log).toEqual(['A runs', 'B blocked', 'A stopped', 'B runs']);
  });

  it('without Web Locks the app just starts', () => {
    const run = vi.fn();
    // Node has no navigator.locks, like an old browser.
    expect(acquireTabLock({ onAcquired: run, onBlocked: vi.fn(), onReleasing: vi.fn() })).toBe(false);
    expect(run).toHaveBeenCalledOnce();
  });
});
