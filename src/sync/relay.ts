/** A file in the shared Samen folder, as the relay reports it. Paths use "/" and are relative to the folder. */
export interface RelayFile {
  path: string;
  size: number;
  /** Last modified time in ms. */
  modified: number;
}

/** What the sync engine needs from storage. Implemented by the Apps Script client and by a fake for tests. */
export interface Relay {
  ping(): Promise<{ folderName: string; serverTime: number }>;
  list(prefix: string): Promise<RelayFile[]>;
  readMany(paths: string[]): Promise<Record<string, string | null>>;
  write(path: string, content: string): Promise<RelayFile>;
  trash(path: string): Promise<void>;
}

export class RelayAuthError extends Error {
  constructor() {
    super('The sync code was rejected. Pair this computer again.');
  }
}

export class RelayError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export const PATH_RE = /^(?!.*\.\.)[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+){0,7}$/;

export function assertPath(path: string) {
  if (!PATH_RE.test(path)) throw new RelayError(`Invalid path "${path}"`, false);
}
