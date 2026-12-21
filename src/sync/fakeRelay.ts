import { assertPath, RelayError, type Relay, type RelayFile } from './relay';

export type Fault = 'network' | 'busy' | 'truncate';

/**
 * In-memory relay that behaves like the Apps Script one: shared between simulated devices,
 * with injectable faults and an adjustable clock. Used by tests and by the offline demo mode.
 */
export class FakeRelay implements Relay {
  files = new Map<string, { content: string; modified: number }>();
  calls: { op: string; path?: string }[] = [];
  private faults: Fault[] = [];
  private t = 1_700_000_000_000;

  constructor(private readonly now?: () => number) {}

  /** Queue faults; each one fails (or corrupts) the next call. */
  inject(...faults: Fault[]) {
    this.faults.push(...faults);
  }

  private tick() {
    this.t += 1000;
    return this.now ? this.now() : this.t;
  }

  private maybeFail(op = 'other'): Fault | undefined {
    // A truncation fault waits for the next write; other faults hit the next call of any kind.
    if (this.faults[0] === 'truncate' && op !== 'write') return undefined;
    const f = this.faults.shift();
    if (f === 'network') throw new RelayError('Network error: simulated', true);
    if (f === 'busy') throw new RelayError('busy', true);
    return f;
  }

  async ping() {
    this.calls.push({ op: 'ping' });
    this.maybeFail();
    return { folderName: 'Samen', serverTime: this.tick() };
  }

  async list(prefix: string): Promise<RelayFile[]> {
    this.calls.push({ op: 'list', path: prefix });
    this.maybeFail();
    const clean = prefix.replace(/\/$/, '');
    return [...this.files.entries()]
      .filter(([p]) => !clean || p === clean || p.startsWith(`${clean}/`))
      .map(([path, f]) => ({ path, size: new TextEncoder().encode(f.content).length, modified: f.modified }));
  }

  async readMany(paths: string[]) {
    this.calls.push({ op: 'readMany' });
    this.maybeFail();
    const out: Record<string, string | null> = {};
    for (const p of paths) {
      assertPath(p);
      out[p] = this.files.get(p)?.content ?? null;
    }
    return out;
  }

  async write(path: string, content: string): Promise<RelayFile> {
    this.calls.push({ op: 'write', path });
    assertPath(path);
    const fault = this.maybeFail('write');
    // A truncated write simulates a connection dropping mid-upload: the file is damaged.
    const stored = fault === 'truncate' ? content.slice(0, Math.floor(content.length / 2)) : content;
    const modified = this.tick();
    this.files.set(path, { content: stored, modified });
    if (fault === 'truncate') throw new RelayError('Network error: connection reset during upload', true);
    return { path, size: new TextEncoder().encode(stored).length, modified };
  }

  async trash(path: string) {
    this.calls.push({ op: 'trash', path });
    this.maybeFail();
    this.files.delete(path);
  }
}
