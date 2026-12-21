import { createBackup, previewImport, readBackup, BackupError } from '../../src/core/backup';
import { SCHEMA_VERSION } from '../../src/core/events';
import { NewerSchemaError } from '../../src/core/migrations';
import { foldProfile } from '../../src/core/fold';
import { makeDevice, newProfileId } from '../helpers';

function sample() {
  const d = makeDevice();
  const p = newProfileId();
  const events = [
    d.factory.create(p, 'profileCreated', { displayName: 'Ali', avatar: 'tulip', showPersianNotes: true, dailyGoalMinutes: 45 }),
    d.factory.create(p, 'xpAwarded', { amount: 10, reason: 'lesson' }),
    d.factory.create(p, 'review', { cardId: 'huis:nl-en', rating: 3, durationMs: 4000 }),
  ];
  return { d, p, events };
}

describe('backups', () => {
  it('round-trips through JSON with a valid checksum', async () => {
    const { d, events } = sample();
    const b = await createBackup(events, d.deviceId);
    const { events: back } = await readBackup(JSON.stringify(b));
    expect(back).toEqual(events);
  });

  it('detects tampering, truncation and non-backups', async () => {
    const { d, events } = sample();
    const b = await createBackup(events, d.deviceId);
    const tampered = JSON.parse(JSON.stringify(b));
    tampered.events[1].payload.amount = 9999;
    await expect(readBackup(JSON.stringify(tampered))).rejects.toThrow(/checksum/);
    const short = { ...b, events: b.events.slice(0, 2) };
    await expect(readBackup(JSON.stringify(short))).rejects.toThrow(/incomplete/);
    await expect(readBackup('not json')).rejects.toBeInstanceOf(BackupError);
    await expect(readBackup('{"hello":1}')).rejects.toBeInstanceOf(BackupError);
  });

  it('refuses a backup with events from a newer app', async () => {
    const { d, events } = sample();
    const newer = events.map((e) => ({ ...e, schemaVersion: SCHEMA_VERSION + 1 }));
    const b = await createBackup(newer as typeof events, d.deviceId);
    await expect(readBackup(JSON.stringify(b))).rejects.toBeInstanceOf(NewerSchemaError);
  });

  it('previews what an import would add', async () => {
    const { events } = sample();
    const other = sample();
    const pv = previewImport(events.slice(0, 2), [...events, ...other.events]);
    expect(pv.newEvents).toBe(4);
    expect(pv.alreadyPresent).toBe(2);
    expect(pv.profiles.find((x) => x.profileId === other.p)?.isNewProfile).toBe(true);
  });
});

describe('restore to a date (rollback events)', () => {
  it('hides events after the chosen point without deleting them', () => {
    const { d, p, events } = sample();
    const cut = events[1]!.hlc;
    d.advance(1000);
    const later = d.factory.create(p, 'xpAwarded', { amount: 50, reason: 'bonus' });
    const rb = d.factory.create(p, 'rolledBack', { toHlc: cut, reason: 'test' });
    const after = d.factory.create(p, 'xpAwarded', { amount: 1, reason: 'after' });
    const st = foldProfile(p, [...events, later, rb, after]);
    expect(st.xpTotal).toBe(11);
    expect(Object.keys(st.reviewsByCard)).toEqual([]);
  });

  it('an older rollback inside a newer rollback range is ignored', () => {
    const { d, p, events } = sample();
    const start = events[0]!.hlc;
    const rb1 = d.factory.create(p, 'rolledBack', { toHlc: events[1]!.hlc, reason: 'first' });
    const x = d.factory.create(p, 'xpAwarded', { amount: 7, reason: 'x' });
    const rb2 = d.factory.create(p, 'rolledBack', { toHlc: start, reason: 'second' });
    const st = foldProfile(p, [...events, rb1, x, rb2]);
    expect(st.xpTotal).toBe(0);
    expect(st.exists).toBe(true);
  });

  it('previews a past state with upToHlc', () => {
    const { p, events } = sample();
    expect(foldProfile(p, events, events[0]!.hlc).xpTotal).toBe(0);
  });
});
