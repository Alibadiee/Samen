import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { gainMp3 } from '../../scripts/mp3gain';

const { files } = JSON.parse(readFileSync('public/audio/manifest.json', 'utf8')) as { files: string[] };
const clip = readFileSync(`public/audio/${files[0]!.slice(0, 2)}/${files[0]}.mp3`);

it('changes only the loudness, and can be undone', () => {
  const louder = gainMp3(clip, 3);
  expect(louder.length).toBe(clip.length);
  expect(louder.equals(clip)).toBe(false);
  expect(gainMp3(louder, -3).equals(clip)).toBe(true);
});

it('refuses anything that is not such an MP3', () => {
  expect(() => gainMp3(Buffer.from('<html>not audio</html>'), 1)).toThrow();
});
