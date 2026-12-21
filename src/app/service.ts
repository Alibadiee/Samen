import { createBackup, previewImport, readBackup, type ImportPreview } from '../core/backup';
import type { ConflictField, SettingField, SamenEvent } from '../core/events';
import { SettingValueSchemas } from '../core/events';
import { foldProfile, listProfiles, type ProfileState } from '../core/fold';
import { uuidv7 } from '../core/ids';
import { LocalStore } from '../store/localStore';
import { SyncEngine, type SyncReport } from '../sync/engine';
import type { Relay } from '../sync/relay';
import { RelayClient } from '../sync/relayClient';

export class ConflictPendingError extends Error {
  constructor(readonly field: SettingField) {
    super(`"${field}" was changed on two computers. Choose which value to keep first.`);
  }
}

export interface ServiceOptions {
  /** Build a relay from saved pairing details. Tests inject a fake. */
  relayFactory?: (cfg: { url: string; code: string }) => Relay;
  autoSyncMs?: number;
}

/**
 * The one object the UI talks to. Wraps the local store, the sync engine and backups,
 * and turns UI intentions into events.
 */
export class SamenService {
  private engine: SyncEngine | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  lastReport: SyncReport | null = null;
  private listeners = new Set<() => void>();

  private constructor(
    readonly store: LocalStore,
    private readonly opts: ServiceOptions,
  ) {
    store.subscribe(() => this.emit());
  }

  static async start(dbName = 'samen', opts: ServiceOptions = {}) {
    const s = new SamenService(await LocalStore.open(dbName), opts);
    const relay = await s.store.getMeta('relay');
    if (relay) s.connect(relay);
    return s;
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }

  private makeRelay(cfg: { url: string; code: string }) {
    return this.opts.relayFactory ? this.opts.relayFactory(cfg) : new RelayClient(cfg);
  }

  private connect(cfg: { url: string; code: string }) {
    this.engine = new SyncEngine(this.store, this.makeRelay(cfg));
    if (this.opts.autoSyncMs !== 0) {
      if (this.timer) clearInterval(this.timer);
      this.timer = setInterval(() => void this.syncNow(), this.opts.autoSyncMs ?? 5 * 60_000);
    }
  }

  get isPaired() {
    return !!this.engine;
  }

  /** A relay for co-op games on two laptops, when this computer is paired. */
  async coopRelay(): Promise<Relay | null> {
    const cfg = await this.store.getMeta('relay');
    return cfg ? this.makeRelay(cfg) : null;
  }

  /** Check the relay answers with this code before saving it. */
  async pair(url: string, code: string): Promise<{ folderName: string }> {
    const cfg = { url: url.trim(), code: code.trim().toUpperCase() };
    const relay = this.makeRelay(cfg);
    const r = await relay.ping();
    await this.store.setMeta('relay', cfg);
    this.connect(cfg);
    await this.syncNow();
    return { folderName: r.folderName };
  }

  async unpair() {
    await this.store.setMeta('relay', null);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.engine = null;
    this.emit();
  }

  private syncing: Promise<SyncReport | null> | null = null;

  /** Sync once. Calls made while a sync is running share it instead of starting a second one. */
  syncNow(): Promise<SyncReport | null> {
    if (!this.engine) return Promise.resolve(null);
    if (this.syncing) return this.syncing;
    const engine = this.engine;
    this.syncing = (async () => {
      try {
        this.lastReport = await engine.sync();
        this.emit();
        return this.lastReport;
      } finally {
        this.syncing = null;
      }
    })();
    return this.syncing;
  }

  async profiles() {
    return listProfiles(await this.store.allEvents());
  }

  async profileState(profileId: string): Promise<ProfileState> {
    return foldProfile(profileId, await this.store.eventsForProfile(profileId));
  }

  async createProfile(displayName: string, avatar: string): Promise<string> {
    const profileId = uuidv7();
    await this.store.record((f) => [
      f.create(profileId, 'profileCreated', { displayName, avatar, showPersianNotes: true, dailyGoalMinutes: 45 }),
    ]);
    await this.store.setMeta('activeProfileId', profileId);
    return profileId;
  }

  async changeSetting(profileId: string, field: SettingField, value: unknown) {
    SettingValueSchemas[field].parse(value);
    const st = await this.profileState(profileId);
    const base = st.settingHeads[field];
    if (base === undefined) throw new ConflictPendingError(field);
    await this.store.record((f) => [f.create(profileId, 'settingChanged', { field, value, base })]);
  }

  async resolveConflict(profileId: string, field: ConflictField, chosenEventId: string) {
    const st = await this.profileState(profileId);
    const c = st.conflicts.find((x) => x.field === field);
    if (!c) return;
    const discarded = c.candidates.map((x) => x.id).filter((id) => id !== chosenEventId);
    if (!c.candidates.some((x) => x.id === chosenEventId) || !discarded.length) throw new Error('Choice is not one of the options');
    await this.store.record((f) => [f.create(profileId, 'conflictResolved', { field, chosenEventId, discardedEventIds: discarded })]);
  }

  async restoreTo(profileId: string, toHlc: string, reason: string) {
    await this.store.record((f) => [f.create(profileId, 'rolledBack', { toHlc, reason })]);
  }

  async exportBackup(): Promise<{ fileName: string; json: string }> {
    const backup = await createBackup(await this.store.allEvents(), this.store.deviceId);
    const stamp = backup.exportedAt.slice(0, 10);
    return { fileName: `samen-backup-${stamp}.samen.json`, json: JSON.stringify(backup, null, 1) };
  }

  async previewBackup(text: string): Promise<{ preview: ImportPreview; events: SamenEvent[] }> {
    const { events } = await readBackup(text);
    return { preview: previewImport(await this.store.allEvents(), events), events };
  }

  async importBackup(events: SamenEvent[], mode: 'merge' | 'replace') {
    if (mode === 'merge') return this.store.ingest(events);
    await this.store.replaceAll(events);
    return null;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Stop syncing, let a running sync finish, and close the database (IndexedDB completes pending writes first). */
  async shutdown() {
    this.stop();
    await this.syncing?.catch(() => null);
    this.engine = null;
    await this.store.close();
  }
}
