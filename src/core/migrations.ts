import { SCHEMA_VERSION, parseEvent, type SamenEvent } from './events';

/** Data written by a newer app version. We must not write over it; the UI switches to read-only. */
export class NewerSchemaError extends Error {
  constructor(readonly found: number) {
    super(`Data uses schema version ${found}, this app understands up to ${SCHEMA_VERSION}. Update the app.`);
  }
}

/** A migration turns a raw event of version N into a raw event of version N+1. */
export type Migration = (raw: Record<string, unknown>) => Record<string, unknown>;

/** Index i holds the migration from version i+1 to i+2. Empty while the schema is at version 1. */
export const MIGRATIONS: Migration[] = [];

export function migrateRawEvent(
  raw: unknown,
  migrations: Migration[] = MIGRATIONS,
  target: number = SCHEMA_VERSION,
): SamenEvent {
  if (!raw || typeof raw !== 'object') throw new Error('Event is not an object');
  let ev = { ...(raw as Record<string, unknown>) };
  const v = ev.schemaVersion;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new Error('Event has no valid schemaVersion');
  if (v > target) throw new NewerSchemaError(v);
  for (let version = v; version < target; version++) {
    const m = migrations[version - 1];
    if (!m) throw new Error(`No migration from schema ${version} to ${version + 1}`);
    ev = { ...m(ev), schemaVersion: version + 1 };
  }
  return parseEvent(ev);
}
