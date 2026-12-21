import * as fc from 'fast-check';
import { HlcClock, compareHlc, decodeHlc, encodeHlc, MAX_FORWARD_DRIFT_MS } from '../../src/core/hlc';

describe('hybrid logical clock', () => {
  it('encodes and decodes round trip', () => {
    const h = { wall: 1_766_000_000_000, counter: 42, node: 'abc-def' };
    expect(decodeHlc(encodeHlc(h))).toEqual(h);
  });

  it('rejects malformed values', () => {
    expect(() => decodeHlc('nope')).toThrow();
    expect(() => encodeHlc({ wall: -1, counter: 0, node: 'a' })).toThrow();
    expect(() => encodeHlc({ wall: 1, counter: 0, node: 'a:b' })).toThrow();
  });

  it('is strictly increasing even when the wall clock stands still or goes backwards', () => {
    let t = 1000;
    const c = new HlcClock('n1', () => t);
    const seen: string[] = [];
    for (let i = 0; i < 50; i++) {
      seen.push(c.tick());
      t += i % 3 === 0 ? -5 : 0;
    }
    for (let i = 1; i < seen.length; i++) expect(compareHlc(seen[i - 1]!, seen[i]!)).toBe(-1);
  });

  it('orders events after a remote event from a device whose clock runs fast', () => {
    let t = 10_000;
    const a = new HlcClock('a', () => t);
    const b = new HlcClock('b', () => t + 5 * 60_000); // 5 minutes fast
    const remote = b.tick();
    a.receive(remote);
    const local = a.tick();
    expect(compareHlc(remote, local)).toBe(-1);
    t += 1;
    expect(decodeHlc(a.tick()).wall).toBe(decodeHlc(remote).wall);
  });

  it('ignores remote clocks more than a day in the future', () => {
    const t = 10_000;
    const a = new HlcClock('a', () => t);
    a.receive(encodeHlc({ wall: t + MAX_FORWARD_DRIFT_MS + 1, counter: 0, node: 'z' }));
    expect(decodeHlc(a.tick()).wall).toBe(t);
  });

  it('borrows the next millisecond when the counter is exhausted', () => {
    const a = new HlcClock('a', () => 5, encodeHlc({ wall: 5, counter: 99_999, node: 'a' }));
    expect(decodeHlc(a.tick())).toEqual({ wall: 6, counter: 0, node: 'a' });
  });

  it('property: receive then tick always sorts after the received stamp', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e12 }), fc.integer({ min: 0, max: 1e12 }), fc.integer({ min: 0, max: 99_998 }), (local, remoteWall, counter) => {
        const c = new HlcClock('x', () => local);
        const r = encodeHlc({ wall: remoteWall, counter, node: 'y' });
        c.receive(r);
        const next = c.tick();
        if (remoteWall <= local + MAX_FORWARD_DRIFT_MS) expect(compareHlc(r, next)).toBe(-1);
      }),
    );
  });
});
