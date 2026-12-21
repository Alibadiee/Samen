import { z } from 'zod';

/**
 * Bring-your-own-key settings. Keys stay on this device: they are never written to the event log,
 * never synced through the relay and never included in a backup unless the learner asks for an encrypted copy.
 *
 * Storage: localStorage under one key. Optionally locked with a passphrase (PBKDF2-SHA256, 310,000 rounds,
 * AES-GCM 256). Locked keys are decrypted into memory only for the session.
 * What this protects against: someone reading the browser profile or a copied backup without the passphrase.
 * What it doesn't: code running in the page itself (a malicious browser extension), which could read keys in use.
 */

export const ProviderConfig = z.object({
  anthropic: z.object({ apiKey: z.string().min(10) }).optional(),
  azure: z.object({ key: z.string().min(10), region: z.string().regex(/^[a-z0-9]+$/) }).optional(),
  openai: z.object({ apiKey: z.string().min(10) }).optional(),
  tts: z.enum(['webspeech', 'azure', 'openai', 'off']).default('webspeech'),
  stt: z.enum(['webspeech', 'azure', 'openai', 'off']).default('webspeech'),
  /** Turn AI features off without deleting the key. */
  aiEnabled: z.boolean().default(true),
  /** Spending guard: AI calls per day across all features. */
  dailyAiCallLimit: z.number().int().min(0).max(2000).default(150),
});
export type ProviderConfig = z.infer<typeof ProviderConfig>;

export const DEFAULT_CONFIG: ProviderConfig = ProviderConfig.parse({});

const STORAGE_KEY = 'samen.providers.v1';
const ITERATIONS = 310_000;

interface Sealed {
  v: 1;
  salt: string;
  iv: string;
  data: string;
}
type Stored = { locked: false; config: ProviderConfig } | { locked: true; sealed: Sealed };

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: ITERATIONS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(config: ProviderConfig, passphrase: string): Promise<Sealed> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(JSON.stringify(config))));
  return { v: 1, salt: b64(salt), iv: b64(iv), data: b64(data) };
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('That passphrase does not unlock the saved keys.');
  }
}

export async function unseal(sealed: Sealed, passphrase: string): Promise<ProviderConfig> {
  const key = await deriveKey(passphrase, unb64(sealed.salt));
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(sealed.iv) as BufferSource }, key, unb64(sealed.data) as BufferSource);
  } catch {
    throw new WrongPassphraseError();
  }
  return ProviderConfig.parse(JSON.parse(new TextDecoder().decode(plain)));
}

export class KeyStore {
  private unlocked: ProviderConfig | undefined;

  constructor(private readonly storage: KeyValueStorage) {}

  private read(): Stored | undefined {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (!raw) return undefined;
    try {
      const parsed = JSON.parse(raw) as Stored;
      if (parsed.locked) return parsed;
      return { locked: false, config: ProviderConfig.parse(parsed.config) };
    } catch {
      return undefined;
    }
  }

  get isLocked(): boolean {
    return this.read()?.locked === true && !this.unlocked;
  }

  get hasPassphrase(): boolean {
    return this.read()?.locked === true;
  }

  /** The config in use. While locked, keys are absent and features use their offline fallbacks. */
  get config(): ProviderConfig {
    const s = this.read();
    if (!s) return DEFAULT_CONFIG;
    if (!s.locked) return s.config;
    return this.unlocked ?? DEFAULT_CONFIG;
  }

  async unlock(passphrase: string): Promise<void> {
    const s = this.read();
    if (!s?.locked) return;
    this.unlocked = await unseal(s.sealed, passphrase);
  }

  lock(): void {
    this.unlocked = undefined;
  }

  /** Save. With a passphrase the config is encrypted; without one it is stored as plain JSON. */
  async save(config: ProviderConfig, passphrase?: string): Promise<void> {
    const valid = ProviderConfig.parse(config);
    if (this.hasPassphrase && !passphrase && !this.unlocked) throw new Error('Unlock the saved keys before changing them.');
    if (passphrase) {
      this.storage.setItem(STORAGE_KEY, JSON.stringify({ locked: true, sealed: await seal(valid, passphrase) }));
      this.unlocked = valid;
    } else if (this.hasPassphrase) {
      throw new Error('Enter the passphrase to save changes to locked keys.');
    } else {
      this.storage.setItem(STORAGE_KEY, JSON.stringify({ locked: false, config: valid }));
    }
  }

  /** Remove the passphrase (keys stay, stored as plain JSON). */
  async removePassphrase(passphrase: string): Promise<void> {
    await this.unlock(passphrase);
    const cfg = this.unlocked!;
    this.storage.setItem(STORAGE_KEY, JSON.stringify({ locked: false, config: cfg }));
    this.unlocked = undefined;
  }

  forgetAll(): void {
    this.storage.removeItem(STORAGE_KEY);
    this.unlocked = undefined;
  }

  /** An encrypted copy for moving keys to another device by hand. Always needs a passphrase. */
  async exportEncrypted(passphrase: string): Promise<string> {
    if (passphrase.length < 8) throw new Error('Use a passphrase of at least 8 characters.');
    return JSON.stringify({ format: 'samen-keys', sealed: await seal(this.config, passphrase) });
  }

  async importEncrypted(text: string, passphrase: string): Promise<ProviderConfig> {
    const parsed = JSON.parse(text) as { format?: string; sealed?: Sealed };
    if (parsed.format !== 'samen-keys' || !parsed.sealed) throw new Error('This is not a Samen keys file.');
    return unseal(parsed.sealed, passphrase);
  }
}

/** Show a key without revealing it: "sk-ant-…a1B2". */
export function maskKey(key: string | undefined): string {
  if (!key) return 'not set';
  return `${key.slice(0, 6)}…${key.slice(-4)}`;
}
