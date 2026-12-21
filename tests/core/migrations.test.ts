import { SCHEMA_VERSION } from '../../src/core/events';
import { NewerSchemaError, migrateRawEvent, type Migration } from '../../src/core/migrations';
import { makeDevice, newProfileId } from '../helpers';

describe('migrations', () => {
  const d = makeDevice();
  const p = newProfileId();
  const ev = d.factory.create(p, 'xpAwarded', { amount: 10, reason: 'lesson' });

  it('passes current events through unchanged', () => {
    expect(migrateRawEvent(JSON.parse(JSON.stringify(ev)))).toEqual(ev);
  });

  it('refuses data from a newer app', () => {
    expect(() => migrateRawEvent({ ...ev, schemaVersion: SCHEMA_VERSION + 1 })).toThrow(NewerSchemaError);
  });

  it('runs a chain of migrations in order', () => {
    // Pretend an old version 0-style event stored the reason under another key and the target is version 3.
    const old = { ...ev, schemaVersion: 1, payload: { amount: 10, why: 'lesson' } } as Record<string, unknown>;
    const m1: Migration = (r) => {
      const p = r.payload as { amount: number; why: string };
      return { ...r, payload: { amount: p.amount, reason: p.why } };
    };
    const m2: Migration = (r) => r;
    const out = migrateRawEvent(old, [m1, m2], 3);
    expect(out.schemaVersion).toBe(3);
    expect(out.type === 'xpAwarded' && out.payload.reason).toBe('lesson');
  });

  it('fails clearly when a migration is missing', () => {
    expect(() => migrateRawEvent({ ...ev, schemaVersion: 1 }, [], 2)).toThrow(/No migration/);
  });
});
