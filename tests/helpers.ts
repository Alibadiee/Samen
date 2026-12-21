import { EventFactory } from '../src/core/factory';
import { HlcClock } from '../src/core/hlc';
import { uuidv7 } from '../src/core/ids';

/** A simulated device with a controllable wall clock. */
export function makeDevice(opts: { start?: number; skewMs?: number; tz?: number } = {}) {
  let t = opts.start ?? Date.UTC(2026, 11, 1, 18, 0, 0);
  const skew = opts.skewMs ?? 0;
  const now = () => t + skew;
  const deviceId = uuidv7(now());
  const clock = new HlcClock(deviceId, now);
  const factory = new EventFactory({ deviceId, clock, lastSeq: {}, now, tzMinutes: () => opts.tz ?? 60 });
  return {
    deviceId,
    factory,
    clock,
    advance(ms: number) {
      t += ms;
    },
    set(ms: number) {
      t = ms;
    },
    now,
  };
}

export const DAY = 86_400_000;
export const newProfileId = () => uuidv7();
