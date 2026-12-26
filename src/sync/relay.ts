/** A file in the shared Samen folder, as the relay reports it. Paths use "/" and are relative to the folder. */
export interface RelayFile {
  path: string;
  size: number;
  /** Last modified time in ms. */
  modified: number;
}

/** What the sync engine needs from storage. Implemented by the Apps Script client and by a fake for tests. */
export interface Relay {
  /** `device` is this computer's id, null when it still uses the shared sync code, undefined when the storage has no such idea. */
  ping(): Promise<{ folderName: string; serverTime: number; device?: string | null }>;
  list(prefix: string): Promise<RelayFile[]>;
  readMany(paths: string[]): Promise<Record<string, string | null>>;
  write(path: string, content: string): Promise<RelayFile>;
  trash(path: string): Promise<void>;
}

export interface ConnectedDevice {
  id: string;
  label: string;
  lastSeen: number;
  current: boolean;
}

export interface Invite {
  /** Long secret, carried in the connect link. */
  link: string;
  /** Short code to type, like fiets-tulp-048. */
  words: string;
  expires: number;
}

/** Per-computer access, offered by the Supabase storage. */
export interface AccessRelay extends Relay {
  register(token: string, label: string): Promise<void>;
  invite(): Promise<Invite>;
  redeem(invite: string, token: string, label: string): Promise<boolean>;
  devices(): Promise<ConnectedDevice[]>;
  disconnect(id: string): Promise<void>;
}

export function hasAccess(r: Relay): r is AccessRelay {
  return 'redeem' in r;
}

export class RelayAuthError extends Error {
  constructor(message = 'The sync code was rejected. Pair this computer again.') {
    super(message);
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
