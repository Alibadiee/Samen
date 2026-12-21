import { foldProfile } from '../../src/core/fold';
import { mergeEvents } from '../../src/core/merge';
import type { SamenEvent } from '../../src/core/events';
import { makeDevice, newProfileId } from '../helpers';

function setup() {
  const p = newProfileId();
  const a = makeDevice();
  const b = makeDevice({ start: Date.UTC(2026, 11, 1, 18, 0, 5) });
  const created = a.factory.create(p, 'profileCreated', { displayName: 'Ali', avatar: 'tulip', showPersianNotes: true, dailyGoalMinutes: 45 });
  return { p, a, b, created };
}

describe('setting conflicts', () => {
  it('a sequential change on another device after sync is not a conflict', () => {
    const { p, a, b, created } = setup();
    const c1 = a.factory.create(p, 'settingChanged', { field: 'dailyGoalMinutes', value: 30, base: created.id });
    // B synced and saw c1, so it uses c1 as its base.
    b.factory.observe([created, c1]);
    const c2 = b.factory.create(p, 'settingChanged', { field: 'dailyGoalMinutes', value: 60, base: c1.id });
    const st = foldProfile(p, [created, c1, c2]);
    expect(st.conflicts).toEqual([]);
    expect(st.settings.dailyGoalMinutes).toBe(60);
    expect(st.settingHeads.dailyGoalMinutes).toBe(c2.id);
  });

  it('concurrent changes from the same base are a conflict, never a silent overwrite', () => {
    const { p, a, b, created } = setup();
    const ca = a.factory.create(p, 'settingChanged', { field: 'dailyGoalMinutes', value: 30, base: created.id });
    const cb = b.factory.create(p, 'settingChanged', { field: 'dailyGoalMinutes', value: 60, base: created.id });
    const st = foldProfile(p, mergeEvents([created, ca], [cb]).events);
    expect(st.conflicts).toHaveLength(1);
    expect(st.conflicts[0]!.field).toBe('dailyGoalMinutes');
    expect(st.conflicts[0]!.candidates.map((c) => c.value).sort()).toEqual([30, 60]);
    expect(st.settingHeads.dailyGoalMinutes).toBeUndefined();
  });

  it('a resolution clears the conflict on every device and later edits build on it', () => {
    const { p, a, b, created } = setup();
    const ca = a.factory.create(p, 'settingChanged', { field: 'dailyGoalMinutes', value: 30, base: created.id });
    const cb = b.factory.create(p, 'settingChanged', { field: 'dailyGoalMinutes', value: 60, base: created.id });
    a.factory.observe([cb]);
    const res = a.factory.create(p, 'conflictResolved', { field: 'dailyGoalMinutes', chosenEventId: cb.id, discardedEventIds: [ca.id] });
    let st = foldProfile(p, [created, ca, cb, res]);
    expect(st.conflicts).toEqual([]);
    expect(st.settings.dailyGoalMinutes).toBe(60);
    expect(st.settingHeads.dailyGoalMinutes).toBe(res.id);
    const next = a.factory.create(p, 'settingChanged', { field: 'dailyGoalMinutes', value: 50, base: res.id });
    st = foldProfile(p, [created, ca, cb, res, next]);
    expect(st.settings.dailyGoalMinutes).toBe(50);
    expect(st.conflicts).toEqual([]);
  });

  it('two devices resolving the same conflict differently raise a new conflict', () => {
    const { p, a, b, created } = setup();
    const ca = a.factory.create(p, 'settingChanged', { field: 'displayName', value: 'Ali', base: created.id });
    const cb = b.factory.create(p, 'settingChanged', { field: 'displayName', value: 'Alireza', base: created.id });
    const ra = a.factory.create(p, 'conflictResolved', { field: 'displayName', chosenEventId: ca.id, discardedEventIds: [cb.id] });
    const rb = b.factory.create(p, 'conflictResolved', { field: 'displayName', chosenEventId: cb.id, discardedEventIds: [ca.id] });
    const st = foldProfile(p, [created, ca, cb, ra, rb]);
    expect(st.conflicts).toHaveLength(1);
    expect(st.conflicts[0]!.candidates.map((c) => c.id).sort()).toEqual([ra.id, rb.id].sort());
  });

  it('two resolutions that pick the same value still need one more pick, which is harmless', () => {
    const { p, a, b, created } = setup();
    const ca = a.factory.create(p, 'settingChanged', { field: 'avatar', value: 'windmill', base: created.id });
    const cb = b.factory.create(p, 'settingChanged', { field: 'avatar', value: 'bike', base: created.id });
    const ra = a.factory.create(p, 'conflictResolved', { field: 'avatar', chosenEventId: ca.id, discardedEventIds: [cb.id] });
    const rb = b.factory.create(p, 'conflictResolved', { field: 'avatar', chosenEventId: ca.id, discardedEventIds: [cb.id] });
    const st = foldProfile(p, [created, ca, cb, ra, rb]);
    expect(st.settings.avatar).toBe('windmill');
  });

  it('placement retaken on two devices asks which one sets the path', () => {
    const { p, a, b, created } = setup();
    const est = { level: 'A2.1' as const, confidence: 0.7 };
    const perSkill = { listening: est, speaking: est, reading: est, writing: est, grammar: est };
    const pa = a.factory.create(p, 'placementTaken', { perSkill, startUnitId: 'u07', testedOutUnitIds: [], base: null });
    const pb = b.factory.create(p, 'placementTaken', { perSkill, startUnitId: 'u09', testedOutUnitIds: ['u07'], base: null });
    const events: SamenEvent[] = [created, pa, pb];
    const st = foldProfile(p, events);
    expect(st.conflicts.map((c) => c.field)).toEqual(['placement']);
    expect(st.placementHistory).toHaveLength(2);
  });

  it('rejects invalid setting values at creation', () => {
    const { p, a, created } = setup();
    expect(() => a.factory.create(p, 'settingChanged', { field: 'dailyGoalMinutes', value: 5000, base: created.id })).toThrow();
  });
});
