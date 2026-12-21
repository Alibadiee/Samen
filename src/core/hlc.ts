/**
 * Hybrid logical clock (Kulkarni et al.). Gives a total order over events from several devices
 * whose wall clocks disagree, while staying close to real time.
 *
 * Encoded form sorts lexicographically in causal/total order:
 *   "<wall ms, 15 digits>:<counter, 5 digits>:<nodeId>"
 */
export interface Hlc {
  wall: number;
  counter: number;
  node: string;
}

const WALL_DIGITS = 15;
const COUNTER_DIGITS = 5;
const MAX_COUNTER = 10 ** COUNTER_DIGITS - 1;
/** Remote clocks further ahead than this are treated as broken and clamped. */
export const MAX_FORWARD_DRIFT_MS = 24 * 60 * 60 * 1000;

export class ClockDriftError extends Error {}

export function encodeHlc(h: Hlc): string {
  if (!Number.isInteger(h.wall) || h.wall < 0) throw new Error(`Invalid HLC wall ${h.wall}`);
  if (!Number.isInteger(h.counter) || h.counter < 0 || h.counter > MAX_COUNTER) {
    throw new Error(`Invalid HLC counter ${h.counter}`);
  }
  if (!h.node || h.node.includes(':')) throw new Error(`Invalid HLC node "${h.node}"`);
  return `${String(h.wall).padStart(WALL_DIGITS, '0')}:${String(h.counter).padStart(COUNTER_DIGITS, '0')}:${h.node}`;
}

export function decodeHlc(s: string): Hlc {
  const m = /^(\d{15}):(\d{5}):(.+)$/.exec(s);
  if (!m) throw new Error(`Malformed HLC "${s}"`);
  return { wall: Number(m[1]), counter: Number(m[2]), node: m[3]! };
}

export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Mutable clock owned by one device. */
export class HlcClock {
  private last: Hlc;

  constructor(
    readonly node: string,
    private readonly now: () => number = Date.now,
    initial?: string,
  ) {
    this.last = initial ? decodeHlc(initial) : { wall: 0, counter: 0, node };
    this.last = { ...this.last, node };
  }

  /** Timestamp for a new local event. */
  tick(): string {
    const pt = this.now();
    if (pt > this.last.wall) {
      this.last = { wall: pt, counter: 0, node: this.node };
    } else {
      this.bumpCounter(this.last.wall, this.last.counter);
    }
    return encodeHlc(this.last);
  }

  /** Merge a timestamp seen on a remote event so later local events sort after it. */
  receive(remote: string): void {
    const r = decodeHlc(remote);
    const pt = this.now();
    if (r.wall > pt + MAX_FORWARD_DRIFT_MS) {
      // A remote clock a day in the future would drag ours forward for good. Ignore it for clock purposes.
      return;
    }
    const wall = Math.max(pt, this.last.wall, r.wall);
    if (wall === this.last.wall && wall === r.wall) {
      this.bumpCounter(wall, Math.max(this.last.counter, r.counter));
    } else if (wall === this.last.wall) {
      this.bumpCounter(wall, this.last.counter);
    } else if (wall === r.wall) {
      this.bumpCounter(wall, r.counter);
    } else {
      this.last = { wall, counter: 0, node: this.node };
    }
  }

  current(): string {
    return encodeHlc(this.last);
  }

  private bumpCounter(wall: number, counter: number): void {
    if (counter + 1 > MAX_COUNTER) {
      // Counter exhausted inside one millisecond: borrow the next millisecond.
      this.last = { wall: wall + 1, counter: 0, node: this.node };
    } else {
      this.last = { wall, counter: counter + 1, node: this.node };
    }
  }
}
