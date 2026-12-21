import { SCHEMA_VERSION, parseEvent, type EventType, type PayloadOf, type SamenEvent } from './events';
import { HlcClock } from './hlc';
import { uuidv7 } from './ids';

export interface FactoryOptions {
  deviceId: string;
  clock: HlcClock;
  /** Highest seq this device has used, per profile. */
  lastSeq: Record<string, number>;
  now?: () => number;
  tzMinutes?: () => number;
}

/** Creates validated events for one device. The caller persists them and the updated seq map. */
export class EventFactory {
  private readonly now: () => number;
  private readonly tz: () => number;

  constructor(private readonly opts: FactoryOptions) {
    this.now = opts.now ?? Date.now;
    this.tz = opts.tzMinutes ?? (() => -new Date().getTimezoneOffset());
  }

  get deviceId() {
    return this.opts.deviceId;
  }

  seqFor(profileId: string): number {
    return this.opts.lastSeq[profileId] ?? 0;
  }

  create<T extends EventType>(profileId: string, type: T, payload: PayloadOf<T>): Extract<SamenEvent, { type: T }> {
    const seq = this.seqFor(profileId) + 1;
    const raw = {
      id: uuidv7(this.now()),
      profileId,
      deviceId: this.opts.deviceId,
      hlc: this.opts.clock.tick(),
      seq,
      tz: this.tz(),
      schemaVersion: SCHEMA_VERSION,
      type,
      payload,
    };
    const ev = parseEvent(raw) as Extract<SamenEvent, { type: T }>;
    this.opts.lastSeq[profileId] = seq;
    return ev;
  }

  /** Remote events move our clock forward so new local events sort after everything we've seen. */
  observe(events: SamenEvent[]) {
    for (const e of events) this.opts.clock.receive(e.hlc);
  }
}
