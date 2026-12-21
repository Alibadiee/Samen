import { z } from 'zod';
import { canonicalJson, SCHEMA_VERSION, type SamenEvent } from './events';
import { mergeEvents, sortEvents } from './merge';
import { migrateRawEvent } from './migrations';

export const BACKUP_FORMAT = 'samen-backup';
export const BACKUP_FORMAT_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  deviceId: string;
  eventCount: number;
  /** SHA-256 (hex) of the canonical JSON of `events`. */
  checksum: string;
  events: SamenEvent[];
  /** Present only when the person chose to include API keys; encrypted with their passphrase. */
  secrets?: { salt: string; iv: string; data: string };
}

const BackupEnvelope = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.number().int(),
  schemaVersion: z.number().int(),
  exportedAt: z.string(),
  deviceId: z.string(),
  eventCount: z.number().int().min(0),
  checksum: z.string().regex(/^[0-9a-f]{64}$/),
  events: z.array(z.unknown()),
  secrets: z.object({ salt: z.string(), iv: z.string(), data: z.string() }).optional(),
});

export class BackupError extends Error {}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createBackup(events: SamenEvent[], deviceId: string, now = new Date()): Promise<BackupFile> {
  const sorted = sortEvents(events);
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    deviceId,
    eventCount: sorted.length,
    checksum: await sha256Hex(canonicalJson(sorted)),
    events: sorted,
  };
}

export function backupFileName(deviceId: string, now = new Date()): string {
  return `${now.toISOString().replace(/[:.]/g, '-')}_${deviceId.slice(0, 8)}.samen.json`;
}

/**
 * Validate a backup file: format, checksum, and every event (migrating old ones).
 * Throws BackupError with a person-readable message, or NewerSchemaError for files from a newer app.
 */
export async function readBackup(text: string): Promise<{ file: BackupFile; events: SamenEvent[] }> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('This file is not a Samen backup (it is not valid JSON).');
  }
  const env = BackupEnvelope.safeParse(raw);
  if (!env.success) throw new BackupError('This file is not a Samen backup, or it is damaged.');
  if (env.data.formatVersion > BACKUP_FORMAT_VERSION) throw new BackupError('This backup was made by a newer version of Samen. Update the app first.');
  if (env.data.events.length !== env.data.eventCount) throw new BackupError('The backup is incomplete: the number of events does not match.');
  const actual = await sha256Hex(canonicalJson(env.data.events));
  if (actual !== env.data.checksum) throw new BackupError('The backup is damaged: its checksum does not match.');
  const events = env.data.events.map((e) => migrateRawEvent(e));
  return { file: env.data as unknown as BackupFile, events };
}

export interface ImportPreview {
  totalInFile: number;
  newEvents: number;
  alreadyPresent: number;
  collisions: number;
  profiles: { profileId: string; newEvents: number; isNewProfile: boolean }[];
}

export function previewImport(local: SamenEvent[], incoming: SamenEvent[]): ImportPreview {
  const r = mergeEvents(local, incoming);
  const localProfiles = new Set(local.map((e) => e.profileId));
  const per = new Map<string, number>();
  for (const e of r.added) per.set(e.profileId, (per.get(e.profileId) ?? 0) + 1);
  const allProfiles = new Set(incoming.map((e) => e.profileId));
  return {
    totalInFile: incoming.length,
    newEvents: r.added.length,
    alreadyPresent: r.duplicates,
    collisions: r.collisions.length,
    profiles: [...allProfiles].map((p) => ({ profileId: p, newEvents: per.get(p) ?? 0, isNewProfile: !localProfiles.has(p) })),
  };
}
