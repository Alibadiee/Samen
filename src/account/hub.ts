import type { KeyValueStorage } from '../adapters/keys';
import type { Learning } from '../app/learning';
import type { SamenService } from '../app/service';
import type { Unit } from '../content/schema';
import { COOP_INFO, scoreCoop, type CoopAnswer } from '../learn/coop';
import { RelayError } from '../sync/relay';
import type { AccountClient, Game, GameSide, Person } from './client';
import { syncPlaces, type ListableStorage } from './places';
import { cardState, reach, streetCard } from './street';

/** The signed-in side of a running app: friends, the partner's street, games, and carrying on lessons on another device. */
export class AccountHub {
  private published = '';
  private collecting = new Map<string, Promise<number | null>>();

  constructor(
    readonly client: AccountClient,
    readonly profileId: string,
    private readonly units: readonly Unit[],
    private readonly storage: ListableStorage,
  ) {}

  private service!: SamenService;
  private learning!: Learning;
  attach(service: SamenService, learning: Learning) {
    this.service = service;
    this.learning = learning;
  }

  /** Runs after each successful sync. Each part may fail on its own without holding back the others. */
  async afterSync(): Promise<void> {
    const parts = await Promise.allSettled([this.publish(), this.refreshPeople(), syncPlaces(this.client, this.storage, this.profileId), this.sendGames().then(() => this.collectFinished())]);
    for (const p of parts) if (p.status === 'rejected') console.info('Samen: after sync', p.reason);
  }

  private async publish() {
    const st = await this.service.profileState(this.profileId);
    if (!st.exists) return;
    const card = { unit: reach(st, this.units) };
    const street = streetCard(st);
    const key = JSON.stringify([card, street]);
    if (key === this.published) return;
    await this.client.publish(st.settings.displayName, card, street);
    this.published = key;
  }

  async refreshPeople(): Promise<Person[]> {
    const people = await this.client.people();
    const before = await this.people();
    if (JSON.stringify(before) !== JSON.stringify(people)) {
      await this.service.store.setMeta('people', people);
      this.service.changed();
    }
    return people;
  }

  /** The last known friends, also offline. */
  async people(): Promise<Person[]> {
    return (await this.service.store.getMeta('people')) ?? [];
  }

  async partner() {
    const p = (await this.people()).find((x) => x.partner);
    return p?.street ? cardState(p.profileId, p.street) : undefined;
  }

  // My answers are kept here until the server has them, so losing the connection in a game loses nothing.
  private readonly outbox = () => `samen.games.${this.profileId}`;
  private unsent(): Record<string, GameSide> {
    try {
      return (JSON.parse(this.storage.getItem(this.outbox()) ?? '{}') as Record<string, GameSide> | null) ?? {};
    } catch {
      return {};
    }
  }
  private keep(id: string, side: GameSide | null) {
    const all = this.unsent();
    if (side) all[id] = side;
    else delete all[id];
    if (Object.keys(all).length) this.storage.setItem(this.outbox(), JSON.stringify(all));
    else this.storage.removeItem(this.outbox());
  }

  /** What I have answered so far: the copy here can be ahead of the server's. */
  myAnswers(g: Game): CoopAnswer[] {
    const here = this.unsent()[g.id]?.answers ?? [];
    const there = g.mine?.answers ?? [];
    return here.length > there.length ? here : there;
  }

  async saveGame(id: string, side: GameSide): Promise<Game> {
    this.keep(id, side);
    return this.sendGame(id, side);
  }

  private async sendGame(id: string, side: GameSide): Promise<Game> {
    try {
      const g = await this.client.putGame(id, side);
      if (JSON.stringify(this.unsent()[id]) === JSON.stringify(side)) this.keep(id, null);
      return g;
    } catch (e) {
      // The game was taken back or ran out: nothing left to send it to.
      if (e instanceof RelayError && !e.retryable) this.keep(id, null);
      throw e;
    }
  }

  /** Send what is still waiting, and read the game as it stands. */
  async checkGame(id: string): Promise<Game> {
    const waiting = this.unsent()[id];
    return waiting ? this.sendGame(id, waiting) : this.client.game(id);
  }

  private async sendGames() {
    for (const [id, side] of Object.entries(this.unsent())) await this.sendGame(id, side).catch(() => {});
  }

  /** Give XP for games the other person finished later. */
  private async collectFinished() {
    for (const g of await this.client.games()) if (g.mine?.done && g.theirs?.done && !g.seen) await this.collect(g);
  }

  /** Record a finished game once. Returns the XP earned, or null when another device already did. */
  collect(g: Game): Promise<number | null> {
    const running = this.collecting.get(g.id);
    if (running) return running;
    const p = (async () => {
      if (!(await this.client.collectGame(g.id))) return null;
      return this.record(g.meta.mode, g.mine?.answers ?? [], g.theirs?.answers ?? [], g.id, g.friendProfileId);
    })();
    this.collecting.set(g.id, p);
    p.catch(() => this.collecting.delete(g.id));
    return p;
  }

  record(mode: Game['meta']['mode'], mine: CoopAnswer[], theirs: CoopAnswer[], sessionId: string, partnerProfileId: string) {
    const s = scoreCoop(mode, mine, theirs);
    const team = COOP_INFO[mode].team;
    return this.learning.coopResult(this.profileId, { sessionId, mode, partnerProfileId, score: team ? s.team : s.mine, partnerScore: team ? s.team : s.partner });
  }
}

/** Keys and settings of one account on a device that several people use. */
export function scopedStorage(storage: KeyValueStorage, userId: string): KeyValueStorage {
  const k = (key: string) => `${key}@${userId}`;
  return { getItem: (key) => storage.getItem(k(key)), setItem: (key, v) => storage.setItem(k(key), v), removeItem: (key) => storage.removeItem(k(key)) };
}
