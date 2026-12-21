import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

/**
 * Runs relay/Code.gs inside a Node VM with minimal fakes of the Google services it uses,
 * so tests exercise the exact script Ali pastes into Apps Script.
 */
class FakeFile {
  trashed = false;
  updated = Date.now();
  constructor(
    public name: string,
    public content: string,
    public id: string,
  ) {}
  getName() { return this.name; }
  getId() { return this.id; }
  getSize() { return Buffer.byteLength(this.content, 'utf8'); }
  getLastUpdated() { return new Date(this.updated); }
  getBlob() { return { getDataAsString: () => this.content }; }
  setContent(c: string) { this.content = c; this.updated++; return this; }
  isTrashed() { return this.trashed; }
  setTrashed(t: boolean) { this.trashed = t; }
}

class FakeFolder {
  files: FakeFile[] = [];
  folders: FakeFolder[] = [];
  trashed = false;
  constructor(public name: string, public id: string, private reg: Map<string, FakeFolder>) {
    reg.set(id, this);
  }
  getName() { return this.name; }
  getId() { return this.id; }
  getUrl() { return `https://drive.google.com/drive/folders/${this.id}`; }
  isTrashed() { return this.trashed; }
  // Like real DriveApp, name lookups also return items in the trash; the script must skip them.
  getFoldersByName(n: string) { return iter(this.folders.filter((f) => f.name === n)); }
  getFilesByName(n: string) { return iter(this.files.filter((f) => f.name === n)); }
  getFiles() { return iter(this.files); }
  getFolders() { return iter(this.folders); }
  createFolder(n: string) { const f = new FakeFolder(n, `fo${this.reg.size + 1}`, this.reg); this.folders.push(f); return f; }
  createFile(n: string, c: string) { const f = new FakeFile(n, c, `fi${Math.random()}`); this.files.push(f); return f; }
}

function iter<T>(arr: T[]) {
  let i = 0;
  return { hasNext: () => i < arr.length, next: () => arr[i++]! };
}

export function loadRelayScript() {
  const reg = new Map<string, FakeFolder>();
  const myDrive = new FakeFolder('My Drive', 'root', reg);
  const props = new Map<string, string>();
  const logs: string[] = [];
  let locked = false;
  const ctx = createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => props.set(k, v) }) },
    DriveApp: {
      createFolder: (n: string) => myDrive.createFolder(n),
      getFolderById: (id: string) => { const f = reg.get(id); if (!f) throw new Error('not found'); return f; },
    },
    LockService: { getScriptLock: () => ({ tryLock: () => (locked ? false : (locked = true)), releaseLock: () => { locked = false; } }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    Logger: { log: (s: string) => logs.push(s) },
    MimeType: { PLAIN_TEXT: 'text/plain' },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s: string) => ({ setMimeType: () => ({ text: s }) }),
    },
  });
  runInContext(readFileSync(new URL('../../relay/Code.gs', import.meta.url), 'utf8'), ctx);
  const g = ctx as unknown as {
    setup(): string;
    rotateCode(): string;
    doPost(e: { postData: { contents: string } }): { text: string };
  };
  /** A fetch that answers like the deployed web app. */
  const fetchShim = async (_url: string, init: RequestInit) => {
    const out = g.doPost({ postData: { contents: String(init.body) } });
    return new Response(out.text, { status: 200 });
  };
  return { g, fetchShim, myDrive, logs, setLocked: (v: boolean) => (locked = v) };
}
