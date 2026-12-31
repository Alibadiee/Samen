/** Short, soft sounds made in the browser, so there is nothing to download. Kept per computer. */
const KEY = 'samen.sounds';

export type SoundName = 'right' | 'wrong' | 'done' | 'match' | 'ping' | 'pop' | 'gull';

/** Notes as [frequency in Hz, start in seconds, length in seconds]. */
const TUNES: Record<SoundName, [number, number, number][]> = {
  right: [
    [659, 0, 0.12],
    [880, 0.09, 0.22],
  ],
  match: [[784, 0, 0.12]],
  ping: [
    [1319, 0, 0.1],
    [1760, 0.1, 0.25],
  ],
  pop: [
    [392, 0, 0.05],
    [196, 0.05, 0.1],
  ],
  // Three cries, each falling.
  gull: [0, 0.24, 0.48].flatMap((t): [number, number, number][] => [
    [1500, t, 0.07],
    [1250, t + 0.05, 0.09],
    [1000, t + 0.11, 0.12],
  ]),
  wrong: [
    [294, 0, 0.14],
    [247, 0.12, 0.22],
  ],
  done: [
    [523, 0, 0.16],
    [659, 0.13, 0.16],
    [784, 0.26, 0.16],
    [1047, 0.39, 0.5],
  ],
};

export function soundsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSounds(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Storage refused: the choice cannot be kept.
  }
}

let ctx: AudioContext | null = null;

export function playSound(name: SoundName) {
  if (typeof AudioContext === 'undefined' || !soundsOn()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    for (const [freq, at, len] of TUNES[name]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t0 + at);
      gain.gain.linearRampToValueAtTime(name === 'wrong' ? 0.07 : 0.1, t0 + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + len + 0.02);
    }
  } catch {
    // No sound output: carry on in silence.
  }
}
