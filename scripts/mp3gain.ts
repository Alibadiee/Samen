const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const HZ = [44100, 48000, 32000];

/** Makes an MP3 louder or softer without encoding it again, in steps of 1.5 dB. Only for mono MPEG-1 layer 3, which is what we ask for. */
export function gainMp3(mp3: Buffer, steps: number): Buffer {
  const out = Buffer.from(mp3);
  let at = 0;
  // An ID3 tag in front says its own length, in four times seven bits.
  if (out.toString('latin1', 0, 3) === 'ID3') at = 10 + out.subarray(6, 10).reduce((n, b) => (n << 7) | b, 0);
  let frames = 0;
  while (at + 4 <= out.length) {
    const h = out.readUInt32BE(at);
    const kbps = KBPS[(h >>> 12) & 15];
    const hz = HZ[(h >>> 10) & 3];
    if (h >>> 17 !== 0x7ffd || !(h & 0x10000) || ((h >>> 6) & 3) !== 3 || !kbps || !hz) throw new Error(`Unexpected MP3 data at byte ${at}`);
    const end = at + Math.floor((144_000 * kbps) / hz) + ((h >>> 9) & 1);
    if (end > out.length) break;
    // The loudness (global gain, 8 bits, a quarter of 6 dB each) of both halves of the frame.
    for (const bit of [39, 98]) {
      const byte = at + 4 + (bit >> 3);
      const shift = 8 - (bit & 7);
      const pair = out.readUInt16BE(byte);
      const gain = (pair >>> shift) & 255;
      // Zero is silence, or a frame with information about the file.
      if (gain) out.writeUInt16BE((pair & ~(255 << shift)) | (Math.min(255, Math.max(1, gain + steps)) << shift), byte);
    }
    frames++;
    at = end;
  }
  if (!frames) throw new Error('No MP3 data');
  return out;
}
