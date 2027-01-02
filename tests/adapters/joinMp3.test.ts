import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { framesOf, silence } from '../../src/adapters/joinMp3';

const { files } = JSON.parse(readFileSync('public/audio/manifest.json', 'utf8')) as { files: string[] };
const clip = (id: string) => new Uint8Array(readFileSync(`public/audio/${id.slice(0, 2)}/${id}.mp3`));

describe('one recording out of many', () => {
  it('every recording of the course can be joined', () => {
    for (const id of files) expect(framesOf(clip(id))?.seconds ?? 0, id).toBeGreaterThan(0.1);
  }, 60_000); // thousands of files: slow on a busy machine

  it('a joined file is as long as its parts, silences too', () => {
    const parts = [framesOf(clip(files[0]!))!, silence(2000), framesOf(clip(files[1]!))!];
    const all = new Uint8Array(Buffer.concat(parts.map((p) => p.bytes)));
    expect(framesOf(all)!.seconds).toBeCloseTo(parts.reduce((s, p) => s + p.seconds, 0), 5);
    expect(silence(2000).seconds).toBeCloseTo(2, 1);
  });

  it('anything else is refused', () => {
    expect(framesOf(new TextEncoder().encode('<html>not audio</html>'))).toBeNull();
    expect(framesOf(new Uint8Array())).toBeNull();
  });
});
