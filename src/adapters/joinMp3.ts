/**
 * Puts recordings and silences in one MP3, without encoding anything again. One long file plays on when a phone is locked;
 * a row of short ones, started by the page, does not. Every recording of the course has the same form: 64 kbit/s, mono, 44.1 kHz.
 */
const HZ = 44_100;
const SAMPLES = 1152;
export const FRAME_SECONDS = SAMPLES / HZ;
/** Mono MPEG-1 layer 3, 64 kbit/s, 44.1 kHz; the bits for padding, private and the like are left out. */
const HEADER = 0xfffb5000;
const SIZE = 208;

/** A frame without any sound in it: a header, and nothing but zeros. */
const QUIET = Uint8Array.from({ length: SIZE }, (_, i) => [0xff, 0xfb, 0x50, 0xc0][i] ?? 0);

/** The sound frames of a recording, without its tags. Null when it has another form. */
export function framesOf(mp3: Uint8Array): { bytes: Uint8Array<ArrayBuffer>; seconds: number } | null {
  let at = 0;
  if (String.fromCharCode(...mp3.subarray(0, 3)) === 'ID3') at = 10 + mp3.subarray(6, 10).reduce((n, b) => (n << 7) | b, 0);
  const parts: [number, number][] = [];
  const view = new DataView(mp3.buffer, mp3.byteOffset, mp3.byteLength);
  while (at + 4 <= mp3.length) {
    const h = view.getUint32(at);
    if ((h & 0xfffffc00) >>> 0 !== HEADER || ((h >>> 6) & 3) !== 3) return null;
    const end = at + SIZE + ((h >>> 9) & 1);
    if (end > mp3.length) break;
    // The first frame may hold facts about the file, such as its length, which would be wrong in a longer one.
    const info = parts.length === 0 && /^(Info|Xing)$/.test(String.fromCharCode(...mp3.subarray(at + 21, at + 25)));
    if (!info) parts.push([at, end]);
    at = end;
  }
  if (!parts.length) return null;
  const from = parts[0]![0];
  return { bytes: mp3.slice(from, parts.at(-1)![1]), seconds: parts.length * FRAME_SECONDS };
}

export const silence = (ms: number) => {
  const n = Math.max(1, Math.round(ms / 1000 / FRAME_SECONDS));
  const bytes = new Uint8Array(n * SIZE);
  for (let i = 0; i < n; i++) bytes.set(QUIET, i * SIZE);
  return { bytes, seconds: n * FRAME_SECONDS };
};
