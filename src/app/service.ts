import { rememberOwn } from '../learn/ownWords';
import type { AccountHub } from '../account/hub';
import { createBackup, previewImport, readBackup, type ImportPreview } from '../core/backup';
import type { ConflictField, SettingField, SamenEvent } from '../core/events';
import { SettingValueSchemas } from '../core/events';
import { foldProfile, type ProfileState } from '../core/fold';
import { uuidv7 } from '../core/ids';
import { LocalStore } from '../store/localStore';
import { SyncEngine, type SyncReport } from '../sync/engine';
import { hasAccess, RelayError, type AccessRelay, type ConnectedDevice, type Relay } from '../sync/relay';
import { connectLink, deviceLabel, newDeviceToken, type ConnectInvite } from '../sync/connect';
import { normaliseSupabaseUrl, SupabaseRelay, type SupabaseConfig } from '../sync/supabaseRelay';

export class ConflictPendingError extends Error {
  constructor(readonly field: SettingField) {
    super(`"${field}" was changed on two computers. Choose which value to keep first.`);
  }
}

/** Same as in setup.sql. Counted on this computer's clock, which may differ from the server's. */
const INVITE_MS = 15 * 60_000;

export interface ServiceOptions {
  /** Build a relay from saved pairing details. Tests inject a fake. */
  relayFactory?: (cfg: SupabaseConfig) => Relay;
  autoSyncMs?: number;
  /** Signed in: sync with this account instead of the shared storage. */
  account?: AccountHub;
}

/** Practising is sent soon after it happens, so another device is up to date when you pick it up. */
const SEND_AFTER_MS = 20_000;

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
    store.subscribe(() => {
      this.emit();
      if (opts.account && opts.autoSyncMs !== 0) this.sendSoon();
    });
  }

  /** Set when someone is signed in. */
  get account(): AccountHub | null {
    return this.opts.account ?? null;
  }

  private soon: ReturnType<typeof setTimeout> | null = null;
  private sendSoon() {
    if (this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      void this.syncNow();
    }, SEND_AFTER_MS);
  }

  /** Something kept outside the event log changed (the place in a lesson, a draft). `now` when it should not wait. */
  nudge(now = false) {
    if (!this.opts.account || this.opts.autoSyncMs === 0) return;
    if (now) void this.syncNow();
    this.sendSoon();
  }

  static async start(dbName = 'samen', opts: ServiceOptions = {}) {
    const s = new SamenService(await LocalStore.open(dbName), opts);
    if (opts.account) {
      // Event files are the whole history already, so an account keeps no snapshots and only two weekly backups.
      s.run(new SyncEngine(s.store, opts.account.client, { snapshotEvery: Infinity, keepBackups: 2 }));
      return s;
    }
    const relay = await s.store.getMeta('relay');
    // Pairings from before the switch to Supabase (Apps Script, no key) are dropped; the computer pairs again.
    if (relay && 'key' in relay && relay.key) s.connect(relay as SupabaseConfig);
    else if (relay) await s.store.setMeta('relay', null);
    return s;
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  /** Tell the screens to read again. */
  changed() {
    this.emit();
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }

  private makeRelay(cfg: SupabaseConfig) {
    return this.opts.relayFactory ? this.opts.relayFactory(cfg) : new SupabaseRelay(cfg);
  }

  private connect(cfg: SupabaseConfig) {
    this.run(new SyncEngine(this.store, this.makeRelay(cfg)));
  }

  private run(engine: SyncEngine) {
    this.engine = engine;
    if (this.opts.autoSyncMs !== 0) {
      if (this.timer) clearInterval(this.timer);
      this.timer = setInterval(() => void this.syncNow(), this.opts.autoSyncMs ?? 5 * 60_000);
    }
  }

  private ownAccess = false;

  /** Swap the shared sync code for this computer's own token, so it can be switched off separately. Older setups keep the code. */
  private async useOwnAccess() {
    if (this.ownAccess) return;
    const cfg = await this.pairing();
    if (!cfg) return;
    const relay = this.makeRelay(cfg);
    if (!hasAccess(relay)) return void (this.ownAccess = true);
    const { device } = await relay.ping();
    if (device === null) {
      const token = newDeviceToken();
      await relay.register(token, deviceLabel());
      const own = { ...cfg, code: token, home: cfg.home ?? cfg.code };
      await this.store.setMeta('relay', own);
      this.connect(own);
    }
    this.ownAccess = true;
  }

  private async pairing(): Promise<SupabaseConfig | null> {
    const cfg = await this.store.getMeta('relay');
    return cfg?.key ? { ...cfg, key: cfg.key } : null;
  }

  private async access(): Promise<{ relay: AccessRelay; cfg: SupabaseConfig }> {
    const cfg = await this.pairing();
    const relay = cfg && this.makeRelay(cfg);
    if (!cfg || !relay || !hasAccess(relay)) throw new RelayError('This computer is not connected yet.', false);
    return { relay, cfg };
  }

  /** A one-time link (and short code) that connects another computer. */
  async inviteComputer(appUrl: string): Promise<{ url: string; words: string; expires: number }> {
    const { relay, cfg } = await this.access();
    const i = await relay.invite();
    return { url: connectLink(appUrl, { url: cfg.url, key: cfg.key, invite: i.link }), words: i.words, expires: Date.now() + INVITE_MS };
  }

  /** The address that opens Samen connected on any computer. Null when this computer never had the sync code. */
  async privateAddress(appUrl: string): Promise<string | null> {
    const cfg = await this.pairing();
    return cfg?.home ? connectLink(appUrl, { url: cfg.url, key: cfg.key, invite: cfg.home, permanent: true }) : null;
  }

  /** Connect this computer with an invitation from the other one, or with the private address. */
  async acceptInvite(input: ConnectInvite): Promise<void> {
    if (this.isPaired) throw new RelayError('This computer is already connected.', false);
    if (input.permanent) return void (await this.pair({ url: input.url, key: input.key, code: input.invite }));
    const base = { url: normaliseSupabaseUrl(input.url), key: input.key.trim() };
    const token = newDeviceToken();
    const relay = this.makeRelay({ ...base, code: token });
    if (!hasAccess(relay) || !(await relay.redeem(input.invite, token, deviceLabel()))) {
      throw new RelayError('This link or code has expired or was already used. Make a new one on the other computer.', false);
    }
    const cfg = { ...base, code: token };
    await this.store.setMeta('relay', cfg);
    this.ownAccess = true;
    this.connect(cfg);
    await this.syncNow();
    this.emit();
  }

  async connectedComputers(): Promise<ConnectedDevice[]> {
    return (await this.access()).relay.devices();
  }

  async disconnectComputer(id: string): Promise<void> {
    await (await this.access()).relay.disconnect(id);
  }

  get isPaired() {
    return !!this.engine;
  }

  /** A relay for co-op games on two laptops, when this computer is paired. */
  async coopRelay(): Promise<Relay | null> {
    const cfg = await this.pairing();
    return cfg ? this.makeRelay(cfg) : null;
  }

  /** Check Supabase answers with this key and code before saving them. */
  async pair(input: SupabaseConfig): Promise<{ folderName: string }> {
    const code = input.code.trim().toUpperCase();
    const cfg: SupabaseConfig = { url: normaliseSupabaseUrl(input.url), key: input.key.trim(), code, home: code };
    const relay = this.makeRelay(cfg);
    const r = await relay.ping();
    await this.store.setMeta('relay', cfg);
    this.ownAccess = false;
    this.connect(cfg);
    await this.syncNow();
    return { folderName: r.folderName };
  }

  async unpair() {
    // Also remove this computer from the list. If that fails (offline), it can be removed on the other computer.
    await this.connectedComputers()
      .then((all) => all.find((d) => d.current))
      .then((d) => d && this.disconnectComputer(d.id))
      .catch(() => {});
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
        // Best effort: until it works, the shared code keeps working.
        if (this.opts.account) {
          if (!this.lastReport.issues.some((i) => i.kind === 'offline' || i.kind === 'auth')) await this.opts.account.afterSync();
        } else if (this.lastReport.status !== 'offline') await this.useOwnAccess().catch(() => {});
        this.emit();
        return this.lastReport;
      } finally {
        this.syncing = null;
      }
    })();
    return this.syncing;
  }

  async profiles() {
    const all = await this.store.allEvents();
    const ids = [...new Set(all.filter((e) => e.type === 'profileCreated').map((e) => e.profileId))];
    return Promise.all(ids.map(async (profileId) => ({ profileId, displayName: (await this.profileState(profileId)).settings.displayName })));
  }

  private folded = new WeakMap<object, ProfileState>();

  async profileState(profileId: string): Promise<ProfileState> {
    const events = await this.store.eventsForProfile(profileId);
    // The same list gives the same state: every screen that is open asks for it after every answer.
    const known = this.folded.get(events);
    if (known) return known;
    const st = foldProfile(profileId, events);
    this.folded.set(events, st);
    rememberOwn(st.ownWords);
    return st;
  }

  /** The person sharing the street: the other learner here, or the partner's account. */
  async partnerState(profileId: string): Promise<ProfileState | undefined> {
    if (this.opts.account) return this.opts.account.partner();
    const other = (await this.profiles()).find((p) => p.profileId !== profileId);
    return other && this.profileState(other.profileId);
  }

  async createProfile(displayName: string, avatar: string, profileId = uuidv7()): Promise<string> {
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
    if (this.soon) clearTimeout(this.soon);
    this.soon = null;
  }

  /** Stop syncing, let a running sync finish, and close the database (IndexedDB completes pending writes first). */
  async shutdown() {
    this.stop();
    await this.syncing?.catch(() => null);
    this.engine = null;
    await this.store.close();
  }
}
