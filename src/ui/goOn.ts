/** Whether the next task comes by itself after a right answer. Kept per device, like the sounds. */
const KEY = 'samen.goOn';

export function goesOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setGoesOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Storage refused: the choice cannot be kept.
  }
}
