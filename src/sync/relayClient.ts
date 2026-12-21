import { assertPath, RelayAuthError, RelayError, type Relay, type RelayFile } from './relay';

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface RelayClientOptions {
  url: string;
  code: string;
  fetch?: FetchLike;
  timeoutMs?: number;
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** Talks to the Apps Script relay. Plain-text POST avoids a CORS preflight, which Apps Script can't answer. */
export class RelayClient implements Relay {
  private readonly fetchFn: FetchLike;
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly opts: RelayClientOptions) {
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(opts.url) && !opts.fetch) {
      throw new RelayError('The relay address must start with https://script.google.com/', false);
    }
    this.fetchFn = opts.fetch ?? ((u, i) => fetch(u, i));
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.retries = opts.retries ?? 2;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private async call<T>(op: string, args: Record<string, unknown>): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      if (attempt > 0) await this.sleep(500 * 2 ** (attempt - 1));
      try {
        return await this.once<T>(op, args);
      } catch (err) {
        lastErr = err;
        if (err instanceof RelayAuthError) throw err;
        if (err instanceof RelayError && !err.retryable) throw err;
      }
    }
    throw lastErr instanceof Error ? lastErr : new RelayError(String(lastErr), true);
  }

  private async once<T>(op: string, args: Record<string, unknown>): Promise<T> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchFn(this.opts.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ code: this.opts.code, op, ...args }),
        redirect: 'follow',
        signal: ctrl.signal,
      });
    } catch (err) {
      throw new RelayError(ctrl.signal.aborted ? 'The relay did not answer in time.' : `Network error: ${(err as Error).message}`, true);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new RelayError(`Relay answered HTTP ${res.status}`, res.status >= 500 || res.status === 429);
    let body: { ok?: boolean; error?: string; auth?: boolean; retryable?: boolean } & Record<string, unknown>;
    const text = await res.text();
    try {
      body = JSON.parse(text);
    } catch {
      // Apps Script returns an HTML page when the deployment is wrong (e.g. access not set to Anyone).
      throw new RelayError('The relay returned a web page instead of data. Check that the deployment allows access for Anyone.', false);
    }
    if (body.auth) throw new RelayAuthError();
    if (!body.ok) throw new RelayError(body.error ?? 'Relay error', !!body.retryable);
    return body as T;
  }

  async ping() {
    const r = await this.call<{ folderName: string; serverTime: number }>('ping', {});
    return { folderName: r.folderName, serverTime: r.serverTime };
  }

  async list(prefix: string): Promise<RelayFile[]> {
    return (await this.call<{ files: RelayFile[] }>('list', { prefix })).files;
  }

  async readMany(paths: string[]): Promise<Record<string, string | null>> {
    const out: Record<string, string | null> = {};
    for (let i = 0; i < paths.length; i += 50) {
      const batch = paths.slice(i, i + 50);
      batch.forEach(assertPath);
      Object.assign(out, (await this.call<{ contents: Record<string, string | null> }>('readMany', { paths: batch })).contents);
    }
    return out;
  }

  async write(path: string, content: string): Promise<RelayFile> {
    assertPath(path);
    return (await this.call<{ file: RelayFile }>('write', { path, content })).file;
  }

  async trash(path: string): Promise<void> {
    assertPath(path);
    await this.call('trash', { path });
  }
}
